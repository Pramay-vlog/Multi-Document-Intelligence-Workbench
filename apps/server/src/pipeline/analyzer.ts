import {
  type AnalysisDocumentInfo,
  type AnalysisResult,
  type ChunkRecord,
  type DocumentSummary,
  type Stage1Fact,
  Stage1OutputSchema,
  type Stage2Output,
  Stage2OutputSchema,
} from '@workbench/shared';
import pLimit from 'p-limit';
import type { ZodError } from 'zod';
import type { LlmProvider, Stage1ChunkInput, Stage1FactsByDocument } from '../llm/types.js';
import { AppError } from '../lib/errors.js';
import { verifyAnalysisProvenance } from './provenance.js';

export interface DocumentWithChunks {
  document: DocumentSummary;
  chunks: ChunkRecord[];
}

export interface AnalyzerOptions {
  maxDocChars: number;
  perCallCharBudget?: number;
  concurrency?: number;
}

/**
 * Error thrown when LLM output fails schema validation even after a repair attempt.
 * Carries rawResponse for server-side debugging only (never returned to API clients).
 */
export class LlmOutputValidationError extends AppError {
  constructor(
    message: string,
    public readonly rawResponse: string,
  ) {
    super('LLM_INVALID_OUTPUT', message, 502);
    this.name = 'LlmOutputValidationError';
  }
}

const DEFAULT_PER_CALL_CHAR_BUDGET = 24_000;
const DEFAULT_CONCURRENCY = 3;

