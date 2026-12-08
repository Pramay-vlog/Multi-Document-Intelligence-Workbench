import crypto from 'node:crypto';
import type { AnalysisResult } from '@workbench/shared';
import type { AppConfig } from '../config.js';
import type { WorkbenchRepository } from '../db/repositories.js';
import { AppError } from '../lib/errors.js';
import { logger } from '../lib/logger.js';
import type { LlmProvider } from '../llm/types.js';
import {
  type DocumentWithChunks,
  LlmOutputValidationError,
  runTwoStageAnalysis,
} from '../pipeline/analyzer.js';

/**
 * Orchestrates multi-document analysis execution, validation, persistence, and retrieval.
 */
export class AnalysisService {
  constructor(
    private readonly repo: WorkbenchRepository,
    private readonly provider: LlmProvider,
    private readonly config: AppConfig,
  ) {}

  async createAndRunAnalysis(instruction: string, documentIds: string[]): Promise<AnalysisResult> {
    const uniqueIds = Array.from(new Set(documentIds));
    const docs = this.repo.getDocumentsByIds(uniqueIds);
    const docsById = new Map(docs.map((d) => [d.id, d]));

    const parsedDocs: DocumentWithChunks[] = [];
    for (const docId of uniqueIds) {
      const doc = docsById.get(docId);
      if (!doc || doc.status !== 'parsed') {
        continue;
      }
      const chunks = this.repo.getChunksByDocumentId(doc.id);
      if (chunks.length === 0) {
        continue;
      }
      parsedDocs.push({ document: doc, chunks });
    }

    if (parsedDocs.length < 2) {
      throw new AppError(
        'TOO_FEW_DOCUMENTS',
        'At least 2 valid parsed documents are required to run a comparison analysis',
        400,
      );
    }

    const analysisId = `anl-${crypto.randomUUID()}`;
    const createdAt = new Date().toISOString();

    this.repo.insertAnalysis({
      id: analysisId,
      instruction,
      provider: this.provider.name,
      createdAt,
    });

    try {
      const result = await runTwoStageAnalysis(
        analysisId,
        instruction,
        parsedDocs,
        this.provider,
        { maxDocChars: this.config.maxDocChars },
      );

      this.repo.completeAnalysis(result);
      logger.info(
        {
          analysisId,
          provider: this.provider.name,
          documentCount: parsedDocs.length,
          findingCount: result.findings.length,
        },
        'Analysis completed',
      );
      return result;
    } catch (err) {
      if (err instanceof LlmOutputValidationError) {
        this.repo.failAnalysis(analysisId, err.code, err.rawResponse);
        logger.error(
          { analysisId, code: err.code },
          'Analysis failed due to invalid LLM output after repair retry',
        );
        throw new AppError(err.code, err.message, err.statusCode);
      }
      const appErr =
        err instanceof AppError
          ? err
          : new AppError('INTERNAL_ERROR', 'Analysis failed unexpectedly', 500);
      this.repo.failAnalysis(analysisId, appErr.code, null);
      logger.error(
        {
          analysisId,
          code: appErr.code,
          errName: err instanceof Error ? err.name : 'UnknownError',
        },
        'Analysis failed',
      );
      throw appErr;
    }
  }

  getAnalysis(id: string): AnalysisResult {
    const record = this.repo.getAnalysisById(id);
    if (!record) {
      throw new AppError('NOT_FOUND', `Analysis ${id} not found`, 404);
    }
    if (record.status === 'completed' && record.result) {
      return record.result;
    }
    if (record.status === 'failed') {
      throw new AppError(
        record.errorCode ?? 'LLM_UNAVAILABLE',
        'Requested analysis did not complete successfully',
        502,
      );
    }
    throw new AppError('LLM_UNAVAILABLE', 'Analysis is still pending', 409);
  }
}
