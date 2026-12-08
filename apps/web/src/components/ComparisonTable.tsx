import type { AnalysisDocumentInfo, ComparisonTable as ComparisonTableType } from '@workbench/shared';
import { Badge } from './ui/primitives';

interface ComparisonTableProps {
  table: ComparisonTableType;
  documents: AnalysisDocumentInfo[];
}

function statusBadge(status?: 'match' | 'discrepancy' | 'missing') {
  if (status === 'discrepancy') return <Badge variant="danger">Discrepancy</Badge>;
  if (status === 'missing') return <Badge variant="warning">Missing</Badge>;
  return <Badge variant="success">Match</Badge>;
}

/**
 * Semantic, horizontally/vertically scrollable comparison table with sticky headers
 * and @container responsive card layout on narrow screens.
 */
export function ComparisonTable({ table, documents }: ComparisonTableProps) {
  if (table.rows.length === 0) {
    return (
      <div className="rounded-md border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
        No structured comparison rows were produced for this instruction.
      </div>
    );
  }

  return (
    <div
      tabIndex={0}
      role="region"
      aria-labelledby="comparison-table-caption"
      className="table-wrapper rounded-md border border-border bg-card"
    >
      <table className="text-left text-xs sm:text-sm">
        <caption id="comparison-table-caption" className="sr-only">
          Cross-document field comparison matrix
        </caption>
        <thead className="bg-muted text-muted-foreground">
          <tr>
            <th scope="col" className="border-b border-border px-3 py-2.5 font-semibold bg-muted">
              Field
            </th>
            {documents.map((doc) => (
              <th
                key={doc.documentId}
                scope="col"
                className="border-b border-border px-3 py-2.5 font-semibold bg-muted min-w-40"
              >
                {doc.filename}
              </th>
            ))}
            <th scope="col" className="border-b border-border px-3 py-2.5 font-semibold bg-muted">
              Status
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {table.rows.map((row) => (
            <tr key={row.field} className="hover:bg-muted/30">
              <th
                scope="row"
                className="bg-card px-3 py-2.5 font-medium text-foreground whitespace-nowrap border-e border-border"
              >
                {row.field}
              </th>
              {documents.map((doc) => {
                const val = row.values[doc.documentId] ?? 'Not present';
                const isMissing = /not present|blank|not provided/i.test(val);
                return (
                  <td
                    key={doc.documentId}
                    data-label={doc.filename}
                    className={`px-3 py-2.5 align-top ${
                      isMissing ? 'text-muted-foreground italic' : 'text-foreground'
                    }`}
                  >
                    {val}
                  </td>
                );
              })}
              <td data-label="Status" className="px-3 py-2.5 align-top whitespace-nowrap">
                {statusBadge(row.status)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
