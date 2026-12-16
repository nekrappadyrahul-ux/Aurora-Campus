import 'dotenv/config';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { createServer as createViteServer } from 'vite';
import academicRouter from './src/server/routes/academic.ts';
import adminRouter from './src/server/routes/admin.ts';
import authRouter from './src/server/routes/auth.ts';
import campusRouter from './src/server/routes/campus.ts';
import operationsRouter from './src/server/routes/operations.ts';
import { isDemoBootstrapped, seedUniversityData } from './src/server/seed.ts';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  // Security headers (CSP adjusted for Vite/Firebase popup & Google Fonts, frameguard omitted for AI Studio iframe)
  app.use(
    helmet({
      frameguard: false,
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "'unsafe-inline'", 'https://apis.google.com'],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com'],
          imgSrc: ["'self'", 'data:', 'blob:', 'https://lh3.googleusercontent.com'],
          connectSrc: [
            "'self'",
            'https://identitytoolkit.googleapis.com',
            'https://securetoken.googleapis.com',
            'https://www.googleapis.com',
          ],
          frameSrc: ["'self'", 'https://*.firebaseapp.com', 'https://accounts.google.com'],
        },
      },
      hsts: process.env.NODE_ENV === 'production',
    }),
  );

  // Strict CORS allowlist for explicit origins
  const allowedOrigins = new Set(
    [
      process.env['APP_URL'],
      ...(process.env['ALLOWED_ORIGINS'] ? process.env['ALLOWED_ORIGINS'].split(',') : []),
      'http://localhost:3000',
    ]
      .filter(Boolean)
      .map((u) => u!.trim()),
  );

  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && allowedOrigins.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization,X-CSRF-Token,X-Requested-With');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(cookieParser());
  app.use(express.json({ limit: '8mb' }));

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many authentication attempts. Please wait and retry.' },
  });

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 200,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Rate limit exceeded. Slow down requests.' },
  });

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  app.use('/api/auth', authLimiter, authRouter);
  app.use('/api/admin', apiLimiter, adminRouter);
  app.use('/api', apiLimiter, academicRouter);
  app.use('/api', apiLimiter, operationsRouter);
  app.use('/api', apiLimiter, campusRouter);

  // Centralized error handler (never leak stack traces in production)
  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('Unhandled server error:', err);
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}

async function startServer() {
  const app = createApp();
  const port = Number(process.env['PORT'] || 3000);

  // Optional auto-seed only if DEMO_ACCOUNT_PASSWORD is explicitly provided in environment
  const envDemoPass = process.env['DEMO_ACCOUNT_PASSWORD'];
  if (envDemoPass && envDemoPass.length >= 8) {
    isDemoBootstrapped()
      .then((claimed) => {
        if (!claimed) return seedUniversityData(envDemoPass);
        return null;
      })
      .catch((err) => console.error('Auto-seed skipped:', err));
  }

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Aurora Campus ERP server listening on http://0.0.0.0:${port}`);
  });
}

// Start server when executed directly (skip when imported by Vitest/Supertest)
if (process.env['VITEST'] !== 'true') {
  startServer();
}
