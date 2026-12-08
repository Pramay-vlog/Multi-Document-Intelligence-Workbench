import { AlertCircle, Landmark, ShieldCheck, X } from 'lucide-react';
import { DocumentList } from './components/DocumentList';
import { EvidencePanel } from './components/EvidencePanel';
import { PromptBox } from './components/PromptBox';
import { ResultsTabs } from './components/ResultsTabs';
import { UploadZone } from './components/UploadZone';
import { Badge, Button, Card, CardContent } from './components/ui/primitives';
import { useWorkbench } from './hooks/useWorkbench';

/**
 * Root Multi-Document Intelligence Workbench application.
 */
export function App() {
  const wb = useWorkbench();

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <header className="border-b border-border bg-card">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Landmark className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight">
                Multi-Document Intelligence Workbench
              </h1>
              <p className="text-xs text-muted-foreground">
                Source-traceable commercial loan document verification &amp; cross-comparison
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Badge variant="info">
              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
              Provenance Checked
            </Badge>
            <Badge variant="outline">LLM Provider: {wb.providerName}</Badge>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 sm:px-6 py-6 space-y-6">
        {wb.errorMessage ? (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
              <span>{wb.errorMessage}</span>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-red-800 hover:bg-red-100"
              onClick={() => wb.setErrorMessage(null)}
              aria-label="Dismiss error banner"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        ) : null}

        <div className="grid gap-6 lg:grid-cols-12 items-start">
          <section className="lg:col-span-5 space-y-6" aria-label="Document ingestion">
            <UploadZone
              uploadingFiles={wb.uploadingFiles}
              rejectedUploads={wb.rejectedUploads}
              onUploadFiles={(files) => {
                void wb.handleUploadFiles(files);
              }}
              onDismissRejected={wb.dismissRejectedUpload}
            />
            <DocumentList
              documents={wb.documents}
              selectedDocIds={wb.selectedDocIds}
              isLoading={wb.isLoadingDocs}
              onToggleSelect={wb.toggleDocumentSelection}
              onSelectAllParsed={wb.selectAllParsed}
              onDelete={(id) => {
                void wb.handleDeleteDocument(id);
              }}
            />
          </section>

          <section className="lg:col-span-7 space-y-6" aria-label="Analysis and findings">
            <PromptBox
              instruction={wb.instruction}
              selectedCount={wb.selectedDocIds.length}
              isAnalyzing={wb.isAnalyzing}
              onChangeInstruction={wb.setInstruction}
              onRunAnalysis={() => {
                void wb.handleRunAnalysis();
              }}
            />

            {wb.isAnalyzing ? (
              <Card>
                <CardContent className="py-12 text-center space-y-2" aria-live="polite">
                  <div className="text-sm font-medium text-foreground">
                    Running two-stage isolated analysis and provenance verification…
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Stage 1 extracts facts per document independently; Stage 2 compares structured facts and verifies every quote.
                  </p>
                </CardContent>
              </Card>
            ) : wb.analysisResult ? (
              <ResultsTabs
                result={wb.analysisResult}
                onSelectEvidence={wb.setActiveEvidence}
                onCopied={wb.showToast}
              />
            ) : (
              <Card>
                <CardContent className="py-12 text-center space-y-2">
                  <p className="text-sm font-medium text-foreground">
                    Ready to analyze your document packet
                  </p>
                  <p className="text-xs text-muted-foreground max-w-md mx-auto">
                    Select 2 or more parsed documents on the left, choose or write an instruction above, and run the two-stage comparison to inspect verified findings.
                  </p>
                </CardContent>
              </Card>
            )}
          </section>
        </div>
      </main>

      <EvidencePanel
        evidence={wb.activeEvidence}
        onClose={() => wb.setActiveEvidence(null)}
      />

      {wb.toastMessage ? (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 rounded-md border border-border bg-foreground px-4 py-2.5 text-xs font-medium text-background shadow-lg"
        >
          {wb.toastMessage}
        </div>
      ) : null}
    </div>
  );
}
