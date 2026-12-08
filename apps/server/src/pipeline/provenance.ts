import type { AnalysisResult, ChunkRecord, Evidence, Finding } from '@workbench/shared';

function normalizeForMatch(text: string): string {
  return text.replace(/\s+/g, ' ').trim().toLowerCase();
}

/**
 * Verifies a single evidence item against the cited chunk text using whitespace-normalized,
 * case-insensitive substring matching.
 */
export function verifyEvidenceItem(
  evidence: Evidence,
  chunksById: Map<string, ChunkRecord>,
): Evidence {
  const chunk = chunksById.get(evidence.chunkId);
  if (!chunk || chunk.documentId !== evidence.documentId) {
    return { ...evidence, verified: false };
  }

  const normalizedQuote = normalizeForMatch(evidence.quote);
  if (normalizedQuote.length === 0) {
    return { ...evidence, verified: false };
  }

  const normalizedChunk = normalizeForMatch(chunk.text);
  const isMatch = normalizedChunk.includes(normalizedQuote);

  return {
    ...evidence,
    page: evidence.page ?? chunk.page ?? null,
    row: evidence.row ?? chunk.rowRef ?? null,
    verified: isMatch,
  };
}

/**
 * Verifies all evidence items for a finding and downgrades unverified extracted_fact findings
 * to ai_interpretation with a clear warning.
 */
export function verifyFindingProvenance(
  finding: Finding,
  chunksById: Map<string, ChunkRecord>,
): Finding {
  const verifiedEvidence = finding.evidence.map((ev) => verifyEvidenceItem(ev, chunksById));
  const hasVerifiedEvidence = verifiedEvidence.some((ev) => ev.verified);

  if (finding.origin === 'extracted_fact' && !hasVerifiedEvidence) {
    const existingWarnings = finding.warnings ?? [];
    const downgradeNote =
      'Downgraded from extracted_fact to ai_interpretation because no cited quote matched the source chunk.';
    return {
      ...finding,
      origin: 'ai_interpretation',
      evidence: verifiedEvidence,
      warnings: existingWarnings.includes(downgradeNote)
        ? existingWarnings
        : [...existingWarnings, downgradeNote],
    };
  }

  return {
    ...finding,
    evidence: verifiedEvidence,
  };
}

/**
 * Verifies provenance across every finding in an AnalysisResult.
 */
export function verifyAnalysisProvenance(
  result: AnalysisResult,
  chunksById: Map<string, ChunkRecord>,
): AnalysisResult {
  return {
    ...result,
    findings: result.findings.map((finding) => verifyFindingProvenance(finding, chunksById)),
  };
}
