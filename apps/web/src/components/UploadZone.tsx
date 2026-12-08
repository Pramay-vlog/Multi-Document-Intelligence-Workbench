import type { UploadFileResult } from '@workbench/shared';
import { AlertCircle, UploadCloud, X } from 'lucide-react';
import { type DragEvent, useId, useRef, useState } from 'react';
import type { ActiveUploadItem } from '../hooks/useWorkbench';
import { cn } from '../lib/utils';
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/primitives';

interface UploadZoneProps {
  uploadingFiles: ActiveUploadItem[];
  rejectedUploads: UploadFileResult[];
  onUploadFiles: (files: File[]) => void;
  onDismissRejected: (index: number) => void;
}

/**
 * Drag-and-drop multi-file uploader with per-file progress bars and rejected-file alerts.
 */
export function UploadZone({
  uploadingFiles,
  rejectedUploads,
  onUploadFiles,
  onDismissRejected,
}: UploadZoneProps) {
  const [isDragging, setIsDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useId();

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length > 0) {
      onUploadFiles(files);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Upload Documents</CardTitle>
        <CardDescription>
          Supported formats: searchable PDF, TXT, CSV (max 10 files, 10 MB each). Images/scanned files report OCR not enabled.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={cn(
            'flex flex-col items-center justify-center rounded-lg border-2 border-dashed px-6 py-7 text-center transition-colors',
            isDragging
              ? 'border-primary bg-primary/5'
              : 'border-border bg-muted/20 hover:bg-muted/40',
          )}
        >
          <UploadCloud className="h-8 w-8 text-primary mb-2" aria-hidden="true" />
          <p className="text-sm font-medium text-foreground">
            Drag and drop documents here
          </p>
          <p className="text-xs text-muted-foreground mt-1 mb-3">
            Validation checks both file extension and magic bytes independently per file
          </p>
          <input
            id={inputId}
            ref={inputRef}
            type="file"
            multiple
            accept=".pdf,.txt,.csv"
            className="sr-only"
            onChange={(e) => {
              const selected = Array.from(e.target.files ?? []);
              if (selected.length > 0) {
                onUploadFiles(selected);
              }
              e.target.value = '';
            }}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => inputRef.current?.click()}
          >
            Select Files
          </Button>
        </div>

        {uploadingFiles.length > 0 ? (
          <div className="space-y-2" aria-live="polite">
            <div className="text-xs font-medium text-muted-foreground">Uploading batch…</div>
            {uploadingFiles.map((item) => (
              <div key={item.filename} className="space-y-1 rounded-md border border-border p-2.5">
                <div className="flex justify-between text-xs">
                  <span className="font-medium truncate">{item.filename}</span>
                  <span className="text-muted-foreground">{item.progress}%</span>
                </div>
                <progress
                  value={item.progress}
                  max={100}
                  className="h-1.5 w-full overflow-hidden rounded"
                />
              </div>
            ))}
          </div>
        ) : null}

        {rejectedUploads.length > 0 ? (
          <div className="space-y-2" role="alert">
            <div className="text-xs font-semibold text-destructive">
              Rejected Files ({rejectedUploads.length})
            </div>
            <ul className="space-y-2">
              {rejectedUploads.map((item, idx) => (
                <li
                  key={`${item.originalName}-${idx}`}
                  className="flex items-start justify-between gap-2 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-900"
                >
                  <div className="flex items-start gap-2 min-w-0">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-700" aria-hidden="true" />
                    <div className="min-w-0">
                      <div className="font-medium truncate">{item.originalName}</div>
                      <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                        {item.errorCode ? <Badge variant="danger">{item.errorCode}</Badge> : null}
                        <span>{item.errorMessage}</span>
                      </div>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6 shrink-0 text-red-800 hover:bg-red-100"
                    onClick={() => onDismissRejected(idx)}
                    aria-label={`Dismiss rejected file ${item.originalName}`}
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
