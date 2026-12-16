import express, { Request, Response, NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import helmet from 'helmet';
import cors from 'cors';
import { AppError } from './shared/errors';
import { tablesRouter } from './modules/tables/routes';
import { authRouter } from './modules/auth/routes';
import { catalogRouter } from './modules/catalog/routes';
import { ordersRouter } from './modules/orders/routes';
import { billsRouter } from './modules/bills/routes';
import { reportsRouter } from './modules/reports/routes';
import { onboardingRouter } from './modules/onboarding/routes';
import { workersRouter } from './modules/restaurant/memberships/routes';
import { platformRouter } from './modules/platform/routes';
import { settingsRouter } from './modules/restaurant/settings/routes';
import { query } from './shared/db/connection';

export function createApp() {
  const app = express();

  const corsOrigin = process.env.CORS_ORIGIN || 'http://localhost:5173';
  if (corsOrigin === '*') {
    throw new Error('CORS_ORIGIN no puede ser "*" en una API autenticada');
  }

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
          imgSrc: ["'self'", 'https:', 'data:', 'blob:'],
          connectSrc: ["'self'"],
          frameAncestors: ["'none'"],
        },
      },
      frameguard: { action: 'deny' },
      noSniff: true,
      hsts: {
        maxAge: 31536000,
        includeSubDomains: true,
      },
    })
  );

  app.use(
    cors({
      origin: corsOrigin.split(',').map((o) => o.trim()),
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));
  app.use('/uploads', express.static(path.resolve(process.cwd(), 'uploads')));

  app.get('/health', (_req: Request, res: Response) => {
    res.status(200).json({ status: 'ok' });
  });

  // Railway uses this readiness check before routing traffic to a new deployment.
  app.get('/ready', async (_req: Request, res: Response) => {
    try {
      await query('SELECT 1');
      res.status(200).json({ status: 'ready' });
    } catch {
      res.status(503).json({ status: 'not_ready' });
    }
  });

  app.use(authRouter);
  app.use(tablesRouter);
  app.use(catalogRouter);
  app.use(ordersRouter);
  app.use(billsRouter);
  app.use(reportsRouter);
  app.use(onboardingRouter);
  app.use(workersRouter);
  app.use(platformRouter);
  app.use(settingsRouter);

  // En producción (Railway / Docker), Express sirve el frontend compilado si existe
  const frontendDistPath = path.resolve(process.cwd(), 'frontend', 'dist');
  if (fs.existsSync(frontendDistPath)) {
    app.use(express.static(frontendDistPath));
    app.use((req: Request, res: Response, next: NextFunction) => {
      if (
        req.method === 'GET' &&
        !req.path.startsWith('/api') &&
        !req.path.startsWith('/uploads') &&
        req.path !== '/health'
      ) {
        res.sendFile(path.join(frontendDistPath, 'index.html'));
        return;
      }
      next();
    });
  }

  // Manejo centralizado de errores (nunca expone stack traces al cliente)
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
      res.status(err.statusCode).json({
        error: err.constructor.name,
        message: err.message,
      });
      return;
    }

    console.error('Error no controlado:', err.message);
    res.status(500).json({
      error: 'INTERNAL_SERVER_ERROR',
      message: 'Ocurrió un error interno',
    });
  });

  return app;
}

export default createApp;
