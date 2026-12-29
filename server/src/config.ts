import 'dotenv/config';

function req(name: string, fallback?: string): string {
  const v = process.env[name] ?? fallback;
  if (!v) throw new Error(`Missing env: ${name}`);
  return v;
}

export const config = {
  port: Number(process.env.PORT ?? 4000),
  nodeEnv: process.env.NODE_ENV ?? 'development',
  clientOrigin: process.env.CLIENT_ORIGIN ?? process.env.RENDER_EXTERNAL_URL ?? 'http://localhost:5173',
  databaseUrl: req('DATABASE_URL', 'postgresql://postgres:postgres@localhost:5432/voyn?schema=public'),
  jwtAccessSecret: req('JWT_ACCESS_SECRET', 'dev-access-secret-change-me'),
  jwtRefreshSecret: req('JWT_REFRESH_SECRET', 'dev-refresh-secret-change-me'),
  accessTtlSec: Number(process.env.ACCESS_TTL_SEC ?? 900), // 15 min
  refreshTtlSec: Number(process.env.REFRESH_TTL_SEC ?? 60 * 60 * 24 * 30), // 30 days
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  deviceLimit: Number(process.env.DEVICE_LIMIT ?? 5),
  uploadDir: process.env.UPLOAD_DIR ?? 'uploads',
  maxVoiceBytes: Number(process.env.MAX_VOICE_BYTES ?? 10 * 1024 * 1024), // 10MB
  vapidPublicKey: process.env.VAPID_PUBLIC_KEY ?? '',
  vapidPrivateKey: process.env.VAPID_PRIVATE_KEY ?? '',
  vapidSubject: process.env.VAPID_SUBJECT ?? 'mailto:admin@example.com',
};
