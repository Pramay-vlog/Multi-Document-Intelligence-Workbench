import type { Evidence, Finding } from '@workbench/shared';
import { AlertCircle, Cpu, ShieldCheck } from 'lucide-react';
import { SourceBadge } from './SourceBadge';
import { Badge, Card, CardContent } from './ui/primitives';

interface FindingCardProps {
  finding: Finding;
  onSelectEvidence: (evidence: Evidence) => void;
}

function severityVariant(severity?: 'low' | 'medium' | 'high') {
  if (severity === 'high') return 'danger' as const;
  if (severity === 'medium') return 'warning' as const;
  return 'secondary' as const;
}

/**
 * Displays a single finding with origin distinction (Extracted fact vs AI interpretation),
 * severity, confidence, cross-document values, and clickable SourceBadges.
 */
export function FindingCard({ finding, onSelectEvidence }: FindingCardProps) {
  const isFact = finding.origin === 'extracted_fact';

  return (
    <Card className="border-border/90">
      <CardContent className="p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-foreground">{finding.title}</h3>
            <div className="flex flex-wrap items-center gap-1.5">
              {isFact ? (
                <Badge variant="success">
                  <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                  Extracted fact
                </Badge>
              ) : (
                <Badge variant="purple">
                  <Cpu className="h-3 w-3" aria-hidden="true" />
                  AI interpretation
                </Badge>
              )}

              {finding.severity ? (
                <Badge variant={severityVariant(finding.severity)}>
                  Severity: {finding.severity.toUpperCase()}
                </Badge>
              ) : null}

              <Badge variant="outline">
                Confidence: {Math.round(finding.confidence * 100)}%
              </Badge>
            </div>
          </div>
        </div>

        <p className="text-sm text-foreground/90 leading-relaxed">{finding.description}</p>

        {finding.warnings && finding.warnings.length > 0 ? (
          <div
            role="note"
            className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900"
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <div>{finding.warnings.join(' ')}</div>
          </div>
        ) : null}

        {finding.values && finding.values.length > 0 ? (
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 pt-1">
            {finding.values.map((item, idx) => (
              <div
                key={`${item.documentId}-${idx}`}
                className="rounded-md border border-border bg-muted/40 px-3 py-2 text-xs"
              >
                <div className="font-medium text-muted-foreground truncate">{item.filename}</div>
                <div className="mt-0.5 font-medium text-foreground break-words">{item.value}</div>
              </div>
            ))}
          </div>
        ) : null}

        {finding.evidence.length > 0 ? (
          <div className="space-y-1.5 pt-1">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Source Evidence (click badge to inspect chunk)
            </div>
            <div className="flex flex-wrap gap-2">
              {finding.evidence.map((ev, idx) => (
                <SourceBadge
                  key={`${ev.chunkId}-${idx}`}
                  evidence={ev}
                  onSelect={onSelectEvidence}
                />
              ))}
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
