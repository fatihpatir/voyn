import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../prisma.js';
import { asyncHandler } from '../utils/async.js';
import { AppError } from '../utils/errors.js';
import { requireAuth, AuthedRequest } from '../middleware/auth.js';
import { hashPassword, verifyPassword, passwordPolicyIssues } from '../utils/crypto.js';

export const usersRouter = Router();

usersRouter.get('/me/profile', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.auth!.userId },
    include: { profile: true, notificationPreference: true },
  });
  if (!user) throw new AppError(404, 'NOT_FOUND', 'KullanÄ±cÄ± bulunamadÄ±.');
  res.json({ user: { id: user.id, username: user.username, role: user.role, profile: user.profile, notificationPreference: user.notificationPreference } });
}));

usersRouter.patch('/me/profile', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const schema = z.object({
    displayName: z.string().min(1).max(50).optional(),
    statusText: z.string().max(140).optional().nullable(),
    showLastSeen: z.boolean().optional(),
    showOnline: z.boolean().optional(),
  });
  const body = schema.parse(req.body);
  const profile = await prisma.userProfile.update({
    where: { userId: req.auth!.userId },
    data: {
      ...(body.displayName !== undefined ? { displayName: body.displayName.trim() } : {}),
      ...(body.statusText !== undefined ? { statusText: body.statusText } : {}),
      ...(body.showLastSeen !== undefined ? { showLastSeen: body.showLastSeen } : {}),
      ...(body.showOnline !== undefined ? { showOnline: body.showOnline } : {}),
    },
  });
  res.json({ profile });
}));

usersRouter.post('/me/change-password', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const schema = z.object({ currentPassword: z.string().min(1), newPassword: z.string().min(8).max(128) });
  const body = schema.parse(req.body);
  const issues = passwordPolicyIssues(body.newPassword);
  if (issues.length) throw new AppError(400, 'WEAK_PASSWORD', 'Parola politikasÄ± karÅŸÄ±lanmadÄ±.', issues);
  const cred = await prisma.userCredential.findUnique({ where: { userId: req.auth!.userId } });
  if (!cred) throw new AppError(400, 'NO_CREDENTIAL', 'Hesap bilgisi bulunamadÄ±.');
  const ok = await verifyPassword(cred.passwordHash, body.currentPassword);
  if (!ok) throw new AppError(401, 'INVALID_CREDENTIALS', 'Mevcut parola hatalÄ±.');
  await prisma.userCredential.update({ where: { userId: req.auth!.userId }, data: { passwordHash: await hashPassword(body.newPassword), passwordUpdatedAt: new Date() } });
  res.json({ ok: true });
}));

usersRouter.get('/me/devices', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const devices = await prisma.device.findMany({
    where: { userId: req.auth!.userId },
    orderBy: { lastActiveAt: 'desc' },
    include: { sessions: { where: { revokedAt: null }, select: { id: true, lastUsedAt: true } } },
  });
  res.json({ devices: devices.map((d: any) => ({
    id: d.id,
    deviceName: d.deviceName,
    platform: d.platform,
    lastActiveAt: d.lastActiveAt,
    createdAt: d.createdAt,
    revokedAt: d.revokedAt,
    isCurrent: d.id === req.auth!.deviceId,
    activeSessionCount: d.sessions.length,
  })) });
}));

usersRouter.post('/me/devices/:id/revoke', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const id = String(req.params.id);
  const device = await prisma.device.findFirst({ where: { id, userId: req.auth!.userId } });
  if (!device) throw new AppError(404, 'NOT_FOUND', 'Cihaz bulunamadÄ±.');
  await prisma.$transaction([
    prisma.device.update({ where: { id }, data: { revokedAt: new Date() } }),
    prisma.session.updateMany({ where: { deviceId: id, revokedAt: null }, data: { revokedAt: new Date() } }),
  ]);
  res.json({ ok: true });
}));

usersRouter.post('/me/devices/revoke-others', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const others = await prisma.device.findMany({ where: { userId: req.auth!.userId, id: { not: req.auth!.deviceId }, revokedAt: null } });
  const ids = others.map((d: any) => d.id);
  if (ids.length) {
    await prisma.$transaction([
      prisma.device.updateMany({ where: { id: { in: ids } }, data: { revokedAt: new Date() } }),
      prisma.session.updateMany({ where: { deviceId: { in: ids }, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);
  }
  res.json({ ok: true, revokedCount: ids.length });
}));

usersRouter.patch('/me/devices/:id', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const schema = z.object({ deviceName: z.string().min(1).max(60) });
  const { deviceName } = schema.parse(req.body);
  const id = String(req.params.id);
  const device = await prisma.device.findFirst({ where: { id, userId: req.auth!.userId } });
  if (!device) throw new AppError(404, 'NOT_FOUND', 'Cihaz bulunamadÄ±.');
  const updated = await prisma.device.update({ where: { id: device.id }, data: { deviceName: deviceName.trim() } });
  res.json({ device: { id: updated.id, deviceName: updated.deviceName } });
}));

