import { Request, Response, NextFunction } from 'express';
import { verifyAccess } from '../utils/tokens.js';
import { prisma } from '../prisma.js';
import { AppError } from '../utils/errors.js';

export interface AuthedRequest extends Request {
  auth?: { userId: string; sessionId: string; deviceId: string; role: string };
}

export async function requireAuth(req: AuthedRequest, _res: Response, next: NextFunction) {
  try {
    const header = req.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) throw new AppError(401, 'UNAUTHORIZED', 'Oturum bulunamadı.');
    const payload = verifyAccess(token);
    const session = await prisma.session.findUnique({ where: { id: payload.sid } });
    if (!session || session.revokedAt || session.userId !== payload.sub) {
      throw new AppError(401, 'SESSION_INVALID', 'Oturum geçersiz.');
    }
    if (session.expiresAt < new Date()) throw new AppError(401, 'SESSION_EXPIRED', 'Oturum süresi doldu.');
    const device = await prisma.device.findUnique({ where: { id: payload.did } });
    if (!device || device.revokedAt) throw new AppError(401, 'DEVICE_REVOKED', 'Cihaz oturumu kapatılmış.');
    await prisma.device.update({ where: { id: device.id }, data: { lastActiveAt: new Date() } });
    req.auth = { userId: payload.sub, sessionId: payload.sid, deviceId: payload.did, role: payload.role };
    next();
  } catch (err) {
    next(err);
  }
}

export function requireRole(...roles: string[]) {
  return (req: AuthedRequest, _res: Response, next: NextFunction) => {
    if (!req.auth || !roles.includes(req.auth.role)) {
      return next(new AppError(403, 'FORBIDDEN', 'Bu işlem için yetkin yok.'));
    }
    next();
  };
}
