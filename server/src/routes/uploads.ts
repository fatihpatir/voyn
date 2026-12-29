import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { nanoid } from 'nanoid';
import { requireAuth, AuthedRequest } from '../middleware/auth.js';
import { asyncHandler } from '../utils/async.js';
import { config } from '../config.js';
import { prisma } from '../prisma.js';
import { AppError } from '../utils/errors.js';
import { emitToUsers } from '../socket.js';
import { verifyAccess } from '../utils/tokens.js';

export const uploadsRouter = Router();

const voiceDir = path.resolve(process.cwd(), config.uploadDir, 'voices');
fs.mkdirSync(voiceDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, voiceDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').slice(0, 10) || '.webm';
    cb(null, `${Date.now()}-${nanoid(10)}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: config.maxVoiceBytes },
  fileFilter: (_req, file, cb) => {
    if (!file.mimetype.startsWith('audio/')) return cb(new Error('Sadece ses dosyalarÄ± kabul edilir.'));
    cb(null, true);
  },
});

// Auth-protected voice file serving (supports ?t=token for audio element playback)
uploadsRouter.get('/voice/:file', asyncHandler(async (req: AuthedRequest, res) => {
  const header = req.headers.authorization;
  const q = typeof req.query.t === 'string' ? req.query.t : undefined;
  const token = header?.startsWith('Bearer ') ? header.slice(7) : q;
  if (!token) throw new AppError(401, 'UNAUTHORIZED', 'Oturum bulunamadÄ±.');
  let payload;
  try { payload = verifyAccess(token); } catch { throw new AppError(401, 'UNAUTHORIZED', 'Oturum geÃ§ersiz.'); }
  const session = await prisma.session.findUnique({ where: { id: payload.sid } });
  if (!session || session.revokedAt || session.userId !== payload.sub) throw new AppError(401, 'SESSION_INVALID', 'Oturum geÃ§ersiz.');

  const file = String(req.params.file).replace(/[^a-zA-Z0-9._-]/g, '');
  const full = path.join(voiceDir, file);
  if (!fs.existsSync(full)) throw new AppError(404, 'NOT_FOUND', 'Dosya bulunamadÄ±.');
  const attachment = await prisma.voiceAttachment.findFirst({ where: { storagePath: { endsWith: file } }, include: { message: { include: { conversation: { include: { members: true } } } } } });
  if (!attachment) throw new AppError(404, 'NOT_FOUND', 'Dosya bulunamadÄ±.');
  const isMember = attachment.message.conversation.members.some((m: any) => m.userId === payload.sub);
  if (!isMember) throw new AppError(403, 'FORBIDDEN', 'Bu dosyaya eriÅŸimin yok.');
  res.sendFile(full);
}));

// Send voice message
uploadsRouter.post('/conversations/:id/voice', requireAuth, upload.single('audio'), asyncHandler(async (req: AuthedRequest, res) => {
  const id = String(req.params.id);
  const file = req.file;
  if (!file) throw new AppError(400, 'NO_FILE', 'Ses dosyasÄ± gerekli.');
  const durationMs = req.body.durationMs ? Number(req.body.durationMs) : null;
  const clientMessageId = req.body.clientMessageId ? String(req.body.clientMessageId) : undefined;

  // membership + child permission check
  const conv = await prisma.conversation.findUnique({ where: { id }, include: { members: { include: { user: true } } } });
  if (!conv) throw new AppError(404, 'NOT_FOUND', 'Sohbet bulunamadÄ±.');
  if (!conv.members.some((m: any) => m.userId === req.auth!.userId)) throw new AppError(403, 'NOT_MEMBER', 'Bu sohbete eriÅŸimin yok.');
  // child checks
  for (const m of conv.members) {
    if (m.user.role === 'CHILD' && conv.type === 'DIRECT') {
      const other = conv.members.find((x: any) => x.userId !== m.userId);
      if (other) {
        const perm = await prisma.contactPermission.findFirst({ where: { ownerId: m.userId, contactId: other.userId, revokedAt: null } });
        if (!perm) throw new AppError(403, 'CHILD_CONTACT_NOT_ALLOWED', 'Bu kiÅŸi iÃ§in ebeveyn izni yok.');
      }
    }
  }

  if (clientMessageId) {
    const existing = await prisma.message.findUnique({ where: { senderId_clientMessageId: { senderId: req.auth!.userId, clientMessageId } } });
    if (existing) return res.json({ message: { id: existing.id, duplicate: true } });
  }

  const message = await prisma.message.create({
    data: {
      conversationId: id,
      senderId: req.auth!.userId,
      type: 'VOICE',
      body: null,
      clientMessageId,
      voiceAttachment: {
        create: {
          fileName: file.originalname || file.filename,
          mimeType: file.mimetype,
          sizeBytes: file.size,
          durationMs: durationMs ?? undefined,
          storagePath: `voices/${file.filename}`,
        },
      },
    },
    include: { sender: { include: { profile: true } }, voiceAttachment: true },
  });
  await prisma.conversation.update({ where: { id }, data: { updatedAt: new Date(), lastMessageAt: message.createdAt } });

  const members = await prisma.conversationMember.findMany({ where: { conversationId: id } });
  const others = members.filter((m: any) => m.userId !== req.auth!.userId);
  if (others.length) {
    await prisma.messageReceipt.createMany({ data: others.map((o: any) => ({ messageId: message.id, userId: o.userId, deliveredAt: new Date() })), skipDuplicates: true });
  }

  const payload = {
    id: message.id,
    conversationId: id,
    senderId: message.senderId,
    senderName: message.sender.profile?.displayName ?? message.sender.username,
    type: 'VOICE',
    body: null,
    createdAt: message.createdAt,
    clientMessageId: message.clientMessageId,
    voice: { url: `/api/uploads/voice/${file.filename}`, durationMs: message.voiceAttachment?.durationMs ?? null, mimeType: message.voiceAttachment?.mimeType, sizeBytes: message.voiceAttachment?.sizeBytes },
  };
  emitToUsers(members.map((m: any) => m.userId), 'message:new', payload);
  res.status(201).json({ message: payload });
}));

