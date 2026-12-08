import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  ChunkRecord,
  DocumentSummary,
  UploadBatchResponse,
  UploadFileResult,
} from '@workbench/shared';
import type { AppConfig } from '../config.js';
import type { WorkbenchRepository } from '../db/repositories.js';
import { AppError } from '../lib/errors.js';
import { logger } from '../lib/logger.js';
import { chunkDocument } from '../pipeline/chunker.js';
import { extractDocumentContent } from '../pipeline/extractors/index.js';
import { sanitizeFilename, validateUploadedFile } from '../pipeline/validate.js';

export interface IncomingUploadFile {
  originalName: string;
  buffer: Buffer;
}

/**
 * Manages document validation, extraction, chunking, storage, listing, and deletion.
 */
export class DocumentService {
  constructor(
    private readonly repo: WorkbenchRepository,
    private readonly config: AppConfig,
  ) {}

  /**
   * Processes a batch of uploaded files independently so one invalid file never aborts valid siblings.
   */
  async ingestBatch(files: IncomingUploadFile[]): Promise<UploadBatchResponse> {
    fs.mkdirSync(this.config.uploadDir, { recursive: true });
    const results: UploadFileResult[] = [];
    let acceptedCount = 0;
    let rejectedCount = 0;

    for (const file of files) {
      const res = await this.ingestSingle(file);
      results.push(res);
      if (res.status === 'accepted') {
        acceptedCount += 1;
      } else {
        rejectedCount += 1;
      }
    }

    return { results, acceptedCount, rejectedCount };
  }

  private async ingestSingle(file: IncomingUploadFile): Promise<UploadFileResult> {
    const safeName = sanitizeFilename(file.originalName);

    let validated;
    try {
      validated = await validateUploadedFile(
        safeName,
        file.buffer,
        this.config.maxFileBytes,
      );
    } catch (err) {
      const appErr =
        err instanceof AppError
          ? err
          : new AppError('UNSUPPORTED_TYPE', 'File failed validation', 415);
      logger.warn(
        { filename: safeName, sizeBytes: file.buffer.byteLength, code: appErr.code },
        'Rejected upload during validation',
      );
      return {
        originalName: safeName,
        status: 'rejected',
        errorCode: appErr.code,
        errorMessage: appErr.message,
      };
    }

    const id = `doc-${crypto.randomUUID()}`;
    const sha256 = crypto.createHash('sha256').update(file.buffer).digest('hex');
    const storedName = `${crypto.randomUUID()}${validated.extension}`;
    const storedPath = path.join(this.config.uploadDir, storedName);
    const createdAt = new Date().toISOString();

    fs.writeFileSync(storedPath, file.buffer);

    this.repo.insertDocument({
      id,
      originalName: validated.sanitizedName,
      storedName,
      mime: validated.mime,
      sizeBytes: validated.sizeBytes,
      sha256,
      status: 'uploaded',
      errorCode: null,
      errorMessage: null,
      charCount: 0,
      createdAt,
    });

    try {
      const extracted = await extractDocumentContent(validated.mime, file.buffer);
      const chunks = chunkDocument(id, extracted.sections);

      this.repo.insertChunks(chunks);
      this.repo.updateDocumentStatus(id, 'parsed', extracted.charCount, null, null);

      const docSummary = this.repo.getDocumentById(id);
      logger.info(
        {
          documentId: id,
          sizeBytes: validated.sizeBytes,
          charCount: extracted.charCount,
          chunkCount: chunks.length,
        },
        'Document parsed and chunked',
      );

      return {
        id,
        originalName: validated.sanitizedName,
        status: 'accepted',
        documentStatus: 'parsed',
        ...(docSummary ? { document: docSummary } : {}),
      };
    } catch (err) {
      const appErr =
        err instanceof AppError
          ? err
          : new AppError('CORRUPT_OR_UNREADABLE', 'Failed to extract document text', 422);

      this.repo.updateDocumentStatus(id, 'failed', 0, appErr.code, appErr.message);
      const docSummary = this.repo.getDocumentById(id);

      logger.warn(
        { documentId: id, sizeBytes: validated.sizeBytes, code: appErr.code },
        'Document extraction failed',
      );

      return {
        id,
        originalName: validated.sanitizedName,
        status: 'rejected',
        documentStatus: 'failed',
        errorCode: appErr.code,
        errorMessage: appErr.message,
        ...(docSummary ? { document: docSummary } : {}),
      };
    }
  }

  listDocuments(): DocumentSummary[] {
    return this.repo.listDocuments();
  }

  getDocument(id: string): DocumentSummary {
    const doc = this.repo.getDocumentById(id);
    if (!doc) {
      throw new AppError('NOT_FOUND', `Document ${id} not found`, 404);
    }
    return doc;
  }

  getChunk(documentId: string, chunkId: string): ChunkRecord {
    const doc = this.repo.getDocumentById(documentId);
    if (!doc) {
      throw new AppError('NOT_FOUND', `Document ${documentId} not found`, 404);
    }
    const chunk = this.repo.getChunkById(chunkId);
    if (!chunk || chunk.documentId !== documentId) {
      throw new AppError('NOT_FOUND', `Chunk ${chunkId} not found for document ${documentId}`, 404);
    }
    return chunk;
  }

  deleteDocument(id: string): void {
    const removed = this.repo.deleteDocument(id);
    if (!removed) {
      throw new AppError('NOT_FOUND', `Document ${id} not found`, 404);
    }
    const storedPath = path.join(this.config.uploadDir, removed.stored_name);
    if (fs.existsSync(storedPath)) {
      fs.unlinkSync(storedPath);
    }
    logger.info({ documentId: id }, 'Deleted document and stored file');
  }
}
