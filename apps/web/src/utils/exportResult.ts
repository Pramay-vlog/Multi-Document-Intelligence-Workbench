import type { AnalysisResult, Finding } from '@workbench/shared';

export type ResultTabKey =
  | 'summary'
  | 'comparison'
  | 'discrepancy'
  | 'missing_information'
  | 'key_value';

function formatFindingsMarkdown(findings: Finding[]): string {
  if (findings.length === 0) return '_No findings in this category._\n';
  return findings
    .map((f) => {
      const originLabel = f.origin === 'extracted_fact' ? 'Extracted fact' : 'AI interpretation';
      const severityLabel = f.severity ? ` | Severity: ${f.severity.toUpperCase()}` : '';
      const header = `### ${f.title}\n- **Origin:** ${originLabel}${severityLabel} | **Confidence:** ${Math.round(f.confidence * 100)}%\n\n${f.description}`;
      const evidenceLines =
        f.evidence.length > 0
          ? `\n\n**Evidence:**\n${f.evidence
              .map((ev) => {
                const loc = ev.page ? `p.${ev.page}` : ev.row ? `row ${ev.row}` : '';
                const badge = ev.verified ? 'Verified' : 'Unverified';
                return `- [${badge}] \`${ev.filename}\` (${ev.chunkId}${loc ? `, ${loc}` : ''}): "${ev.quote}"`;
              })
              .join('\n')}`
          : '';
      return `${header}${evidenceLines}`;
    })
    .join('\n\n---\n\n');
}

export function formatComparisonMarkdown(result: AnalysisResult): string {
  const docs = result.documents;
  const header = `| Field | ${docs.map((d) => d.filename).join(' | ')} | Status |`;
  const divider = `| --- | ${docs.map(() => '---').join(' | ')} | --- |`;
  const rows = result.comparisonTable.rows.map((row) => {
    const vals = docs.map((d) => (row.values[d.documentId] ?? 'Not present').replace(/\|/g, '\\|'));
    return `| ${row.field} | ${vals.join(' | ')} | ${row.status ?? 'unknown'} |`;
  });
  return [header, divider, ...rows].join('\n');
}

export function formatTabMarkdown(result: AnalysisResult, tab: ResultTabKey): string {
  if (tab === 'summary') {
    const summaryFindings = result.findings.filter((f) => f.category === 'summary');
    return `## Summary\n\n${result.summary}\n\n${formatFindingsMarkdown(summaryFindings)}`;
  }
  if (tab === 'comparison') {
    return `## Comparison Table\n\n${formatComparisonMarkdown(result)}`;
  }
  const filtered = result.findings.filter((f) => f.category === tab);
  const titleMap: Record<'discrepancy' | 'missing_information' | 'key_value', string> = {
    discrepancy: 'Discrepancies',
    missing_information: 'Missing Information',
    key_value: 'Key-Values & Obligations',
  };
  return `## ${titleMap[tab]}\n\n${formatFindingsMarkdown(filtered)}`;
}

export function formatTabJson(result: AnalysisResult, tab: ResultTabKey): string {
  if (tab === 'summary') {
    return JSON.stringify(
      {
        summary: result.summary,
        documents: result.documents,
        summaryFindings: result.findings.filter((f) => f.category === 'summary'),
      },
      null,
      2,
    );
  }
  if (tab === 'comparison') {
    return JSON.stringify(result.comparisonTable, null, 2);
  }
  return JSON.stringify(
    result.findings.filter((f) => f.category === tab),
    null,
    2,
  );
}

export function formatFullResultMarkdown(result: AnalysisResult): string {
  const sections = [
    `# Multi-Document Analysis Report`,
    `**Instruction:** ${result.instruction}`,
    `**Provider:** ${result.provider} | **Created:** ${result.createdAt}`,
    `**Documents:** ${result.documents.map((d) => d.filename).join(', ')}`,
    formatTabMarkdown(result, 'summary'),
    formatTabMarkdown(result, 'comparison'),
    formatTabMarkdown(result, 'discrepancy'),
    formatTabMarkdown(result, 'missing_information'),
    formatTabMarkdown(result, 'key_value'),
  ];
  return sections.join('\n\n');
}
