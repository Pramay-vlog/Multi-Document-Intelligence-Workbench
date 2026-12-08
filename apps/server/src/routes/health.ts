import { HealthResponseSchema } from '@workbench/shared';
import { Router } from 'express';
import type { AppConfig } from '../config.js';

/**
 * Health check router under /api/v1/health.
 */
export function createHealthRouter(config: AppConfig): Router {
  const router = Router();

  router.get('/', (_req, res) => {
    const payload = HealthResponseSchema.parse({
      status: 'ok',
      provider: config.llmProvider,
      timestamp: new Date().toISOString(),
    });
    res.json(payload);
  });

  return router;
}
