import type { ErrorCode } from '@workbench/shared';

/**
 * Typed application error mapped consistently to API JSON error responses.
 */
export class AppError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
    public readonly statusCode: number = 400,
  ) {
    super(message);
    this.name = 'AppError';
  }
}
