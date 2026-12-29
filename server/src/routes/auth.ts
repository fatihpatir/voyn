import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../prisma.js';
import { asyncHandler } from '../utils/async.js';
import { AppError } from '../utils/errors.js';
import { hashPassword, verifyPassword, normalizeUsername, isValidUsername, passwordPolicyIssues, randomToken, sha256 } from '../utils/crypto.js';
import { signAccess, signRefresh, verifyRefresh } from '../utils/tokens.js';
import { config } from '../config.js';
import { requireAuth, AuthedRequest } from '../middleware/auth.js';

export const authRouter = Router();

const registerSchema = z.object({
  username: z.string().min(3).max(24),
  password: z.string().min(8).max(128),
  displayName: z.string().min(1).max(50).optional(),
  deviceName: z.string().min(1).max(60).optional(),
  platform: z.string().min(1).max(40).optional(),
});

const loginSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
  deviceName: z.string().min(1).max(60).optional(),
  platform: z.string().min(1).max(40).optional(),
});

function makeRecoveryKey() {
  // human-friendly grouped token
  const raw = randomToken(24).replace(/[^a-zA-Z0-9]/g, '').slice(0, 32).toUpperCase();
  return raw.match(/.{1,4}/g)!.join('-');
}

async function createSession(userId: string, deviceId: string, role: string, ip?: string, ua?: string) {
  const jti = randomToken(16);
  const session = await prisma.session.create({
    data: {
      userId,
      deviceId,
      refreshTokenHash: 'pending',
      expiresAt: new Date(Date.now() + config.refreshTtlSec * 1000),
      ipAddress: ip,
      userAgent: ua,
    },
  });
  const refresh = signRefresh({ sub: userId, sid: session.id, did: deviceId, jti });
  await prisma.session.update({ where: { id: session.id }, data: { refreshTokenHash: sha256(refresh) } });
  const access = signAccess({ sub: userId, sid: session.id, did: deviceId, role });
  return { access, refresh, sessionId: session.id };
}

function safeUser(u: any) {
  return {
    id: u.id,
    username: u.username,
    role: u.role,
    displayName: u.profile?.displayName ?? u.username,
    avatarUrl: u.profile?.avatarUrl ?? null,
    statusText: u.profile?.statusText ?? null,
  };
}

authRouter.post('/register', asyncHandler(async (req, res) => {
  const body = registerSchema.parse(req.body);
  const username = body.username.trim();
  if (!isValidUsername(username)) throw new AppError(400, 'INVALID_USERNAME', 'Kullanıcı adı 3-24 karakter olmalı; harf, rakam ve alt çizgi kullanılabilir.');
  const pwIssues = passwordPolicyIssues(body.password);
  if (pwIssues.length) throw new AppError(400, 'WEAK_PASSWORD', 'Parola politikası karşılanmadı.', pwIssues);

  const usernameNorm = normalizeUsername(username);
  const existing = await prisma.user.findUnique({ where: { usernameNorm } });
  if (existing) throw new AppError(409, 'USERNAME_TAKEN', 'Bu kullanıcı adı zaten alınmış.');

  const passwordHash = await hashPassword(body.password);
  const recoveryKey = makeRecoveryKey();
  const recoveryHash = await hashPassword(recoveryKey);

  const user = await prisma.user.create({
    data: {
      username,
      usernameNorm,
      role: 'ADULT',
      profile: { create: { displayName: body.displayName?.trim() || username } },
      credential: { create: { passwordHash } },
      recoveryKey: { create: { keyHash: recoveryHash } },
      notificationPreference: { create: {} },
    },
    include: { profile: true },
  });

  const device = await prisma.device.create({
    data: {
      userId: user.id,
      deviceName: body.deviceName?.trim() || 'Cihazım',
      platform: body.platform?.trim() || 'web',
    },
  });

  const tokens = await createSession(user.id, device.id, user.role, req.ip, req.headers['user-agent']);
  await prisma.auditLog.create({ data: { actorId: user.id, action: 'auth.register', targetType: 'user', targetId: user.id, ipAddress: req.ip } });

  res.status(201).json({
    user: safeUser(user),
    device: { id: device.id, deviceName: device.deviceName, platform: device.platform },
    tokens,
    recoveryKey, // shown once
  });
}));

