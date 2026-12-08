import type { AnalysisResult, Evidence } from '@workbench/shared';
import { AlertTriangle, Cpu, ShieldCheck } from 'lucide-react';
import { type KeyboardEvent, useRef, useState } from 'react';
import {
  formatFullResultMarkdown,
  formatTabJson,
  formatTabMarkdown,
  type ResultTabKey,
} from '../utils/exportResult';
import { ComparisonTable } from './ComparisonTable';
import { CopyButton } from './CopyButton';
import { FindingCard } from './FindingCard';
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/primitives';

interface ResultsTabsProps {
  result: AnalysisResult;
  onSelectEvidence: (evidence: Evidence) => void;
  onCopied: (message: string) => void;
}

const TABS: Array<{ key: ResultTabKey; label: string }> = [
  { key: 'summary', label: 'Summary' },
  { key: 'comparison', label: 'Comparison Table' },
  { key: 'discrepancy', label: 'Discrepancies' },
  { key: 'missing_information', label: 'Missing Information' },
  { key: 'key_value', label: 'Key-Values' },
];

/**
 * Accessible tabbed results workbench with per-tab and full-result Markdown/JSON export
 * and explicit Fact vs Interpretation legend.
 */
export function ResultsTabs({ result, onSelectEvidence, onCopied }: ResultsTabsProps) {
  const [activeTab, setActiveTab] = useState<ResultTabKey>('summary');
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const counts: Record<ResultTabKey, number> = {
    summary: result.findings.filter((f) => f.category === 'summary').length,
    comparison: result.comparisonTable.rows.length,
    discrepancy: result.findings.filter((f) => f.category === 'discrepancy').length,
    missing_information: result.findings.filter((f) => f.category === 'missing_information').length,
    key_value: result.findings.filter((f) => f.category === 'key_value').length,
  };

  const handleTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    let nextIndex = currentIndex;
    if (e.key === 'ArrowRight') nextIndex = (currentIndex + 1) % TABS.length;
    else if (e.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + TABS.length) % TABS.length;
    else if (e.key === 'Home') nextIndex = 0;
    else if (e.key === 'End') nextIndex = TABS.length - 1;
    else return;

    e.preventDefault();
    const target = TABS[nextIndex];
    if (target) {
      setActiveTab(target.key);
      tabRefs.current[target.key]?.focus();
    }
  };

  const renderCategoryList = (category: 'discrepancy' | 'missing_information' | 'key_value') => {
    const items = result.findings.filter((f) => f.category === category);
    if (items.length === 0) {
      return (
        <div className="rounded-md border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
          No findings in this category.
        </div>
      );
    }
    return (
      <div className="space-y-3">
        {items.map((finding) => (
          <FindingCard
            key={finding.id}
            finding={finding}
            onSelectEvidence={onSelectEvidence}
          />
        ))}
      </div>
    );
  };

  return (
    <Card>
      <CardHeader className="gap-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle>Analysis Results</CardTitle>
            <CardDescription>
              ID: <code className="font-mono">{result.id}</code> &middot; Provider:{' '}
              <span className="font-medium text-foreground">{result.provider}</span> &middot;{' '}
              {result.documents.length} documents
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <CopyButton
              label="Copy All as Markdown"
              getText={() => formatFullResultMarkdown(result)}
              onCopied={onCopied}
            />
            <CopyButton
              label="Copy All as JSON"
              getText={() => JSON.stringify(result, null, 2)}
              onCopied={onCopied}
            />
          </div>
        </div>

        {/* Explicit legend distinguishing Extracted Fact vs AI Interpretation & Verification */}
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-muted/40 px-3 py-2 text-xs">
          <span className="font-semibold text-muted-foreground mr-1">Provenance Legend:</span>
          <Badge variant="success">
            <ShieldCheck className="h-3 w-3" aria-hidden="true" />
            Extracted fact
          </Badge>
          <span className="text-muted-foreground">Verbatim quote verified in chunk</span>
          <span className="text-border">|</span>
          <Badge variant="purple">
            <Cpu className="h-3 w-3" aria-hidden="true" />
            AI interpretation
          </Badge>
          <span className="text-muted-foreground">Analytical synthesis or downgraded unverified claim</span>
        </div>

        {result.documents.some((d) => d.warnings.length > 0) ? (
          <div
            role="note"
            className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900"
          >
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <ul className="space-y-0.5">
              {result.documents
                .filter((d) => d.warnings.length > 0)
                .map((d) => (
                  <li key={d.documentId}>
                    <strong>{d.filename}:</strong> {d.warnings.join(' ')}
                  </li>
                ))}
            </ul>
          </div>
        ) : null}
      </CardHeader>

      <div className="border-b border-border px-5 flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Analysis result views"
          className="flex overflow-x-auto gap-1"
        >
          {TABS.map((tab, index) => {
            const selected = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                ref={(el) => {
                  tabRefs.current[tab.key] = el;
                }}
                type="button"
                role="tab"
                id={`tab-${tab.key}`}
                aria-selected={selected}
                tabIndex={selected ? 0 : -1}
                onClick={() => setActiveTab(tab.key)}
                onKeyDown={(e) => handleTabKeyDown(e, index)}
                className="workbench-tab relative flex items-center gap-1.5 whitespace-nowrap px-3 py-3 text-xs sm:text-sm text-muted-foreground hover:text-foreground cursor-pointer transition-colors"
              >
                <span>{tab.label}</span>
                <span className="rounded-full bg-muted px-1.5 py-0.5 text-[11px] font-medium text-foreground">
                  {counts[tab.key]}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5 py-2">
          <CopyButton
            label="Copy Tab Markdown"
            getText={() => formatTabMarkdown(result, activeTab)}
            onCopied={onCopied}
          />
          <CopyButton
            label="Copy Tab JSON"
            getText={() => formatTabJson(result, activeTab)}
            onCopied={onCopied}
          />
        </div>
      </div>

      <CardContent>
        {TABS.map((tab) => {
          const isSelected = activeTab === tab.key;
          return (
            <div
              key={tab.key}
              role="tabpanel"
              id={`panel-${tab.key}`}
              aria-labelledby={`tab-${tab.key}`}
              hidden={!isSelected}
            >
              {isSelected ? (
                <div className="space-y-4">
                  {tab.key === 'summary' ? (
                    <div className="space-y-4">
                      <div className="rounded-md border border-border bg-muted/30 p-4 space-y-1.5">
                        <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          Executive Summary
                        </div>
                        <p className="text-sm leading-relaxed text-foreground">{result.summary}</p>
                      </div>
                      {result.findings
                        .filter((f) => f.category === 'summary')
                        .map((finding) => (
                          <FindingCard
                            key={finding.id}
                            finding={finding}
                            onSelectEvidence={onSelectEvidence}
                          />
                        ))}
                    </div>
                  ) : null}

                  {tab.key === 'comparison' ? (
                    <ComparisonTable table={result.comparisonTable} documents={result.documents} />
                  ) : null}

                  {tab.key === 'discrepancy' ? renderCategoryList('discrepancy') : null}
                  {tab.key === 'missing_information'
                    ? renderCategoryList('missing_information')
                    : null}
                  {tab.key === 'key_value' ? renderCategoryList('key_value') : null}
                </div>
              ) : null}
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
