import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import path from 'path';
import fs from 'fs';
import http from 'http';
import { config } from './config.js';
import { prisma } from './prisma.js';
import { errorHandler } from './middleware/error.js';
import { authRouter } from './routes/auth.js';
import { usersRouter } from './routes/users.js';
import { guardianRouter } from './routes/guardian.js';
import { conversationsRouter } from './routes/conversations.js';
import { uploadsRouter } from './routes/uploads.js';
import { pushRouter } from './routes/push.js';
import { contactsRouter } from './routes/contacts.js';
import { initSocket } from './socket.js';

async function main() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cors({
    origin(origin, cb) {
      if (!origin || config.clientOrigins.includes(origin)) return cb(null, true);
      return cb(null, false);
    },
    credentials: true,
  }));
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 100, standardHeaders: true, legacyHeaders: false });
  app.use('/api/auth/login', authLimiter);
  app.use('/api/auth/register', authLimiter);
  app.use('/api/auth/recover', rateLimit({ windowMs: 15 * 60 * 1000, max: 20, standardHeaders: true, legacyHeaders: false }));

  app.get('/api/health', (_req, res) => res.json({ ok: true, name: 'VOYN API', ts: new Date().toISOString() }));

  app.use('/api/auth', authRouter);
  app.use('/api/users', usersRouter);
  app.use('/api/guardian', guardianRouter);
  app.use('/api/conversations', conversationsRouter);
  app.use('/api/uploads', uploadsRouter);
  app.use('/api/push', pushRouter);
  app.use('/api/contacts', contactsRouter);

  // Serve client in production
  const clientDist = path.resolve(process.cwd(), '../client/dist');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) return next();
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  app.use(errorHandler);

  const server = http.createServer(app);
  initSocket(server);

  server.listen(config.port, () => {
    console.log(`[voyn] API listening on http://localhost:${config.port}`);
  });
}

main().catch((e) => {
  console.error('Failed to start server', e);
  process.exit(1);
});
