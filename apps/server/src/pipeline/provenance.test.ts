import type { AnalysisResult, ChunkRecord } from '@workbench/shared';
import { describe, expect, it } from 'vitest';
import { verifyAnalysisProvenance, verifyFindingProvenance } from './provenance.js';

describe('provenance verification', () => {
  const chunk: ChunkRecord = {
    id: 'doc-1#p1#c0',
    documentId: 'doc-1',
    idx: 0,
    page: 1,
    rowRef: null,
    text: 'Applicant Legal Name: Meridian Trade Finance Pvt Ltd\nDeclared Annual Revenue (FY2024-25): INR 48.2 Cr\n',
    charStart: 0,
    charEnd: 100,
  };

  const chunksById = new Map<string, ChunkRecord>([[chunk.id, chunk]]);

  it('marks matching quotes (whitespace-normalised, case-insensitive) as verified=true', () => {
    const finding = verifyFindingProvenance(
      {
        id: 'f-1',
        category: 'key_value',
        origin: 'extracted_fact',
        title: 'Declared revenue',
        description: 'Revenue declared at INR 48.2 Cr',
        confidence: 0.95,
        evidence: [
          {
            documentId: 'doc-1',
            filename: 'loan_application_form.pdf',
            chunkId: 'doc-1#p1#c0',
            page: 1,
            quote: 'declared   annual revenue (fy2024-25):   inr 48.2 cr',
            verified: false,
          },
        ],
      },
      chunksById,
    );

    expect(finding.origin).toBe('extracted_fact');
    expect(finding.evidence[0]?.verified).toBe(true);
    expect(finding.warnings).toBeUndefined();
  });

  it('marks fabricated quotes as verified=false and downgrades extracted_fact to ai_interpretation', () => {
    const result: AnalysisResult = {
      id: 'anl-1',
      instruction: 'Check revenue',
      provider: 'mock',
      createdAt: new Date().toISOString(),
      documents: [
        {
          documentId: 'doc-1',
          filename: 'loan_application_form.pdf',
          status: 'parsed',
          warnings: [],
        },
      ],
      summary: 'Summary',
      comparisonTable: { fields: [], rows: [] },
      findings: [
        {
          id: 'f-fabricated',
          category: 'discrepancy',
          origin: 'extracted_fact',
          title: 'Fabricated claim',
          description: 'Claimed revenue INR 999 Cr',
          severity: 'high',
          confidence: 0.9,
          evidence: [
            {
              documentId: 'doc-1',
              filename: 'loan_application_form.pdf',
              chunkId: 'doc-1#p1#c0',
              page: 1,
              quote: 'Declared Annual Revenue: INR 999 Cr',
              verified: true,
            },
          ],
        },
      ],
    };

    const verified = verifyAnalysisProvenance(result, chunksById);
    const updated = verified.findings[0];
    expect(updated?.evidence[0]?.verified).toBe(false);
    expect(updated?.origin).toBe('ai_interpretation');
    expect(updated?.warnings?.[0]).toMatch(/Downgraded from extracted_fact/i);
  });
});