function formatZodIssues(err: ZodError): string {
  return err.issues.map((issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`).join('; ');
}

function capDocumentChunks(
  chunks: ChunkRecord[],
  maxDocChars: number,
): { capped: ChunkRecord[]; truncated: boolean } {
  const capped: ChunkRecord[] = [];
  let total = 0;
  let truncated = false;

  for (const chunk of chunks) {
    if (total >= maxDocChars) {
      truncated = true;
      break;
    }
    const remaining = maxDocChars - total;
    if (chunk.text.length <= remaining) {
      capped.push(chunk);
      total += chunk.text.length;
    } else {
      capped.push({
        ...chunk,
        text: chunk.text.slice(0, remaining),
        charEnd: chunk.charStart + remaining,
      });
      total += remaining;
      truncated = true;
      break;
    }
  }

  return { capped, truncated };
}

function batchChunksByBudget(chunks: ChunkRecord[], perCallBudget: number): Stage1ChunkInput[][] {
  const batches: Stage1ChunkInput[][] = [];
  let current: Stage1ChunkInput[] = [];
  let currentChars = 0;

  for (const chunk of chunks) {
    const item: Stage1ChunkInput = {
      chunkId: chunk.id,
      page: chunk.page,
      row: chunk.rowRef,
      text: chunk.text,
    };
    if (current.length > 0 && currentChars + chunk.text.length > perCallBudget) {
      batches.push(current);
      current = [];
      currentChars = 0;
    }
    current.push(item);
    currentChars += chunk.text.length;
  }

  if (current.length > 0) {
    batches.push(current);
  }
  return batches;
}

async function runStage1WithRepair(
  provider: LlmProvider,
  documentId: string,
  filename: string,
  instruction: string,
  batch: Stage1ChunkInput[],
): Promise<Stage1Fact[]> {
  const firstRaw = await provider.extractFacts({
    documentId,
    filename,
    instruction,
    chunks: batch,
  });

  const firstParsed = Stage1OutputSchema.safeParse(firstRaw);
  if (firstParsed.success) {
    return firstParsed.data.facts;
  }

  const issuesSummary = formatZodIssues(firstParsed.error);
  const serializedPrev = JSON.stringify(firstRaw);
  const repairedRaw = await provider.extractFacts({
    documentId,
    filename,
    instruction,
    chunks: batch,
    repairContext: {
      previousOutput: serializedPrev,
      validationErrors: issuesSummary,
    },
  });

  const repairedParsed = Stage1OutputSchema.safeParse(repairedRaw);
  if (repairedParsed.success) {
    return repairedParsed.data.facts;
  }

  throw new LlmOutputValidationError(
    'LLM failed to return valid structured Stage 1 facts after repair retry',
    JSON.stringify(repairedRaw),
  );
}

async function runStage2WithRepair(
  provider: LlmProvider,
  instruction: string,
  documents: Stage1FactsByDocument[],
): Promise<Stage2Output> {
  const firstRaw = await provider.compare({ instruction, documents });
  const firstParsed = Stage2OutputSchema.safeParse(firstRaw);
  if (firstParsed.success) {
    return firstParsed.data;
  }

  const issuesSummary = formatZodIssues(firstParsed.error);
  const repairedRaw = await provider.compare({
    instruction,
    documents,
    repairContext: {
      previousOutput: JSON.stringify(firstRaw),
      validationErrors: issuesSummary,
    },
  });

  const repairedParsed = Stage2OutputSchema.safeParse(repairedRaw);
  if (repairedParsed.success) {
    return repairedParsed.data;
  }

  throw new LlmOutputValidationError(
    'LLM failed to return valid structured Stage 2 comparison output after repair retry',
    JSON.stringify(repairedRaw),
  );
}

/**
 * Executes the two-stage document analysis pipeline:
 * - Stage 1 (isolated per document, concurrent up to limit 3, map-reduced across chunk batches)
 * - Stage 2 (collective synthesis from Stage 1 facts only, never merged raw document text)
 * - Provenance verification against stored chunk text
 */
export async function runTwoStageAnalysis(
  analysisId: string,
  instruction: string,
  docsWithChunks: DocumentWithChunks[],
  provider: LlmProvider,
  options: AnalyzerOptions,
): Promise<AnalysisResult> {
  const perCallBudget = options.perCallCharBudget ?? DEFAULT_PER_CALL_CHAR_BUDGET;
  const limit = pLimit(options.concurrency ?? DEFAULT_CONCURRENCY);

  const chunksById = new Map<string, ChunkRecord>();
  const docInfos: AnalysisDocumentInfo[] = [];

  const stage1Results: Stage1FactsByDocument[] = await Promise.all(
    docsWithChunks.map(({ document, chunks }) =>
      limit(async () => {
        const warnings: string[] = [];
        const { capped, truncated } = capDocumentChunks(chunks, options.maxDocChars);
        if (truncated) {
          warnings.push(
            `Document exceeded MAX_DOC_CHARS (${options.maxDocChars}) and was truncated; analysis covers the first ${options.maxDocChars} characters.`,
          );
        }

        for (const chunk of capped) {
          chunksById.set(chunk.id, chunk);
        }

        const batches = batchChunksByBudget(capped, perCallBudget);
        if (batches.length > 1) {
          warnings.push(
            `Large document processed via map-reduce across ${batches.length} chunk batches.`,
          );
        }

        const mergedFacts: Stage1Fact[] = [];
        for (const batch of batches) {
          const batchFacts = await runStage1WithRepair(
            provider,
            document.id,
            document.originalName,
            instruction,
            batch,
          );
          mergedFacts.push(...batchFacts);
        }

        docInfos.push({
          documentId: document.id,
          filename: document.originalName,
          status: document.status,
          warnings,
        });

        return {
          documentId: document.id,
          filename: document.originalName,
          facts: mergedFacts,
        };
      }),
    ),
  );

  // Preserve input document ordering in docInfos
  const docInfoById = new Map(docInfos.map((d) => [d.documentId, d]));
  const orderedDocInfos = docsWithChunks
    .map((item) => docInfoById.get(item.document.id))
    .filter((item): item is AnalysisDocumentInfo => item !== undefined);

  const stage2 = await runStage2WithRepair(provider, instruction, stage1Results);

  const scopedFindings = stage2.findings.map((finding, idx) => ({
    ...finding,
    id: `${analysisId}#${idx + 1}`,
  }));

  const assembled: AnalysisResult = {
    id: analysisId,
    instruction,
    provider: provider.name,
    createdAt: new Date().toISOString(),
    documents: orderedDocInfos,
    summary: stage2.summary,
    comparisonTable: stage2.comparisonTable,
    findings: scopedFindings,
  };

  return verifyAnalysisProvenance(assembled, chunksById);
}
