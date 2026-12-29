import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../prisma.js';
import { asyncHandler } from '../utils/async.js';
import { requireAuth, AuthedRequest } from '../middleware/auth.js';

export const pushRouter = Router();
pushRouter.use(requireAuth);

pushRouter.post('/subscribe', asyncHandler(async (req: AuthedRequest, res) => {
  const schema = z.object({
    endpoint: z.string().url(),
    keys: z.object({ p256dh: z.string().min(1), auth: z.string().min(1) }),
  });
  const body = schema.parse(req.body);
  await prisma.pushSubscription.upsert({
    where: { endpoint: body.endpoint },
    create: {
      userId: req.auth!.userId,
      deviceId: req.auth!.deviceId,
      endpoint: body.endpoint,
      p256dh: body.keys.p256dh,
      auth: body.keys.auth,
    },
    update: {
      userId: req.auth!.userId,
      deviceId: req.auth!.deviceId,
      p256dh: body.keys.p256dh,
      auth: body.keys.auth,
      revokedAt: null,
    },
  });
  res.json({ ok: true });
}));

pushRouter.post('/unsubscribe', asyncHandler(async (req: AuthedRequest, res) => {
  const schema = z.object({ endpoint: z.string().url() });
  const { endpoint } = schema.parse(req.body);
  await prisma.pushSubscription.updateMany({ where: { endpoint, userId: req.auth!.userId }, data: { revokedAt: new Date() } });
  res.json({ ok: true });
}));

pushRouter.get('/preferences', asyncHandler(async (req: AuthedRequest, res) => {
  const pref = await prisma.notificationPreference.upsert({
    where: { userId: req.auth!.userId },
    create: { userId: req.auth!.userId },
    update: {},
  });
  res.json({ preferences: pref });
}));

pushRouter.patch('/preferences', asyncHandler(async (req: AuthedRequest, res) => {
  const schema = z.object({
    pushEnabled: z.boolean().optional(),
    soundEnabled: z.boolean().optional(),
    showPreview: z.boolean().optional(),
    muteAll: z.boolean().optional(),
  });
  const body = schema.parse(req.body);
  const pref = await prisma.notificationPreference.upsert({
    where: { userId: req.auth!.userId },
    create: { userId: req.auth!.userId, ...body },
    update: body,
  });
  res.json({ preferences: pref });
}));
