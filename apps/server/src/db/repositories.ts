import type {
  AnalysisResult,
  ChunkRecord,
  DocumentStatus,
  DocumentSummary,
  ErrorCode,
  Finding,
} from '@workbench/shared';
import { AnalysisResultSchema, ErrorCodeSchema } from '@workbench/shared';
import type { SqliteDb } from './connection.js';

export interface StoredDocumentRow {
  id: string;
  original_name: string;
  stored_name: string;
  mime: string;
  size_bytes: number;
  sha256: string;
  status: DocumentStatus;
  error_code: string | null;
  error_message: string | null;
  char_count: number;
  created_at: string;
  chunk_count?: number;
}

export interface InsertDocumentInput {
  id: string;
  originalName: string;
  storedName: string;
  mime: string;
  sizeBytes: number;
  sha256: string;
  status: DocumentStatus;
  errorCode: ErrorCode | null;
  errorMessage: string | null;
  charCount: number;
  createdAt: string;
}

interface ChunkRow {
  id: string;
  document_id: string;
  idx: number;
  page: number | null;
  row_ref: number | null;
  text: string;
  char_start: number;
  char_end: number;
}

interface AnalysisRow {
  id: string;
  instruction: string;
  provider: string;
  status: 'pending' | 'completed' | 'failed';
  result_json: string | null;
  raw_response: string | null;
  error_code: string | null;
  created_at: string;
}

function toErrorCode(val: string | null): ErrorCode | null {
  if (!val) return null;
  const parsed = ErrorCodeSchema.safeParse(val);
  return parsed.success ? parsed.data : 'INTERNAL_ERROR';
}

function mapDocumentSummary(row: StoredDocumentRow): DocumentSummary {
  return {
    id: row.id,
    originalName: row.original_name,
    mime: row.mime,
    sizeBytes: row.size_bytes,
    sha256: row.sha256,
    status: row.status,
    errorCode: toErrorCode(row.error_code),
    errorMessage: row.error_message,
    charCount: row.char_count,
    ...(typeof row.chunk_count === 'number' ? { chunkCount: row.chunk_count } : {}),
    createdAt: row.created_at,
  };
}

function mapChunk(row: ChunkRow): ChunkRecord {
  return {
    id: row.id,
    documentId: row.document_id,
    idx: row.idx,
    page: row.page,
    rowRef: row.row_ref,
    text: row.text,
    charStart: row.char_start,
    charEnd: row.char_end,
  };
}

/**
 * Parameterised repository for documents, chunks, analyses, and findings.
 */
export class WorkbenchRepository {
  constructor(private readonly db: SqliteDb) {}

