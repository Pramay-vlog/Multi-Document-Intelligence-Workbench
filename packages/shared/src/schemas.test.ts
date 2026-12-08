import { describe, expect, it } from 'vitest';
import {
  AnalysisResultSchema,
  CreateAnalysisRequestSchema,
  FindingSchema,
} from './schemas.js';

describe('shared schemas', () => {
  it('validates CreateAnalysisRequestSchema with >= 2 documentIds', () => {
    const valid = CreateAnalysisRequestSchema.safeParse({
      instruction: 'Compare all documents',
      documentIds: ['doc-1', 'doc-2'],
    });
    expect(valid.success).toBe(true);

    const tooFew = CreateAnalysisRequestSchema.safeParse({
      instruction: 'Compare all documents',
      documentIds: ['doc-1'],
    });
    expect(tooFew.success).toBe(false);
  });

  it('validates FindingSchema and AnalysisResultSchema', () => {
    const finding = FindingSchema.parse({
      id: 'f-1',
      category: 'discrepancy',
      origin: 'extracted_fact',
      title: 'Revenue mismatch',
      description: 'Application declares 48.2 Cr vs audited 41.7 Cr',
      severity: 'high',
      confidence: 0.95,
      field: 'annual_revenue',
      evidence: [
        {
          documentId: 'D1',
          filename: 'loan_application_form.pdf',
          chunkId: 'D1#p1#c0',
          page: 1,
          quote: 'Declared Annual Revenue: INR 48.2 Cr',
          verified: true,
        },
      ],
    });

    const analysis = AnalysisResultSchema.parse({
      id: 'a-1',
      instruction: 'Compare revenue',
      provider: 'mock',
      createdAt: new Date().toISOString(),
      documents: [
        {
          documentId: 'D1',
          filename: 'loan_application_form.pdf',
          status: 'parsed',
          warnings: [],
        },
      ],
      summary: 'Found 1 high severity discrepancy.',
      comparisonTable: {
        fields: ['annual_revenue'],
        rows: [
          {
            field: 'annual_revenue',
            values: { D1: 'INR 48.2 Cr' },
            status: 'discrepancy',
          },
        ],
      },
      findings: [finding],
    });

    expect(analysis.findings).toHaveLength(1);
  });
});
