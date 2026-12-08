import {
  type AnalysisResult,
  AnalysisResultSchema,
  ApiErrorSchema,
  type ChunkRecord,
  ChunkSchema,
  type DocumentSummary,
  DocumentSummarySchema,
  type HealthResponse,
  HealthResponseSchema,
  type UploadBatchResponse,
  UploadBatchResponseSchema,
} from '@workbench/shared';
import { z } from 'zod';

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '/api/v1';

export class ApiClientError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly requestId?: string,
    public readonly status?: number,
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

async function parseErrorResponse(res: Response): Promise<ApiClientError> {
  try {
    const json = (await res.json()) as unknown;
    const parsed = ApiErrorSchema.safeParse(json);
    if (parsed.success) {
      return new ApiClientError(
        parsed.data.error.code,
        parsed.data.error.message,
        parsed.data.error.requestId,
        res.status,
      );
    }
  } catch {
    // ignore JSON parse failures on non-JSON error bodies
  }
  return new ApiClientError('INTERNAL_ERROR', `Request failed with HTTP ${res.status}`, undefined, res.status);
}

export async function fetchHealth(): Promise<HealthResponse> {
  const res = await fetch(`${API_BASE}/health`);
  if (!res.ok) throw await parseErrorResponse(res);
  return HealthResponseSchema.parse((await res.json()) as unknown);
}

export async function listDocuments(): Promise<DocumentSummary[]> {
  const res = await fetch(`${API_BASE}/documents`);
  if (!res.ok) throw await parseErrorResponse(res);
  const payload = z.object({ documents: z.array(DocumentSummarySchema) }).parse((await res.json()) as unknown);
  return payload.documents;
}

/**
 * Uploads files with real XHR upload progress tracking.
 */
export function uploadDocumentsWithProgress(
  files: File[],
  onProgress: (percent: number) => void,
): Promise<UploadBatchResponse> {
  return new Promise((resolve, reject) => {
    const formData = new FormData();
    for (const file of files) {
      formData.append('files', file);
    }

    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_BASE}/documents`);

    xhr.upload.addEventListener('progress', (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    });

    xhr.addEventListener('load', () => {
      let json: unknown;
      try {
        json = JSON.parse(xhr.responseText) as unknown;
      } catch {
        reject(new ApiClientError('INTERNAL_ERROR', `Invalid server response (HTTP ${xhr.status})`));
        return;
      }

      if (xhr.status >= 200 && xhr.status < 300) {
        const parsed = UploadBatchResponseSchema.safeParse(json);
        if (parsed.success) {
          resolve(parsed.data);
        } else {
          reject(new ApiClientError('INTERNAL_ERROR', 'Unexpected upload response format'));
        }
        return;
      }

      const apiErr = ApiErrorSchema.safeParse(json);
      if (apiErr.success) {
        reject(
          new ApiClientError(
            apiErr.data.error.code,
            apiErr.data.error.message,
            apiErr.data.error.requestId,
            xhr.status,
          ),
        );
      } else {
        reject(new ApiClientError('INTERNAL_ERROR', `Upload failed (HTTP ${xhr.status})`, undefined, xhr.status));
      }
    });

    xhr.addEventListener('error', () => {
      reject(new ApiClientError('INTERNAL_ERROR', 'Network error during file upload'));
    });

    xhr.send(formData);
  });
}

export async function deleteDocument(id: string): Promise<void> {
  const res = await fetch(`${API_BASE}/documents/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  if (!res.ok) throw await parseErrorResponse(res);
}

export async function fetchDocumentChunk(documentId: string, chunkId: string): Promise<ChunkRecord> {
  const res = await fetch(
    `${API_BASE}/documents/${encodeURIComponent(documentId)}/chunks/${encodeURIComponent(chunkId)}`,
  );
  if (!res.ok) throw await parseErrorResponse(res);
  const payload = z.object({ chunk: ChunkSchema }).parse((await res.json()) as unknown);
  return payload.chunk;
}

export async function createAnalysis(
  instruction: string,
  documentIds: string[],
): Promise<AnalysisResult> {
  const res = await fetch(`${API_BASE}/analyses`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ instruction, documentIds }),
  });
  if (!res.ok) throw await parseErrorResponse(res);
  return AnalysisResultSchema.parse((await res.json()) as unknown);
}

export async function getAnalysis(id: string): Promise<AnalysisResult> {
  const res = await fetch(`${API_BASE}/analyses/${encodeURIComponent(id)}`);
  if (!res.ok) throw await parseErrorResponse(res);
  return AnalysisResultSchema.parse((await res.json()) as unknown);
}
