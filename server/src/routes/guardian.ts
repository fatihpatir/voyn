import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../prisma.js';
import { asyncHandler } from '../utils/async.js';
import { AppError } from '../utils/errors.js';
import { requireAuth, requireRole, AuthedRequest } from '../middleware/auth.js';
import { hashPassword, normalizeUsername, isValidUsername, passwordPolicyIssues, randomToken } from '../utils/crypto.js';

export const guardianRouter = Router();

function makeRecoveryKey() {
  const raw = randomToken(24).replace(/[^a-zA-Z0-9]/g, '').slice(0, 32).toUpperCase();
  return raw.match(/.{1,4}/g)!.join('-');
}

guardianRouter.use(requireAuth, requireRole('ADULT', 'PARENT'));

guardianRouter.post('/children', asyncHandler(async (req: AuthedRequest, res) => {
  const schema = z.object({
    username: z.string().min(3).max(24),
    password: z.string().min(8).max(128),
    displayName: z.string().min(1).max(50),
  });
  const body = schema.parse(req.body);
  if (!isValidUsername(body.username)) throw new AppError(400, 'INVALID_USERNAME', 'Kullanıcı adı 3-24 karakter olmalı; harf, rakam ve alt çizgi kullanılabilir.');
  const pwIssues = passwordPolicyIssues(body.password);
  if (pwIssues.length) throw new AppError(400, 'WEAK_PASSWORD', 'Parola politikası karşılanmadı.', pwIssues);
  const usernameNorm = normalizeUsername(body.username);
  const existing = await prisma.user.findUnique({ where: { usernameNorm } });
  if (existing) throw new AppError(409, 'USERNAME_TAKEN', 'Bu kullanıcı adı zaten alınmış.');

  const recoveryKey = makeRecoveryKey();
  const child = await prisma.user.create({
    data: {
      username: body.username.trim(),
      usernameNorm,
      role: 'CHILD',
      profile: { create: { displayName: body.displayName.trim() } },
      credential: { create: { passwordHash: await hashPassword(body.password) } },
      recoveryKey: { create: { keyHash: await hashPassword(recoveryKey) } },
      notificationPreference: { create: {} },
      childLinks: { create: { guardianId: req.auth!.userId } },
    },
    include: { profile: true },
  });

  await prisma.auditLog.create({ data: { actorId: req.auth!.userId, action: 'child.create', targetType: 'user', targetId: child.id } });

  res.status(201).json({
    child: { id: child.id, username: child.username, displayName: child.profile?.displayName, role: child.role },
    recoveryKey,
  });
}));

guardianRouter.get('/children', asyncHandler(async (req: AuthedRequest, res) => {
  const links = await prisma.guardianRelationship.findMany({
    where: { guardianId: req.auth!.userId },
    include: {
      child: {
        include: {
          profile: true,
          devices: { where: { revokedAt: null }, orderBy: { lastActiveAt: 'desc' } },
          contactPermissionsAsOwner: { where: { revokedAt: null }, include: { contact: { include: { profile: true } } } },
        },
      },
    },
    orderBy: { createdAt: 'asc' },
  });
  res.json({ children: links.map((l: any) => ({
    id: l.child.id,
    username: l.child.username,
    displayName: l.child.profile?.displayName,
    role: l.child.role,
    devices: l.child.devices.map((d: any) => ({ id: d.id, deviceName: d.deviceName, platform: d.platform, lastActiveAt: d.lastActiveAt })),
    allowedContacts: l.child.contactPermissionsAsOwner.map((p: any) => ({
      permissionId: p.id,
      userId: p.contact.id,
      username: p.contact.username,
      displayName: p.contact.profile?.displayName,
      role: p.contact.role,
    })),
  })) });
}));

