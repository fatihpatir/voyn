import argon2 from 'argon2';
import crypto from 'crypto';

export async function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
}

export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}

export function sha256(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export function randomToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function normalizeUsername(username: string): string {
  return username.trim().toLowerCase();
}

export function isValidUsername(username: string): boolean {
  return /^[a-zA-Z0-9_]{3,24}$/.test(username.trim());
}

export function passwordPolicyIssues(password: string): string[] {
  const issues: string[] = [];
  // Simple PIN mode (easy for school/friends use): 6 digits
  if (/^\d{6}$/.test(password)) return [];
  if (password.length < 8) issues.push('En az 8 karakter olmalı (veya 6 haneli PIN).');
  if (!/[A-Z]/.test(password)) issues.push('En az bir büyük harf içermeli.');
  if (!/[a-z]/.test(password)) issues.push('En az bir küçük harf içermeli.');
  if (!/[0-9]/.test(password)) issues.push('En az bir rakam içermeli.');
  return issues;
}
