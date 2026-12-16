import express, { Request, Response, NextFunction } from 'express';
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
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'https:', 'data:'],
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
