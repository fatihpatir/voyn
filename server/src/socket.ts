import { Server as IOServer, Socket } from 'socket.io';
import type { Server as HttpServer } from 'http';
import { verifyAccess } from './utils/tokens.js';
import { prisma } from './prisma.js';
import { config } from './config.js';

let io: IOServer | null = null;
const userSockets = new Map<string, Set<string>>(); // userId -> socketIds

export function getIO() {
  if (!io) throw new Error('Socket.IO not initialized');
  return io;
}

export function emitToUsers(userIds: string[], event: string, payload: unknown) {
  if (!io) return;
  for (const uid of userIds) {
    const sids = userSockets.get(uid);
    if (!sids) continue;
    for (const sid of sids) io.to(sid).emit(event, payload);
  }
}

export function initSocket(server: HttpServer) {
  io = new IOServer(server, {
    cors: {
      origin(origin, cb) {
        if (!origin || config.clientOrigins.includes(origin)) return cb(null, true);
        return cb(null, false);
      },
      credentials: true,
    },
  });

  io.use(async (socket, next) => {
    try {
      const token = (socket.handshake.auth?.token as string) || (socket.handshake.headers.authorization?.toString().startsWith('Bearer ') ? socket.handshake.headers.authorization.toString().slice(7) : null);
      if (!token) return next(new Error('UNAUTHORIZED'));
      const payload = verifyAccess(token);
      const session = await prisma.session.findUnique({ where: { id: payload.sid } });
      if (!session || session.revokedAt || session.userId !== payload.sub || session.expiresAt < new Date()) return next(new Error('SESSION_INVALID'));
      (socket as any).auth = { userId: payload.sub, sessionId: payload.sid, deviceId: payload.did, role: payload.role };
      next();
    } catch {
      next(new Error('UNAUTHORIZED'));
    }
  });

  io.on('connection', async (socket: Socket) => {
    const auth = (socket as any).auth as { userId: string; sessionId: string; deviceId: string; role: string };
    const userId = auth.userId;
    if (!userSockets.has(userId)) userSockets.set(userId, new Set());
    userSockets.get(userId)!.add(socket.id);

    socket.join(`user:${userId}`);
    await prisma.userProfile.updateMany({ where: { userId }, data: { lastSeenAt: new Date() } });
    socket.broadcast.emit('presence:online', { userId });

    // join conversation rooms for quick scoping (optional)
    const memberships = await prisma.conversationMember.findMany({ where: { userId }, select: { conversationId: true } });
    for (const m of memberships) socket.join(`conv:${m.conversationId}`);

    socket.on('typing', async ({ conversationId, isTyping }) => {
      if (!conversationId) return;
      const member = await prisma.conversationMember.findUnique({ where: { conversationId_userId: { conversationId, userId } } });
      if (!member) return;
      socket.to(`conv:${conversationId}`).emit('typing', { conversationId, userId, isTyping: !!isTyping });
    });

    socket.on('conversation:join', async ({ conversationId }) => {
      const member = await prisma.conversationMember.findUnique({ where: { conversationId_userId: { conversationId, userId } } });
      if (member) socket.join(`conv:${conversationId}`);
    });

    socket.on('disconnect', async () => {
      const set = userSockets.get(userId);
      if (set) {
        set.delete(socket.id);
        if (set.size === 0) {
          userSockets.delete(userId);
          await prisma.userProfile.updateMany({ where: { userId }, data: { lastSeenAt: new Date() } });
          socket.broadcast.emit('presence:offline', { userId, lastSeenAt: new Date().toISOString() });
        }
      }
    });
  });

  return io;
}
