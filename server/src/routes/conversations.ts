import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../prisma.js';
import { asyncHandler } from '../utils/async.js';
import { AppError } from '../utils/errors.js';
import { requireAuth, AuthedRequest } from '../middleware/auth.js';
import { normalizeUsername } from '../utils/crypto.js';
import { emitToUsers } from '../socket.js';
import { sendPushToUser } from '../utils/push.js';

export const conversationsRouter = Router();
conversationsRouter.use(requireAuth);

async function getMembership(conversationId: string, userId: string) {
  return prisma.conversationMember.findUnique({ where: { conversationId_userId: { conversationId, userId } } });
}
async function assertMember(conversationId: string, userId: string) {
  const m = await getMembership(conversationId, userId);
  if (!m) throw new AppError(403, 'NOT_MEMBER', 'Bu sohbete eriÃ…Å¸imin yok.');
  return m;
}

async function ensureChildContactAllowed(childId: string, otherId: string) {
  const perm = await prisma.contactPermission.findFirst({ where: { ownerId: childId, contactId: otherId, revokedAt: null } });
  if (!perm) throw new AppError(403, 'CHILD_CONTACT_NOT_ALLOWED', 'Bu kiÃ…Å¸i iÃƒÂ§in ebeveyn izni yok.');
}

async function canSendInConversation(conversationId: string, senderId: string) {
  const conv = await prisma.conversation.findUnique({
    where: { id: conversationId },
    include: { members: { include: { user: true } } },
  });
  if (!conv) throw new AppError(404, 'NOT_FOUND', 'Sohbet bulunamadÃ„Â±.');
  const isMember = conv.members.some((m: any) => m.userId === senderId);
  if (!isMember) throw new AppError(403, 'NOT_MEMBER', 'Bu sohbete eriÃ…Å¸imin yok.');

  // Enforce child rules
  for (const m of conv.members) {
    if (m.user.role === 'CHILD') {
      // child must have permission for every other member in direct; in group, must be permitted by guardian (membership is approval proxy) but also ensure no revoked blanket access? We'll enforce: for direct, explicit permission required. for group, membership allowed but if child's permission model is used, we require at least guardian created/approved (we rely on membership creation checks).
      if (conv.type === 'DIRECT') {
        const other = conv.members.find((x: any) => x.userId !== m.userId);
        if (other) await ensureChildContactAllowed(m.userId, other.userId);
      } else {
        // group: ensure child is still active and has at least being a permitted member; membership creation is guarded.
        // also block if child account inactive
        if (!m.user.isActive) throw new AppError(403, 'CHILD_INACTIVE', 'Ãƒâ€¡ocuk hesabÃ„Â± aktif deÃ„Å¸il.');
      }
    }
  }
  return conv;
}

conversationsRouter.get('/', asyncHandler(async (req: AuthedRequest, res) => {
  const userId = req.auth!.userId;
  const memberships = await prisma.conversationMember.findMany({
    where: { userId },
    include: {
      conversation: {
        include: {
          members: { include: { user: { include: { profile: true } } } },
          messages: { orderBy: { createdAt: 'desc' }, take: 1, include: { sender: { include: { profile: true } } } },
          group: true,
        },
      },
    },
    orderBy: { conversation: { updatedAt: 'desc' } },
  });

  const items = memberships.map((m: any) => {
    const c = m.conversation;
    const others = c.members.filter((x: any) => x.userId !== userId);
    const title = c.type === 'GROUP'
      ? (c.group?.name || c.title || 'Grup')
      : (others[0]?.user.profile?.displayName || others[0]?.user.username || 'Sohbet');
    const last = c.messages[0];
    return {
      id: c.id,
      type: c.type,
      title,
      avatarUrl: c.type === 'GROUP' ? (c.group?.avatarUrl ?? null) : (others[0]?.user.profile?.avatarUrl ?? null),
      members: c.members.map((mm: any) => ({ userId: mm.userId, username: mm.user.username, displayName: mm.user.profile?.displayName, role: mm.role, accountRole: mm.user.role })),
      lastMessage: last ? {
        id: last.id,
        body: last.deletedAt ? 'Bu mesaj silindi' : (last.type === 'VOICE' ? 'ÄŸÅ¸ÂÂ¤ Sesli mesaj' : (last.body ?? '')),
        senderId: last.senderId,
        senderName: last.sender.profile?.displayName ?? last.sender.username,
        createdAt: last.createdAt,
        type: last.type,
      } : null,
      lastReadAt: m.lastReadAt,
      mutedUntil: m.mutedUntil,
      archivedAt: m.archivedAt,
      updatedAt: c.updatedAt,
    };
  });

  res.json({ conversations: items });
}));

