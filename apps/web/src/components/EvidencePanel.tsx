import type { ChunkRecord, Evidence } from '@workbench/shared';
import { AlertTriangle, CheckCircle2, FileText, X } from 'lucide-react';
import { Fragment, useEffect, useRef, useState } from 'react';
import { ApiClientError, fetchDocumentChunk } from '../api/client';
import { Badge, Button } from './ui/primitives';

interface EvidencePanelProps {
  evidence: Evidence | null;
  onClose: () => void;
}

function buildQuoteHighlightRegex(quote: string): RegExp | null {
  const tokens = quote.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return null;
  const escaped = tokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return new RegExp(`(${escaped.join('\\s+')})`, 'i');
}

function renderHighlightedChunk(text: string, quote: string) {
  const regex = buildQuoteHighlightRegex(quote);
  if (!regex) {
    return <span>{text}</span>;
  }
  const match = regex.exec(text);
  if (!match || match.index === undefined) {
    return <span>{text}</span>;
  }
  const start = match.index;
  const end = start + match[0].length;
  return (
    <Fragment>
      <span>{text.slice(0, start)}</span>
      <mark className="rounded bg-amber-200/90 px-0.5 text-foreground font-medium">
        {text.slice(start, end)}
      </mark>
      <span>{text.slice(end)}</span>
    </Fragment>
  );
}

/**
 * Native modal <dialog> drawer displaying the full source chunk with the cited quote highlighted.
 */
export function EvidencePanel({ evidence, onClose }: EvidencePanelProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [chunk, setChunk] = useState<ChunkRecord | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (evidence) {
      if (!dialog.open) {
        dialog.showModal();
      }
      setLoading(true);
      setError(null);
      setChunk(null);
      fetchDocumentChunk(evidence.documentId, evidence.chunkId)
        .then((fetched) => setChunk(fetched))
        .catch((err) => {
          setError(err instanceof ApiClientError ? err.message : 'Unable to load source chunk');
        })
        .finally(() => setLoading(false));
    } else if (dialog.open) {
      dialog.close();
    }
  }, [evidence]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      onClose();
    };
    dialog.addEventListener('close', handleClose);

    // Fallback light-dismiss for browsers lacking closedBy support
    let cleanupFallback: (() => void) | undefined;
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const isOutside = (e: PointerEvent) => {
        const rect = dialog.getBoundingClientRect();
        return (
          e.clientX < rect.left ||
          e.clientX > rect.right ||
          e.clientY < rect.top ||
          e.clientY > rect.bottom
        );
      };
      const onDown = (e: PointerEvent) => {
        pressedOutside = isOutside(e);
      };
      const onUp = (e: PointerEvent) => {
        if (pressedOutside && isOutside(e)) {
          dialog.close();
        }
      };
      dialog.addEventListener('pointerdown', onDown);
      dialog.addEventListener('pointerup', onUp);
      cleanupFallback = () => {
        dialog.removeEventListener('pointerdown', onDown);
        dialog.removeEventListener('pointerup', onUp);
      };
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      cleanupFallback?.();
    };
  }, [onClose]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="evidence-drawer-title"
      className="evidence-drawer"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="flex items-center justify-between border-b border-border px-5 py-4">
        <div className="min-w-0">
          <h1 id="evidence-drawer-title" className="text-base font-semibold truncate">
            Source Evidence Context
          </h1>
          {evidence ? (
            <p className="text-xs text-muted-foreground truncate">
              {evidence.filename} &middot; {evidence.chunkId}
            </p>
          ) : null}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => dialogRef.current?.close()}
          aria-label="Close evidence panel"
          autoFocus
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>

      {evidence ? (
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {evidence.verified ? (
              <Badge variant="success">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Verified Quote Match
              </Badge>
            ) : (
              <Badge variant="warning">
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                Unverified Quote
              </Badge>
            )}
            {evidence.page ? <Badge variant="outline">Page {evidence.page}</Badge> : null}
            {evidence.row ? <Badge variant="outline">Starting Row {evidence.row}</Badge> : null}
          </div>

          <div className="rounded-md border border-border bg-muted/40 p-3 space-y-1">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Cited Quote
            </div>
            <blockquote className="text-sm font-medium text-foreground">
              “{evidence.quote}”
            </blockquote>
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              Chunk Text ({chunk ? `${chunk.charStart}–${chunk.charEnd} chars` : 'loading'})
            </div>

            {loading ? (
              <div className="rounded-md border border-border p-4 text-xs text-muted-foreground">
                Loading source chunk…
              </div>
            ) : error ? (
              <div
                role="alert"
                className="rounded-md border border-red-300 bg-red-50 p-3 text-xs text-red-800"
              >
                {error}
              </div>
            ) : chunk ? (
              <pre className="whitespace-pre-wrap break-words rounded-md border border-border bg-muted/20 p-4 text-xs font-mono leading-relaxed text-foreground">
                {renderHighlightedChunk(chunk.text, evidence.quote)}
              </pre>
            ) : null}
          </div>
        </div>
      ) : null}
    </dialog>
  );
}