authRouter.post('/login', asyncHandler(async (req, res) => {
  const body = loginSchema.parse(req.body);
  const usernameNorm = normalizeUsername(body.username);
  const user = await prisma.user.findUnique({ where: { usernameNorm }, include: { profile: true, credential: true } });
  if (!user || !user.credential || !user.isActive) throw new AppError(401, 'INVALID_CREDENTIALS', 'Kullanıcı adı veya parola hatalı.');

  const cred = user.credential;
  if (cred.lockedUntil && cred.lockedUntil > new Date()) {
    throw new AppError(429, 'ACCOUNT_LOCKED', 'Çok fazla hatalı deneme. Lütfen daha sonra tekrar dene.');
  }

  const ok = await verifyPassword(cred.passwordHash, body.password);
  if (!ok) {
    const attempts = cred.failedAttempts + 1;
    const lock = attempts >= 8 ? new Date(Date.now() + 15 * 60 * 1000) : null;
    await prisma.userCredential.update({ where: { id: cred.id }, data: { failedAttempts: lock ? 0 : attempts, lockedUntil: lock } });
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Kullanıcı adı veya parola hatalı.');
  }

  await prisma.userCredential.update({ where: { id: cred.id }, data: { failedAttempts: 0, lockedUntil: null } });

  // enforce device limit: allow existing device reuse by name? simpler: create new device, revoke oldest if over limit
  const activeDevices = await prisma.device.findMany({ where: { userId: user.id, revokedAt: null }, orderBy: { lastActiveAt: 'desc' } });
  let device = activeDevices.find(d => d.deviceName === (body.deviceName?.trim() || 'Cihazım') && d.platform === (body.platform?.trim() || 'web'));
  if (!device) {
    if (activeDevices.length >= config.deviceLimit) {
      // revoke oldest
      const oldest = activeDevices[activeDevices.length - 1];
      await prisma.device.update({ where: { id: oldest.id }, data: { revokedAt: new Date() } });
      await prisma.session.updateMany({ where: { deviceId: oldest.id, revokedAt: null }, data: { revokedAt: new Date() } });
    }
    device = await prisma.device.create({ data: { userId: user.id, deviceName: body.deviceName?.trim() || 'Cihazım', platform: body.platform?.trim() || 'web' } });
  } else {
    await prisma.device.update({ where: { id: device.id }, data: { lastActiveAt: new Date(), revokedAt: null } });
  }

  const tokens = await createSession(user.id, device.id, user.role, req.ip, req.headers['user-agent']);
  await prisma.auditLog.create({ data: { actorId: user.id, action: 'auth.login', targetType: 'user', targetId: user.id, ipAddress: req.ip } });

  res.json({ user: safeUser(user), device: { id: device.id, deviceName: device.deviceName, platform: device.platform }, tokens });
}));

authRouter.post('/refresh', asyncHandler(async (req, res) => {
  const schema = z.object({ refreshToken: z.string().min(10) });
  const { refreshToken } = schema.parse(req.body);
  let payload;
  try { payload = verifyRefresh(refreshToken); } catch { throw new AppError(401, 'INVALID_REFRESH', 'Oturum yenilenemedi.'); }
  const session = await prisma.session.findUnique({ where: { id: payload.sid }, include: { user: true } });
  if (!session || session.revokedAt || session.userId !== payload.sub) throw new AppError(401, 'INVALID_REFRESH', 'Oturum geçersiz.');
  if (session.expiresAt < new Date()) throw new AppError(401, 'SESSION_EXPIRED', 'Oturum süresi doldu.');
  if (session.refreshTokenHash !== sha256(refreshToken)) {
    // token reuse / stolen: revoke session
    await prisma.session.update({ where: { id: session.id }, data: { revokedAt: new Date() } });
    throw new AppError(401, 'REFRESH_REUSE', 'Oturum güvenlik nedeniyle kapatıldı.');
  }
  const device = await prisma.device.findUnique({ where: { id: session.deviceId } });
  if (!device || device.revokedAt) throw new AppError(401, 'DEVICE_REVOKED', 'Cihaz oturumu kapatılmış.');

  const jti = randomToken(16);
  const newRefresh = signRefresh({ sub: session.userId, sid: session.id, did: session.deviceId, jti });
  await prisma.session.update({ where: { id: session.id }, data: { refreshTokenHash: sha256(newRefresh), lastUsedAt: new Date() } });
  const access = signAccess({ sub: session.userId, sid: session.id, did: session.deviceId, role: session.user.role });
  res.json({ access, refresh: newRefresh });
}));

