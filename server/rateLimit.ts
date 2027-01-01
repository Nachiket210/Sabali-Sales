import type { NextFunction, Request, Response } from 'express';

interface Bucket {
  timestamps: number[];
}

export function createRateLimiter(options: { windowMs: number; max: number; label: string }) {
  const buckets = new Map<string, Bucket>();

  // Periodic lightweight cleanup to avoid unbounded map growth
  setInterval(() => {
    const cutoff = Date.now() - options.windowMs;
    for (const [key, bucket] of buckets.entries()) {
      const kept = bucket.timestamps.filter((t) => t > cutoff);
      if (kept.length === 0) buckets.delete(key);
      else bucket.timestamps = kept;
    }
  }, Math.max(options.windowMs, 60_000)).unref();

  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${options.label}:${ip}`;
    const now = Date.now();
    const cutoff = now - options.windowMs;
    const bucket = buckets.get(key) ?? { timestamps: [] };
    bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);

    if (bucket.timestamps.length >= options.max) {
      res.status(429).json({
        error: 'Too many requests. Please wait a moment and try again.',
      });
      return;
    }

    bucket.timestamps.push(now);
    buckets.set(key, bucket);
    next();
  };
}
