import type { Evidence } from '@workbench/shared';
import { CheckCircle2, AlertTriangle, FileText } from 'lucide-react';
import { cn } from '../lib/utils';

interface SourceBadgeProps {
  evidence: Evidence;
  onSelect: (evidence: Evidence) => void;
}

/**
 * Interactive citation chip displaying filename, page/row, chunkId, and provenance verification status.
 */
export function SourceBadge({ evidence, onSelect }: SourceBadgeProps) {
  const locationLabel = evidence.page
    ? `p.${evidence.page}`
    : evidence.row
      ? `row ${evidence.row}`
      : null;

  return (
    <button
      type="button"
      onClick={() => onSelect(evidence)}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-medium transition-colors cursor-pointer text-left',
        evidence.verified
          ? 'border-emerald-300 bg-emerald-50/80 text-emerald-900 hover:bg-emerald-100'
          : 'border-amber-300 bg-amber-50/80 text-amber-900 hover:bg-amber-100',
      )}
      aria-label={`Inspect ${evidence.verified ? 'verified' : 'unverified'} source in ${evidence.filename}, chunk ${evidence.chunkId}`}
    >
      <FileText className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span className="truncate max-w-44">{evidence.filename}</span>
      {locationLabel ? <span className="text-muted-foreground">({locationLabel})</span> : null}
      <code className="rounded bg-black/5 px-1 py-0.5 text-[10px] font-mono">
        {evidence.chunkId.length > 18 ? `…${evidence.chunkId.slice(-14)}` : evidence.chunkId}
      </code>
      {evidence.verified ? (
        <span className="inline-flex items-center gap-0.5 text-emerald-700 font-semibold">
          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
          Verified
        </span>
      ) : (
        <span className="inline-flex items-center gap-0.5 text-amber-800 font-semibold">
          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
          Unverified
        </span>
      )}
    </button>
  );
}