authRouter.post('/logout', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  await prisma.session.update({ where: { id: req.auth!.sessionId }, data: { revokedAt: new Date() } });
  res.json({ ok: true });
}));

authRouter.get('/me', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.auth!.userId }, include: { profile: true } });
  if (!user) throw new AppError(404, 'NOT_FOUND', 'Kullanıcı bulunamadı.');
  res.json({ user: safeUser(user) });
}));

authRouter.post('/recovery-key/regenerate', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const schema = z.object({ password: z.string().min(1) });
  const { password } = schema.parse(req.body);
  const user = await prisma.user.findUnique({ where: { id: req.auth!.userId }, include: { credential: true } });
  if (!user?.credential) throw new AppError(400, 'NO_CREDENTIAL', 'Hesap bilgisi bulunamadı.');
  const ok = await verifyPassword(user.credential.passwordHash, password);
  if (!ok) throw new AppError(401, 'INVALID_CREDENTIALS', 'Parola hatalı.');
  const recoveryKey = makeRecoveryKey();
  const recoveryHash = await hashPassword(recoveryKey);
  await prisma.recoveryKey.upsert({
    where: { userId: user.id },
    create: { userId: user.id, keyHash: recoveryHash },
    update: { keyHash: recoveryHash, usedAt: null, createdAt: new Date() },
  });
  await prisma.auditLog.create({ data: { actorId: user.id, action: 'auth.recovery.regenerate', targetType: 'user', targetId: user.id, ipAddress: req.ip } });
  res.json({ recoveryKey });
}));

authRouter.post('/recover', asyncHandler(async (req, res) => {
  const schema = z.object({
    username: z.string().min(1),
    recoveryKey: z.string().min(8),
    newPassword: z.string().min(8).max(128),
  });
  const body = schema.parse(req.body);
  const pwIssues = passwordPolicyIssues(body.newPassword);
  if (pwIssues.length) throw new AppError(400, 'WEAK_PASSWORD', 'Parola politikası karşılanmadı.', pwIssues);
  const user = await prisma.user.findUnique({ where: { usernameNorm: normalizeUsername(body.username) }, include: { recoveryKey: true, credential: true } });
  // don't leak which part failed
  if (!user || !user.recoveryKey || !user.credential) throw new AppError(400, 'RECOVERY_FAILED', 'Kurtarma bilgileri doğrulanamadı.');
  const ok = await verifyPassword(user.recoveryKey.keyHash, body.recoveryKey.trim().toUpperCase());
  if (!ok) throw new AppError(400, 'RECOVERY_FAILED', 'Kurtarma bilgileri doğrulanamadı.');
  const passwordHash = await hashPassword(body.newPassword);
  await prisma.$transaction([
    prisma.userCredential.update({ where: { userId: user.id }, data: { passwordHash, failedAttempts: 0, lockedUntil: null, passwordUpdatedAt: new Date() } }),
    prisma.recoveryKey.update({ where: { userId: user.id }, data: { usedAt: new Date() } }),
    prisma.session.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } }),
  ]);
  await prisma.auditLog.create({ data: { actorId: user.id, action: 'auth.recovery.used', targetType: 'user', targetId: user.id, ipAddress: req.ip } });
  res.json({ ok: true, message: 'Parola güncellendi. Yeni parolanla giriş yapabilirsin.' });
}));
