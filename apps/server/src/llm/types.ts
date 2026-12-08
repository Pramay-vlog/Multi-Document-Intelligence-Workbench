import type { Stage1Fact } from '@workbench/shared';

export interface Stage1ChunkInput {
  chunkId: string;
  page: number | null;
  row: number | null;
  text: string;
}

export interface Stage1Input {
  documentId: string;
  filename: string;
  instruction: string;
  chunks: Stage1ChunkInput[];
  repairContext?: {
    previousOutput: string;
    validationErrors: string;
  };
}

export interface Stage1FactsByDocument {
  documentId: string;
  filename: string;
  facts: Stage1Fact[];
}

export interface Stage2Input {
  instruction: string;
  documents: Stage1FactsByDocument[];
  repairContext?: {
    previousOutput: string;
    validationErrors: string;
  };
}

/**
 * Provider interface separating Stage 1 single-document extraction from Stage 2 collective comparison.
 */
export interface LlmProvider {
  readonly name: string;
  extractFacts(input: Stage1Input): Promise<unknown>;
  compare(input: Stage2Input): Promise<unknown>;
}