conversationsRouter.post('/direct', asyncHandler(async (req: AuthedRequest, res) => {
  const schema = z.object({ username: z.string().min(1) });
  const { username } = schema.parse(req.body);
  const me = await prisma.user.findUnique({ where: { id: req.auth!.userId }, include: { profile: true } });
  if (!me) throw new AppError(404, 'NOT_FOUND', 'KullanÃ„Â±cÃ„Â± bulunamadÃ„Â±.');
  const other = await prisma.user.findUnique({ where: { usernameNorm: normalizeUsername(username) }, include: { profile: true } });
  if (!other) throw new AppError(404, 'USER_NOT_FOUND', 'KullanÃ„Â±cÃ„Â± bulunamadÃ„Â±.');
  if (other.id === me.id) throw new AppError(400, 'SELF_CHAT', 'Kendinle sohbet baÃ…Å¸latamazsÃ„Â±n.');

  // Permission checks for child participants
  if (me.role === 'CHILD') await ensureChildContactAllowed(me.id, other.id);
  if (other.role === 'CHILD') await ensureChildContactAllowed(other.id, me.id);

  // Find existing direct conversation
  const existing = await prisma.conversation.findFirst({
    where: {
      type: 'DIRECT',
      AND: [
        { members: { some: { userId: me.id } } },
        { members: { some: { userId: other.id } } },
      ],
    },
    include: { members: true },
  });
  if (existing && existing.members.length === 2) {
    return res.json({ conversation: { id: existing.id } });
  }

  // Simple mode: require accepted contact request for normal users
  if (me.role !== 'CHILD' && other.role !== 'CHILD') {
    const accepted = await prisma.contactRequest.findFirst({
      where: {
        status: 'ACCEPTED',
        OR: [
          { fromUserId: me.id, toUserId: other.id },
          { fromUserId: other.id, toUserId: me.id },
        ],
      },
    });
    if (!accepted) throw new AppError(403, 'CONTACT_NOT_ACCEPTED', 'Önce voyn isteği gönderip onaylanmasını beklemelisin.');
  }

  const conv = await prisma.conversation.create({
    data: {
      type: 'DIRECT',
      createdById: me.id,
      members: { create: [{ userId: me.id, role: 'MEMBER' }, { userId: other.id, role: 'MEMBER' }] },
    },
  });
  res.status(201).json({ conversation: { id: conv.id } });
}));

conversationsRouter.post('/group', asyncHandler(async (req: AuthedRequest, res) => {
  const schema = z.object({ title: z.string().min(1).max(60), memberUsernames: z.array(z.string()).default([]) });
  const body = schema.parse(req.body);
  const me = await prisma.user.findUnique({ where: { id: req.auth!.userId } });
  if (!me) throw new AppError(404, 'NOT_FOUND', 'KullanÃ„Â±cÃ„Â± bulunamadÃ„Â±.');
  if (me.role === 'CHILD') throw new AppError(403, 'FORBIDDEN', 'Ãƒâ€¡ocuk hesaplarÃ„Â± grup oluÃ…Å¸turamaz.');

  const members: { userId: string; role: 'ADMIN' | 'MEMBER' }[] = [{ userId: me.id, role: 'ADMIN' }];
  for (const uname of body.memberUsernames) {
    const u = await prisma.user.findUnique({ where: { usernameNorm: normalizeUsername(uname) } });
    if (!u || u.id === me.id) continue;
    if (u.role === 'CHILD') {
      // Only allow if requester is guardian of this child
      const link = await prisma.guardianRelationship.findUnique({ where: { guardianId_childId: { guardianId: me.id, childId: u.id } } });
      if (!link) throw new AppError(403, 'CHILD_APPROVAL_REQUIRED', `Ãƒâ€¡ocuk hesabÃ„Â± (${u.username}) gruba eklenemez: ebeveyn onayÃ„Â±/yetkisi gerekli.`);
    }
    if (!members.some((m: any) => m.userId === u.id)) members.push({ userId: u.id, role: 'MEMBER' });
  }

  const conv = await prisma.conversation.create({
    data: {
      type: 'GROUP',
      title: body.title.trim(),
      createdById: me.id,
      members: { create: members.map((m: any) => ({ userId: m.userId, role: m.role })) },
      group: { create: { name: body.title.trim() } },
    },
  });
  res.status(201).json({ conversation: { id: conv.id } });
}));

conversationsRouter.get('/:id/messages', asyncHandler(async (req: AuthedRequest, res) => {
  const id = String(req.params.id);
  await assertMember(id, req.auth!.userId);
  // also enforce child permission state for direct convs
  await canSendInConversation(id, req.auth!.userId);

  const limit = Math.min(Number(req.query.limit ?? 50), 100);
  const before = req.query.before ? new Date(String(req.query.before)) : null;
  const messages = await prisma.message.findMany({
    where: { conversationId: id, ...(before ? { createdAt: { lt: before } } : {}) },
    orderBy: { createdAt: 'desc' },
    take: limit,
    include: { sender: { include: { profile: true } }, voiceAttachment: true, receipts: true },
  });
  res.json({ messages: messages.reverse().map((m: any) => ({
    id: m.id,
    conversationId: m.conversationId,
    senderId: m.senderId,
    senderName: m.sender.profile?.displayName ?? m.sender.username,
    type: m.type,
    body: m.deletedAt ? null : m.body,
    deletedAt: m.deletedAt,
    editedAt: m.editedAt,
    createdAt: m.createdAt,
    clientMessageId: m.clientMessageId,
    voice: m.voiceAttachment ? { url: `/api/uploads/voice/${m.voiceAttachment.storagePath.split('/').pop()}`, durationMs: m.voiceAttachment.durationMs, mimeType: m.voiceAttachment.mimeType, sizeBytes: m.voiceAttachment.sizeBytes } : null,
    receipts: m.receipts.map((r: any) => ({ userId: r.userId, deliveredAt: r.deliveredAt, readAt: r.readAt })),
  })) });
}));

