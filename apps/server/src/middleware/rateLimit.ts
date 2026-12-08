import rateLimit from 'express-rate-limit';
import type { Request, Response } from 'express';

function createLimiter(max: number, windowMs: number, message: string) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (req: Request, res: Response) => {
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message,
          requestId: req.requestId ?? 'unknown',
        },
      });
    },
  });
}

export const uploadRateLimiter = createLimiter(
  30,
  60 * 1000,
  'Too many document upload requests. Please wait before retrying.',
);

export const analysisRateLimiter = createLimiter(
  20,
  60 * 1000,
  'Too many analysis requests. Please wait before retrying.',
);
