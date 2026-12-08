import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { AppConfig } from './config.js';
import type { SqliteDb } from './db/connection.js';
import { WorkbenchRepository } from './db/repositories.js';
import { AppError } from './lib/errors.js';
import { errorHandlerMiddleware } from './middleware/errorHandler.js';
import { requestIdMiddleware } from './middleware/requestId.js';
import { requestLoggerMiddleware } from './middleware/requestLogger.js';
import { createDocumentsRouter } from './routes/documents.js';
import { createHealthRouter } from './routes/health.js';
import { DocumentService } from './services/documentService.js';

export interface AppDependencies {
  config: AppConfig;
  db: SqliteDb;
}

/**
 * Builds and configures the Express application for production or supertest testing.
 */
export function createApp({ config, db }: AppDependencies): Express {
  const app = express();
  const repo = new WorkbenchRepository(db);
  const documentService = new DocumentService(repo, config);

  app.disable('x-powered-by');
  app.use(requestIdMiddleware);
  app.use(requestLoggerMiddleware);
  app.use(
    helmet({
      contentSecurityPolicy: false,
    }),
  );

  const allowAllInDev = config.allowedOrigins.length === 0;
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowAllInDev || config.allowedOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(new Error('Not allowed by CORS'));
      },
      credentials: false,
    }),
  );

  app.use(express.json({ limit: '1mb' }));

  app.use('/api/v1/health', createHealthRouter(config));
  app.use('/api/v1/documents', createDocumentsRouter(documentService, config));

  app.use((_req, _res, next) => {
    next(new AppError('NOT_FOUND', 'API endpoint not found', 404));
  });

  app.use(errorHandlerMiddleware);
  return app;
}
