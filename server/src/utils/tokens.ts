import jwt from 'jsonwebtoken';
import { config } from '../config.js';

export type AccessPayload = { sub: string; sid: string; did: string; role: string };
export type RefreshPayload = { sub: string; sid: string; did: string; jti: string };

export function signAccess(payload: AccessPayload): string {
  return jwt.sign(payload, config.jwtAccessSecret, { expiresIn: config.accessTtlSec });
}

export function signRefresh(payload: RefreshPayload): string {
  return jwt.sign(payload, config.jwtRefreshSecret, { expiresIn: config.refreshTtlSec });
}

export function verifyAccess(token: string): AccessPayload {
  return jwt.verify(token, config.jwtAccessSecret) as AccessPayload;
}

export function verifyRefresh(token: string): RefreshPayload {
  return jwt.verify(token, config.jwtRefreshSecret) as RefreshPayload;
}
