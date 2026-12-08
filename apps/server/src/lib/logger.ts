import pino from 'pino';

/**
 * Structured application logger. Never log document contents or PII — log IDs, sizes, and status codes only.
 */
export const logger = pino({
  level: process.env.NODE_ENV === 'test' ? 'silent' : (process.env.LOG_LEVEL ?? 'info'),
  redact: {
    paths: ['req.headers.authorization', 'req.headers.cookie', 'apiKey', 'LLM_API_KEY'],
    remove: true,
  },
});
