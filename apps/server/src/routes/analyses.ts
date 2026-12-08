import { CreateAnalysisRequestSchema } from '@workbench/shared';
import { Router } from 'express';
import { AppError } from '../lib/errors.js';
import { analysisRateLimiter } from '../middleware/rateLimit.js';
import type { AnalysisService } from '../services/analysisService.js';

/**
 * Analysis creation and retrieval routes under /api/v1/analyses.
 */
export function createAnalysesRouter(analysisService: AnalysisService): Router {
  const router = Router();

  router.post('/', analysisRateLimiter, async (req, res, next) => {
    try {
      const parsed = CreateAnalysisRequestSchema.parse(req.body);
      const result = await analysisService.createAndRunAnalysis(
        parsed.instruction,
        parsed.documentIds,
      );
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', (req, res, next) => {
    try {
      const { id } = req.params;
      if (!id) {
        throw new AppError('VALIDATION_ERROR', 'Analysis ID is required', 400);
      }
      const result = analysisService.getAnalysis(id);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
