import { Request, Response, NextFunction } from 'express';

interface Bucket {
  timestamps: number[];
}

export interface RateLimitOptions {
  windowMs: number;
  maxRequests: number | (() => number);
  keyPrefix: string;
}

const stores = new Map<string, Map<string, Bucket>>();

/**
 * Limitador de tasa en memoria por IP (ventana deslizante).
 * Protege endpoints críticos (login, registro, verificación, escaneo QR) contra fuerza bruta.
 */
export function createRateLimiter(options: RateLimitOptions) {
  const store = new Map<string, Bucket>();
  stores.set(options.keyPrefix, store);

  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${options.keyPrefix}:${ip}`;
    const now = Date.now();
    const cutoff = now - options.windowMs;
    const limit =
      typeof options.maxRequests === 'function' ? options.maxRequests() : options.maxRequests;

    const bucket = store.get(key) || { timestamps: [] };
    bucket.timestamps = bucket.timestamps.filter((ts) => ts > cutoff);

    if (bucket.timestamps.length >= limit) {
      const retryAfterSec = Math.ceil((bucket.timestamps[0] + options.windowMs - now) / 1000);
      res.setHeader('Retry-After', String(Math.max(retryAfterSec, 1)));
      res.status(429).json({
        error: 'RATE_LIMIT_EXCEEDED',
        message: 'Demasiadas solicitudes. Intenta nuevamente más tarde.',
      });
      return;
    }

    bucket.timestamps.push(now);
    store.set(key, bucket);
    next();
  };
}

export function resetRateLimiters(): void {
  for (const store of stores.values()) {
    store.clear();
  }
}