  insertDocument(input: InsertDocumentInput): void {
    const stmt = this.db.prepare(`
      INSERT INTO documents (
        id, original_name, stored_name, mime, size_bytes, sha256,
        status, error_code, error_message, char_count, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    stmt.run(
      input.id,
      input.originalName,
      input.storedName,
      input.mime,
      input.sizeBytes,
      input.sha256,
      input.status,
      input.errorCode,
      input.errorMessage,
      input.charCount,
      input.createdAt,
    );
  }

  updateDocumentStatus(
    id: string,
    status: DocumentStatus,
    charCount: number,
    errorCode: ErrorCode | null = null,
    errorMessage: string | null = null,
  ): void {
    const stmt = this.db.prepare(`
      UPDATE documents
      SET status = ?, char_count = ?, error_code = ?, error_message = ?
      WHERE id = ?
    `);
    stmt.run(status, charCount, errorCode, errorMessage, id);
  }

  listDocuments(): DocumentSummary[] {
    const stmt = this.db.prepare(`
      SELECT d.*, COUNT(c.id) AS chunk_count
      FROM documents d
      LEFT JOIN chunks c ON c.document_id = d.id
      GROUP BY d.id
      ORDER BY d.created_at DESC, d.id ASC
    `);
    const rows = stmt.all() as StoredDocumentRow[];
    return rows.map(mapDocumentSummary);
  }

  getDocumentRowById(id: string): StoredDocumentRow | null {
    const stmt = this.db.prepare(`
      SELECT d.*, COUNT(c.id) AS chunk_count
      FROM documents d
      LEFT JOIN chunks c ON c.document_id = d.id
      WHERE d.id = ?
      GROUP BY d.id
    `);
    const row = stmt.get(id) as StoredDocumentRow | undefined;
    return row ?? null;
  }

  getDocumentById(id: string): DocumentSummary | null {
    const row = this.getDocumentRowById(id);
    return row ? mapDocumentSummary(row) : null;
  }

  getDocumentsByIds(ids: string[]): DocumentSummary[] {
    if (ids.length === 0) return [];
    const placeholders = ids.map(() => '?').join(', ');
    const stmt = this.db.prepare(`
      SELECT d.*, COUNT(c.id) AS chunk_count
      FROM documents d
      LEFT JOIN chunks c ON c.document_id = d.id
      WHERE d.id IN (${placeholders})
      GROUP BY d.id
    `);
    const rows = stmt.all(...ids) as StoredDocumentRow[];
    return rows.map(mapDocumentSummary);
  }

  deleteDocument(id: string): StoredDocumentRow | null {
    const existing = this.getDocumentRowById(id);
    if (!existing) return null;
    const stmt = this.db.prepare('DELETE FROM documents WHERE id = ?');
    stmt.run(id);
    return existing;
  }

  insertChunks(chunks: ChunkRecord[]): void {
    if (chunks.length === 0) return;
    const stmt = this.db.prepare(`
      INSERT INTO chunks (id, document_id, idx, page, row_ref, text, char_start, char_end)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertMany = this.db.transaction((items: ChunkRecord[]) => {
      for (const chunk of items) {
        stmt.run(
          chunk.id,
          chunk.documentId,
          chunk.idx,
          chunk.page,
          chunk.rowRef,
          chunk.text,
          chunk.charStart,
          chunk.charEnd,
        );
      }
    });
    insertMany(chunks);
  }

  getChunksByDocumentId(documentId: string): ChunkRecord[] {
    const stmt = this.db.prepare(`
      SELECT id, document_id, idx, page, row_ref, text, char_start, char_end
      FROM chunks
      WHERE document_id = ?
      ORDER BY idx ASC
    `);
    const rows = stmt.all(documentId) as ChunkRow[];
    return rows.map(mapChunk);
  }

  getChunkById(chunkId: string): ChunkRecord | null {
    const stmt = this.db.prepare(`
      SELECT id, document_id, idx, page, row_ref, text, char_start, char_end
      FROM chunks
      WHERE id = ?
    `);
    const row = stmt.get(chunkId) as ChunkRow | undefined;
    return row ? mapChunk(row) : null;
  }

  insertAnalysis(input: {
    id: string;
    instruction: string;
    provider: string;
    createdAt: string;
  }): void {
    const stmt = this.db.prepare(`
      INSERT INTO analyses (id, instruction, provider, status, result_json, raw_response, error_code, created_at)
      VALUES (?, ?, ?, 'pending', NULL, NULL, NULL, ?)
    `);
    stmt.run(input.id, input.instruction, input.provider, input.createdAt);
  }

  completeAnalysis(result: AnalysisResult): void {
    const updateAnalysis = this.db.prepare(`
      UPDATE analyses
      SET status = 'completed', result_json = ?, raw_response = NULL, error_code = NULL
      WHERE id = ?
    `);
    const deleteOldFindings = this.db.prepare('DELETE FROM findings WHERE analysis_id = ?');
    const insertFinding = this.db.prepare(`
      INSERT INTO findings (id, analysis_id, category, origin, severity, confidence, title, description, payload_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const commitTx = this.db.transaction((res: AnalysisResult) => {
      updateAnalysis.run(JSON.stringify(res), res.id);
      deleteOldFindings.run(res.id);
      for (const finding of res.findings) {
        insertFinding.run(
          finding.id,
          res.id,
          finding.category,
          finding.origin,
          finding.severity ?? null,
          finding.confidence,
          finding.title,
          finding.description,
          JSON.stringify(finding),
        );
      }
    });
    commitTx(result);
  }

  failAnalysis(id: string, errorCode: ErrorCode, rawResponse: string | null = null): void {
    const stmt = this.db.prepare(`
      UPDATE analyses
      SET status = 'failed', error_code = ?, raw_response = ?
      WHERE id = ?
    `);
    stmt.run(errorCode, rawResponse, id);
  }

  getAnalysisById(id: string): {
    status: 'pending' | 'completed' | 'failed';
    errorCode: ErrorCode | null;
    result: AnalysisResult | null;
  } | null {
    const stmt = this.db.prepare(`
      SELECT id, instruction, provider, status, result_json, raw_response, error_code, created_at
      FROM analyses
      WHERE id = ?
    `);
    const row = stmt.get(id) as AnalysisRow | undefined;
    if (!row) return null;
    if (row.status === 'completed' && row.result_json) {
      const parsed = AnalysisResultSchema.safeParse(JSON.parse(row.result_json) as unknown);
      if (parsed.success) {
        return {
          status: 'completed',
          errorCode: null,
          result: parsed.data,
        };
      }
    }
    return {
      status: row.status,
      errorCode: toErrorCode(row.error_code),
      result: null,
    };
  }

  getFindingsByAnalysisId(analysisId: string): Finding[] {
    const stmt = this.db.prepare(`
      SELECT payload_json
      FROM findings
      WHERE analysis_id = ?
    `);
    const rows = stmt.all(analysisId) as Array<{ payload_json: string }>;
    return rows.map((r) => JSON.parse(r.payload_json) as Finding);
  }
}
