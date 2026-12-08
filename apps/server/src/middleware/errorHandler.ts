import type { ErrorCode } from '@workbench/shared';
import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { ZodError } from 'zod';
import { AppError } from '../lib/errors.js';
import { logger } from '../lib/logger.js';

/**
 * Centralised JSON error handler returning { error: { code, message, requestId } } without stack traces.
 */
export function errorHandlerMiddleware(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  const requestId = req.requestId ?? 'unknown';

  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        requestId,
      },
    });
    return;
  }

  if (err instanceof multer.MulterError) {
    let code: ErrorCode = 'VALIDATION_ERROR';
    let status = 400;
    let message = err.message;

    if (err.code === 'LIMIT_FILE_SIZE') {
      code = 'FILE_TOO_LARGE';
      status = 413;
      message = 'Uploaded file exceeds the maximum allowed size';
    } else if (err.code === 'LIMIT_FILE_COUNT') {
      code = 'VALIDATION_ERROR';
      status = 400;
      message = 'Too many files in a single upload batch';
    }

    res.status(status).json({
      error: { code, message, requestId },
    });
    return;
  }

  if (err instanceof ZodError) {
    const firstIssue = err.issues[0];
    const message = firstIssue
      ? `${firstIssue.path.join('.') || 'input'}: ${firstIssue.message}`
      : 'Invalid request payload';
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message,
        requestId,
      },
    });
    return;
  }

  const errMsg = err instanceof Error ? err.message : 'Unexpected server error';
  if (/not allowed by cors/i.test(errMsg)) {
    res.status(403).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Origin not allowed by CORS policy',
        requestId,
      },
    });
    return;
  }

  logger.error({ requestId, errName: err instanceof Error ? err.name : 'UnknownError' }, 'Unhandled server error');
  res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected internal error occurred',
      requestId,
    },
  });
}
