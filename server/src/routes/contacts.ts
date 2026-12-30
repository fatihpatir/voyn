import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../prisma.js';
import { asyncHandler } from '../utils/async.js';
import { AppError } from '../utils/errors.js';
import { requireAuth, AuthedRequest } from '../middleware/auth.js';
import { normalizeUsername } from '../utils/crypto.js';
import { emitToUsers } from '../socket.js';
import { sendPushToUser } from '../utils/push.js';

export const contactsRouter = Router();
contactsRouter.use(requireAuth);

contactsRouter.post('/requests', asyncHandler(async (req: AuthedRequest, res) => {
  const schema = z.object({ username: z.string().min(1) });
  const { username } = schema.parse(req.body);
  const me = req.auth!.userId;
  const target = await prisma.user.findUnique({ where: { usernameNorm: normalizeUsername(username) }, include: { profile: true } });
  if (!target) throw new AppError(404, 'USER_NOT_FOUND', 'Kullanıcı bulunamadı.');
  if (target.id === me) throw new AppError(400, 'SELF', 'Kendine istek gönderemezsin.');

  // If reverse pending exists, auto-accept
  const reverse = await prisma.contactRequest.findUnique({ where: { fromUserId_toUserId: { fromUserId: target.id, toUserId: me } } }).catch(() => null);
  if (reverse && reverse.status === 'PENDING') {
    const accepted = await prisma.contactRequest.update({ where: { id: reverse.id }, data: { status: 'ACCEPTED', respondedAt: new Date() } });
    emitToUsers([target.id, me], 'contact:accepted', { requestId: accepted.id });
    return res.json({ ok: true, accepted: true, requestId: accepted.id });
  }

  const existing = await prisma.contactRequest.findUnique({ where: { fromUserId_toUserId: { fromUserId: me, toUserId: target.id } } }).catch(() => null);
  if (existing) {
    if (existing.status === 'ACCEPTED') return res.json({ ok: true, alreadyAccepted: true });
    if (existing.status === 'PENDING') return res.json({ ok: true, alreadyPending: true });
    const updated = await prisma.contactRequest.update({ where: { id: existing.id }, data: { status: 'PENDING', respondedAt: null, createdAt: new Date() } });
    emitToUsers([target.id], 'contact:request', { requestId: updated.id, fromUserId: me }); void sendPushToUser(target.id, { title: 'VOYN', body: 'Yeni voyn isteğin var.', url: '/' });
    return res.status(201).json({ ok: true, requestId: updated.id });
  }

  const request = await prisma.contactRequest.create({ data: { fromUserId: me, toUserId: target.id } });
  emitToUsers([target.id], 'contact:request', { requestId: request.id, fromUserId: me }); void sendPushToUser(target.id, { title: 'VOYN', body: 'Yeni voyn isteğin var.', url: '/' });
  res.status(201).json({ ok: true, requestId: request.id });
}));

contactsRouter.get('/requests', asyncHandler(async (req: AuthedRequest, res) => {
  const me = req.auth!.userId;
  const incoming = await prisma.contactRequest.findMany({
    where: { toUserId: me, status: 'PENDING' },
    include: { fromUser: { include: { profile: true } } },
    orderBy: { createdAt: 'desc' },
  });
  const outgoing = await prisma.contactRequest.findMany({
    where: { fromUserId: me, status: 'PENDING' },
    include: { toUser: { include: { profile: true } } },
    orderBy: { createdAt: 'desc' },
  });
  res.json({
    incoming: incoming.map((r: any) => ({ id: r.id, userId: r.fromUser.id, username: r.fromUser.username, displayName: r.fromUser.profile?.displayName, createdAt: r.createdAt })),
    outgoing: outgoing.map((r: any) => ({ id: r.id, userId: r.toUser.id, username: r.toUser.username, displayName: r.toUser.profile?.displayName, createdAt: r.createdAt })),
  });
}));

contactsRouter.post('/requests/:id/accept', asyncHandler(async (req: AuthedRequest, res) => {
  const me = req.auth!.userId;
  const id = String(req.params.id);
  const request = await prisma.contactRequest.findUnique({ where: { id } });
  if (!request || request.toUserId !== me) throw new AppError(404, 'NOT_FOUND', 'İstek bulunamadı.');
  if (request.status !== 'PENDING') return res.json({ ok: true, status: request.status });
  const updated = await prisma.contactRequest.update({ where: { id }, data: { status: 'ACCEPTED', respondedAt: new Date() } });

  // Ensure a direct conversation exists
  const existing = await prisma.conversation.findFirst({
    where: { type: 'DIRECT', AND: [{ members: { some: { userId: me } } }, { members: { some: { userId: request.fromUserId } } }] },
    include: { members: true },
  });
  let conversationId = existing?.id;
  if (!existing) {
    const conv = await prisma.conversation.create({
      data: { type: 'DIRECT', createdById: me, members: { create: [{ userId: me }, { userId: request.fromUserId }] } },
    });
    conversationId = conv.id;
  }

  emitToUsers([request.fromUserId, me], 'contact:accepted', { requestId: updated.id, conversationId });
  res.json({ ok: true, conversationId });
}));

contactsRouter.post('/requests/:id/decline', asyncHandler(async (req: AuthedRequest, res) => {
  const me = req.auth!.userId;
  const id = String(req.params.id);
  const request = await prisma.contactRequest.findUnique({ where: { id } });
  if (!request || request.toUserId !== me) throw new AppError(404, 'NOT_FOUND', 'İstek bulunamadı.');
  await prisma.contactRequest.update({ where: { id }, data: { status: 'DECLINED', respondedAt: new Date() } });
  res.json({ ok: true });
}));

contactsRouter.get('/', asyncHandler(async (req: AuthedRequest, res) => {
  const me = req.auth!.userId;
  const accepted = await prisma.contactRequest.findMany({
    where: { status: 'ACCEPTED', OR: [{ fromUserId: me }, { toUserId: me }] },
    include: { fromUser: { include: { profile: true } }, toUser: { include: { profile: true } } },
    orderBy: { respondedAt: 'desc' },
  });

  const contacts = await Promise.all(accepted.map(async (r: any) => {
    const other = r.fromUserId === me ? r.toUser : r.fromUser;
    const conv = await prisma.conversation.findFirst({
      where: { type: 'DIRECT', AND: [{ members: { some: { userId: me } } }, { members: { some: { userId: other.id } } }] },
      orderBy: { updatedAt: 'desc' },
      include: { messages: { orderBy: { createdAt: 'desc' }, take: 1 } },
    });
    return {
      userId: other.id,
      username: other.username,
      displayName: other.profile?.displayName || other.username,
      avatarUrl: other.profile?.avatarUrl || null,
      conversationId: conv?.id || null,
      lastMessageAt: conv?.lastMessageAt || conv?.updatedAt || r.respondedAt || r.createdAt,
      lastMessage: conv?.messages?.[0]?.body || (conv?.messages?.[0]?.type === 'VOICE' ? '🎤 Sesli mesaj' : null),
    };
  }));

  contacts.sort((a: any, b: any) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime());
  res.json({ contacts });
}));