async function assertGuardianOf(guardianId: string, childId: string) {
  const link = await prisma.guardianRelationship.findUnique({ where: { guardianId_childId: { guardianId, childId } } });
  if (!link) throw new AppError(403, 'NOT_GUARDIAN', 'Bu çocuk hesabı üzerinde yetkin yok.');
}

guardianRouter.post('/children/:childId/contacts', asyncHandler(async (req: AuthedRequest, res) => {
  const schema = z.object({ username: z.string().min(1) });
  const { username } = schema.parse(req.body);
  const childId = String(req.params.childId);
  await assertGuardianOf(req.auth!.userId, childId);
  const contact = await prisma.user.findUnique({ where: { usernameNorm: normalizeUsername(username) }, include: { profile: true } });
  if (!contact) throw new AppError(404, 'USER_NOT_FOUND', 'Kullanıcı bulunamadı.');
  if (contact.id === childId) throw new AppError(400, 'INVALID_CONTACT', 'Çocuk kendi kendine kişi olarak eklenemez.');

  const existing = await prisma.contactPermission.findFirst({ where: { ownerId: childId, contactId: contact.id, revokedAt: null } });
  if (existing) return res.json({ ok: true, permissionId: existing.id, already: true });

  const perm = await prisma.contactPermission.create({
    data: { ownerId: childId, contactId: contact.id, createdById: req.auth!.userId },
  });
  await prisma.auditLog.create({ data: { actorId: req.auth!.userId, action: 'child.contact.grant', targetType: 'user', targetId: childId, metadata: { contactId: contact.id } } });
  res.status(201).json({ ok: true, permissionId: perm.id, contact: { id: contact.id, username: contact.username, displayName: contact.profile?.displayName } });
}));

guardianRouter.delete('/children/:childId/contacts/:contactId', asyncHandler(async (req: AuthedRequest, res) => {
  const childId = String(req.params.childId);
  const contactId = String(req.params.contactId);
  await assertGuardianOf(req.auth!.userId, childId);
  await prisma.contactPermission.updateMany({
    where: { ownerId: childId, contactId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  await prisma.auditLog.create({ data: { actorId: req.auth!.userId, action: 'child.contact.revoke', targetType: 'user', targetId: childId, metadata: { contactId } } });
  res.json({ ok: true });
}));

guardianRouter.get('/children/:childId/devices', asyncHandler(async (req: AuthedRequest, res) => {
  const childId = String(req.params.childId);
  await assertGuardianOf(req.auth!.userId, childId);
  const devices = await prisma.device.findMany({ where: { userId: childId }, orderBy: { lastActiveAt: 'desc' } });
  res.json({ devices });
}));

guardianRouter.post('/children/:childId/devices/:deviceId/revoke', asyncHandler(async (req: AuthedRequest, res) => {
  const childId = String(req.params.childId);
  const deviceId = String(req.params.deviceId);
  await assertGuardianOf(req.auth!.userId, childId);
  const device = await prisma.device.findFirst({ where: { id: deviceId, userId: childId } });
  if (!device) throw new AppError(404, 'NOT_FOUND', 'Cihaz bulunamadı.');
  await prisma.$transaction([
    prisma.device.update({ where: { id: deviceId }, data: { revokedAt: new Date() } }),
    prisma.session.updateMany({ where: { deviceId, revokedAt: null }, data: { revokedAt: new Date() } }),
  ]);
  res.json({ ok: true });
}));

// For child UI: list allowed contacts
guardianRouter.get('/child/allowed-contacts', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const perms = await prisma.contactPermission.findMany({
    where: { ownerId: req.auth!.userId, revokedAt: null },
    include: { contact: { include: { profile: true } } },
    orderBy: { createdAt: 'asc' },
  });
  res.json({ contacts: perms.map((p: any) => ({
    id: p.contact.id,
    username: p.contact.username,
    displayName: p.contact.profile?.displayName ?? p.contact.username,
    avatarUrl: p.contact.profile?.avatarUrl ?? null,
    role: p.contact.role,
  })) });
}));
