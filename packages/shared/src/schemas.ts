import { z } from 'zod';

/**
 * Typed application error codes used across API responses, validation, and UI.
 */
export const ErrorCodeSchema = z.enum([
  'UNSUPPORTED_TYPE',
  'FILE_TOO_LARGE',
  'CORRUPT_OR_UNREADABLE',
  'EMPTY_DOCUMENT',
  'PASSWORD_PROTECTED',
  'OCR_NOT_ENABLED',
  'TOO_FEW_DOCUMENTS',
  'LLM_INVALID_OUTPUT',
  'LLM_UNAVAILABLE',
  'VALIDATION_ERROR',
  'NOT_FOUND',
  'RATE_LIMITED',
  'INTERNAL_ERROR',
]);

export type ErrorCode = z.infer<typeof ErrorCodeSchema>;

export const ApiErrorSchema = z.object({
  error: z.object({
    code: ErrorCodeSchema,
    message: z.string(),
    requestId: z.string(),
  }),
});

export type ApiErrorResponse = z.infer<typeof ApiErrorSchema>;

export const DocumentStatusSchema = z.enum(['uploaded', 'parsed', 'failed']);
export type DocumentStatus = z.infer<typeof DocumentStatusSchema>;

export const DocumentSummarySchema = z.object({
  id: z.string(),
  originalName: z.string(),
  mime: z.string(),
  sizeBytes: z.number().int().nonnegative(),
  sha256: z.string(),
  status: DocumentStatusSchema,
  errorCode: ErrorCodeSchema.nullable(),
  errorMessage: z.string().nullable(),
  charCount: z.number().int().nonnegative(),
  chunkCount: z.number().int().nonnegative().optional(),
  createdAt: z.string(),
});

export type DocumentSummary = z.infer<typeof DocumentSummarySchema>;

export const UploadFileResultSchema = z.object({
  id: z.string().optional(),
  originalName: z.string(),
  status: z.enum(['accepted', 'rejected']),
  documentStatus: DocumentStatusSchema.optional(),
  errorCode: ErrorCodeSchema.optional(),
  errorMessage: z.string().optional(),
  document: DocumentSummarySchema.optional(),
});

export type UploadFileResult = z.infer<typeof UploadFileResultSchema>;

export const UploadBatchResponseSchema = z.object({
  results: z.array(UploadFileResultSchema),
  acceptedCount: z.number().int().nonnegative(),
  rejectedCount: z.number().int().nonnegative(),
});

export type UploadBatchResponse = z.infer<typeof UploadBatchResponseSchema>;

export const ChunkSchema = z.object({
  id: z.string(),
  documentId: z.string(),
  idx: z.number().int().nonnegative(),
  page: z.number().int().positive().nullable(),
  rowRef: z.number().int().positive().nullable(),
  text: z.string(),
  charStart: z.number().int().nonnegative(),
  charEnd: z.number().int().nonnegative(),
});

export type ChunkRecord = z.infer<typeof ChunkSchema>;

export const FindingCategorySchema = z.enum([
  'key_value',
  'discrepancy',
  'missing_information',
  'summary',
]);

export type FindingCategory = z.infer<typeof FindingCategorySchema>;

export const FindingOriginSchema = z.enum(['extracted_fact', 'ai_interpretation']);
export type FindingOrigin = z.infer<typeof FindingOriginSchema>;

export const FindingSeveritySchema = z.enum(['low', 'medium', 'high']);
export type FindingSeverity = z.infer<typeof FindingSeveritySchema>;

export const ComparisonValueSchema = z.object({
  documentId: z.string(),
  filename: z.string(),
  value: z.string(),
});

export type ComparisonValue = z.infer<typeof ComparisonValueSchema>;

export const EvidenceSchema = z.object({
  documentId: z.string(),
  filename: z.string(),
  chunkId: z.string(),
  page: z.number().int().positive().nullable().optional(),
  row: z.number().int().positive().nullable().optional(),
  quote: z.string(),
  verified: z.boolean(),
});

export type Evidence = z.infer<typeof EvidenceSchema>;

export const FindingSchema = z.object({
  id: z.string(),
  category: FindingCategorySchema,
  origin: FindingOriginSchema,
  title: z.string(),
  description: z.string(),
  severity: FindingSeveritySchema.optional(),
  confidence: z.number().min(0).max(1),
  field: z.string().optional(),
  values: z.array(ComparisonValueSchema).optional(),
  evidence: z.array(EvidenceSchema),
  warnings: z.array(z.string()).optional(),
});

export type Finding = z.infer<typeof FindingSchema>;

export const ComparisonRowSchema = z.object({
  field: z.string(),
  values: z.record(z.string(), z.string()),
  status: z.enum(['match', 'discrepancy', 'missing']).optional(),
});

export type ComparisonRow = z.infer<typeof ComparisonRowSchema>;

export const ComparisonTableSchema = z.object({
  fields: z.array(z.string()),
  rows: z.array(ComparisonRowSchema),
});

export type ComparisonTable = z.infer<typeof ComparisonTableSchema>;

export const AnalysisDocumentInfoSchema = z.object({
  documentId: z.string(),
  filename: z.string(),
  status: DocumentStatusSchema,
  warnings: z.array(z.string()),
});

export type AnalysisDocumentInfo = z.infer<typeof AnalysisDocumentInfoSchema>;

export const AnalysisResultSchema = z.object({
  id: z.string(),
  instruction: z.string(),
  provider: z.string(),
  createdAt: z.string(),
  documents: z.array(AnalysisDocumentInfoSchema),
  summary: z.string(),
  comparisonTable: ComparisonTableSchema,
  findings: z.array(FindingSchema),
});

export type AnalysisResult = z.infer<typeof AnalysisResultSchema>;

export const CreateAnalysisRequestSchema = z.object({
  instruction: z
    .string()
    .trim()
    .min(1, 'Instruction must be at least 1 character')
    .max(2000, 'Instruction must be at most 2000 characters'),
  documentIds: z
    .array(z.string().min(1))
    .min(2, 'At least 2 parsed documents are required for comparison'),
});

export type CreateAnalysisRequest = z.infer<typeof CreateAnalysisRequestSchema>;

/**
 * Stage 1 per-document structured fact extraction schema (validated from LLM output).
 */
export const Stage1FactSchema = z.object({
  field: z.string().min(1),
  value: z.string(),
  quote: z.string().min(1),
  chunkId: z.string().min(1),
  page: z.number().int().positive().nullable().optional(),
  row: z.number().int().positive().nullable().optional(),
  confidence: z.number().min(0).max(1),
});

export type Stage1Fact = z.infer<typeof Stage1FactSchema>;

export const Stage1OutputSchema = z.object({
  documentId: z.string().min(1),
  facts: z.array(Stage1FactSchema),
});

export type Stage1Output = z.infer<typeof Stage1OutputSchema>;

/**
 * Stage 2 collective comparison schema (validated from LLM output).
 */
export const Stage2OutputSchema = z.object({
  summary: z.string().min(1),
  comparisonTable: ComparisonTableSchema,
  findings: z.array(FindingSchema),
});

export type Stage2Output = z.infer<typeof Stage2OutputSchema>;

export const HealthResponseSchema = z.object({
  status: z.literal('ok'),
  provider: z.string(),
  timestamp: z.string(),
});

export type HealthResponse = z.infer<typeof HealthResponseSchema>;
