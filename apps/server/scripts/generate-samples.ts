import { generateSamples } from '../src/db/generateSamples.js';
import { logger } from '../src/lib/logger.js';

generateSamples().catch((err) => {
  logger.error({ err }, 'Failed to generate sample documents');
  process.exitCode = 1;
});