conversationsRouter.post('/:id/messages', asyncHandler(async (req: AuthedRequest, res) => {
  const id = String(req.params.id);
  const schema = z.object({ body: z.string().min(1).max(4000), clientMessageId: z.string().max(100).optional() });
  const body = schema.parse(req.body);
  const conv = await canSendInConversation(id, req.auth!.userId);

  if (body.clientMessageId) {
    const existing = await prisma.message.findUnique({ where: { senderId_clientMessageId: { senderId: req.auth!.userId, clientMessageId: body.clientMessageId } } });
    if (existing) return res.json({ message: { id: existing.id, createdAt: existing.createdAt, duplicate: true } });
  }

  const message = await prisma.message.create({
    data: {
      conversationId: id,
      senderId: req.auth!.userId,
      type: 'TEXT',
      body: body.body.trim(),
      clientMessageId: body.clientMessageId,
    },
    include: { sender: { include: { profile: true } }, receipts: true, voiceAttachment: true },
  });
  await prisma.conversation.update({ where: { id }, data: { updatedAt: new Date(), lastMessageAt: message.createdAt } });

  // create delivery receipts for other members
  const members = await prisma.conversationMember.findMany({ where: { conversationId: id } });
  const others = members.filter((m: any) => m.userId !== req.auth!.userId);
  if (others.length) {
    await prisma.messageReceipt.createMany({
      data: others.map((o: any) => ({ messageId: message.id, userId: o.userId, deliveredAt: new Date() })),
      skipDuplicates: true,
    });
  }

  const payload = {
    id: message.id,
    conversationId: id,
    senderId: message.senderId,
    senderName: message.sender.profile?.displayName ?? message.sender.username,
    type: message.type,
    body: message.body,
    createdAt: message.createdAt,
    clientMessageId: message.clientMessageId,
    voice: null,
  };

  emitToUsers(members.map((m: any) => m.userId), 'message:new', payload);
  // push to others
  for (const o of others) {
    void sendPushToUser(o.userId, { title: payload.senderName || 'VOYN', body: payload.type === 'VOICE' ? '🎤 Sesli mesaj' : (payload.body || 'Yeni mesaj'), url: '/' });
  }
  res.status(201).json({ message: payload });
}));

conversationsRouter.post('/:id/read', asyncHandler(async (req: AuthedRequest, res) => {
  const id = String(req.params.id);
  await assertMember(id, req.auth!.userId);
  const now = new Date();
  await prisma.conversationMember.update({ where: { conversationId_userId: { conversationId: id, userId: req.auth!.userId } }, data: { lastReadAt: now } });
  await prisma.messageReceipt.updateMany({ where: { message: { conversationId: id }, userId: req.auth!.userId, readAt: null }, data: { readAt: now } });
  const members = await prisma.conversationMember.findMany({ where: { conversationId: id } });
  emitToUsers(members.map((m: any) => m.userId), 'conversation:read', { conversationId: id, userId: req.auth!.userId, readAt: now.toISOString() });
  res.json({ ok: true });
}));



conversationsRouter.delete('/:id/messages/:messageId', asyncHandler(async (req: AuthedRequest, res) => {
  const conversationId = String(req.params.id);
  const messageId = String(req.params.messageId);
  await assertMember(conversationId, req.auth!.userId);
  const msg = await prisma.message.findUnique({ where: { id: messageId } });
  if (!msg || msg.conversationId !== conversationId) throw new AppError(404, 'NOT_FOUND', 'Mesaj bulunamadı.');
  if (msg.senderId !== req.auth!.userId) throw new AppError(403, 'FORBIDDEN', 'Sadece kendi mesajını silebilirsin.');
  await prisma.message.update({ where: { id: messageId }, data: { deletedAt: new Date(), body: null } });
  const members = await prisma.conversationMember.findMany({ where: { conversationId } });
  emitToUsers(members.map((m: any) => m.userId), 'message:deleted', { conversationId, messageId });
  res.json({ ok: true });
}));

conversationsRouter.delete('/:id/messages', asyncHandler(async (req: AuthedRequest, res) => {
  const conversationId = String(req.params.id);
  await assertMember(conversationId, req.auth!.userId);
  await prisma.message.deleteMany({ where: { conversationId } });
  await prisma.conversation.update({ where: { id: conversationId }, data: { lastMessageAt: null } }).catch(() => null);
  const members = await prisma.conversationMember.findMany({ where: { conversationId } });
  emitToUsers(members.map((m: any) => m.userId), 'conversation:cleared', { conversationId });
  res.json({ ok: true });
}));
