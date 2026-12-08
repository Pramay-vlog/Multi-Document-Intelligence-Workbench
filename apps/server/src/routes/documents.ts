import { Router } from 'express';
import multer from 'multer';
import type { AppConfig } from '../config.js';
import { AppError } from '../lib/errors.js';
import { uploadRateLimiter } from '../middleware/rateLimit.js';
import type { DocumentService } from '../services/documentService.js';

/**
 * Document upload, listing, chunk lookup, and deletion routes under /api/v1/documents.
 */
export function createDocumentsRouter(documentService: DocumentService, config: AppConfig): Router {
  const router = Router();

  // Set multer's hard ceiling above maxFileBytes so per-file oversize validation runs without aborting valid siblings.
  const hardFileCeiling = Math.max(config.maxFileBytes * 3, 30 * 1024 * 1024);

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      files: config.maxFiles,
      fileSize: hardFileCeiling,
    },
  });

  router.post(
    '/',
    uploadRateLimiter,
    upload.array('files', config.maxFiles),
    async (req, res, next) => {
      try {
        const uploaded = req.files;
        if (!Array.isArray(uploaded) || uploaded.length === 0) {
          throw new AppError(
            'VALIDATION_ERROR',
            'No files uploaded under multipart field "files"',
            400,
          );
        }

        const result = await documentService.ingestBatch(
          uploaded.map((file) => ({
            originalName: file.originalname,
            buffer: file.buffer,
          })),
        );

        const statusCode = result.rejectedCount > 0 ? 207 : 201;
        res.status(statusCode).json(result);
      } catch (err) {
        next(err);
      }
    },
  );

  router.get('/', (_req, res, next) => {
    try {
      const documents = documentService.listDocuments();
      res.json({ documents });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/chunks/:chunkId', (req, res, next) => {
    try {
      const { id, chunkId } = req.params;
      if (!id || !chunkId) {
        throw new AppError('VALIDATION_ERROR', 'Document ID and Chunk ID are required', 400);
      }
      const chunk = documentService.getChunk(id, chunkId);
      res.json({ chunk });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id', (req, res, next) => {
    try {
      const { id } = req.params;
      if (!id) {
        throw new AppError('VALIDATION_ERROR', 'Document ID is required', 400);
      }
      documentService.deleteDocument(id);
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  return router;
}
