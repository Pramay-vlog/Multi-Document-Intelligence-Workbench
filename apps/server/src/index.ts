import { HealthResponseSchema } from '@workbench/shared';

/**
 * Placeholder server entrypoint; replaced with full Express app in Phase 3/4.
 */
export function getBootstrapInfo(): string {
  const health = HealthResponseSchema.parse({
    status: 'ok',
    provider: process.env.LLM_PROVIDER ?? 'mock',
    timestamp: new Date().toISOString(),
  });
  return `Server ready (${health.provider})`;
}
