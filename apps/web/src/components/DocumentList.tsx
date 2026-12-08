import type { DocumentSummary } from '@workbench/shared';
import { AlertTriangle, CheckCircle2, FileText, Trash2, XCircle } from 'lucide-react';
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/primitives';

interface DocumentListProps {
  documents: DocumentSummary[];
  selectedDocIds: string[];
  isLoading: boolean;
  onToggleSelect: (id: string) => void;
  onSelectAllParsed: () => void;
  onDelete: (id: string) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Displays uploaded and seeded documents with status chips, error reasons, selection checkboxes, and delete actions.
 */
export function DocumentList({
  documents,
  selectedDocIds,
  isLoading,
  onToggleSelect,
  onSelectAllParsed,
  onDelete,
}: DocumentListProps) {
  const parsedDocs = documents.filter((d) => d.status === 'parsed');
  const onlyOneParsed = parsedDocs.length === 1;

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between gap-2">
        <div>
          <CardTitle>Document Corpus ({documents.length})</CardTitle>
          <CardDescription>
            {selectedDocIds.length} of {parsedDocs.length} parsed documents selected for comparison
          </CardDescription>
        </div>
        {parsedDocs.length > 0 ? (
          <Button type="button" variant="outline" size="sm" onClick={onSelectAllParsed}>
            Select All Parsed
          </Button>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-3">
        {onlyOneParsed ? (
          <div
            role="status"
            className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900"
          >
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              Only 1 valid parsed document is available. Upload at least one more valid document to run cross-document comparison.
            </span>
          </div>
        ) : null}

        {isLoading ? (
          <div className="py-6 text-center text-xs text-muted-foreground">Loading documents…</div>
        ) : documents.length === 0 ? (
          <div className="rounded-md border border-dashed border-border py-8 text-center text-xs text-muted-foreground">
            No documents uploaded yet. Drag and drop PDF, TXT, or CSV files above, or run{' '}
            <code className="font-mono">npm run db:seed</code> to load the Meridian Trade Finance sample packet.
          </div>
        ) : (
          <ul className="divide-y divide-border rounded-md border border-border">
            {documents.map((doc) => {
              const isParsed = doc.status === 'parsed';
              const isSelected = selectedDocIds.includes(doc.id);
              const checkboxId = `select-doc-${doc.id}`;

              return (
                <li
                  key={doc.id}
                  className="flex items-start justify-between gap-3 p-3 hover:bg-muted/20"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <input
                      id={checkboxId}
                      type="checkbox"
                      checked={isSelected}
                      disabled={!isParsed}
                      onChange={() => onToggleSelect(doc.id)}
                      className="mt-1 h-4 w-4 rounded border-input accent-primary cursor-pointer disabled:cursor-not-allowed"
                    />
                    <div className="min-w-0 space-y-1">
                      <label
                        htmlFor={checkboxId}
                        className="flex items-center gap-1.5 text-sm font-medium text-foreground cursor-pointer"
                      >
                        <FileText className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                        <span className="truncate">{doc.originalName}</span>
                      </label>

                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                        {isParsed ? (
                          <Badge variant="success">
                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                            Parsed
                          </Badge>
                        ) : (
                          <Badge variant="danger">
                            <XCircle className="h-3 w-3" aria-hidden="true" />
                            {doc.errorCode ?? 'FAILED'}
                          </Badge>
                        )}
                        <span>{formatBytes(doc.sizeBytes)}</span>
                        {isParsed ? (
                          <span>
                            &middot; {doc.charCount.toLocaleString()} chars &middot;{' '}
                            {doc.chunkCount ?? 0} chunk(s)
                          </span>
                        ) : null}
                      </div>

                      {!isParsed && doc.errorMessage ? (
                        <p className="text-xs text-destructive">{doc.errorMessage}</p>
                      ) : null}
                    </div>
                  </div>

                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => onDelete(doc.id)}
                    aria-label={`Remove ${doc.originalName}`}
                    className="shrink-0 text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
