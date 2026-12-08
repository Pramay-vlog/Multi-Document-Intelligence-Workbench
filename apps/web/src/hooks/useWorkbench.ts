import type { AnalysisResult, DocumentSummary, Evidence, UploadFileResult } from '@workbench/shared';
import { useCallback, useEffect, useState } from 'react';
import {
  ApiClientError,
  createAnalysis,
  deleteDocument,
  fetchHealth,
  listDocuments,
  uploadDocumentsWithProgress,
} from '../api/client';

export interface ActiveUploadItem {
  filename: string;
  progress: number;
}

/**
 * Coordinates document inventory, multi-file uploads, selection state, analysis runs, and evidence inspection.
 */
export function useWorkbench() {
  const [documents, setDocuments] = useState<DocumentSummary[]>([]);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [rejectedUploads, setRejectedUploads] = useState<UploadFileResult[]>([]);
  const [uploadingFiles, setUploadingFiles] = useState<ActiveUploadItem[]>([]);
  const [isLoadingDocs, setIsLoadingDocs] = useState(true);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [providerName, setProviderName] = useState<string>('mock');
  const [instruction, setInstruction] = useState<string>(
    'Identify inconsistencies between the application form and supporting documents',
  );
  const [analysisResult, setAnalysisResult] = useState<AnalysisResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [activeEvidence, setActiveEvidence] = useState<Evidence | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => setToastMessage(null), 2600);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  const refreshDocuments = useCallback(async () => {
    setIsLoadingDocs(true);
    try {
      const [docs, health] = await Promise.all([listDocuments(), fetchHealth()]);
      setDocuments(docs);
      setProviderName(health.provider);
      setSelectedDocIds((prev) => {
        const parsedIds = new Set(docs.filter((d) => d.status === 'parsed').map((d) => d.id));
        const kept = prev.filter((id) => parsedIds.has(id));
        if (kept.length > 0) return kept;
        return Array.from(parsedIds);
      });
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Failed to load documents';
      setErrorMessage(msg);
    } finally {
      setIsLoadingDocs(false);
    }
  }, []);

  useEffect(() => {
    void refreshDocuments();
  }, [refreshDocuments]);

  const handleUploadFiles = useCallback(
    async (files: File[]) => {
      if (files.length === 0) return;
      setErrorMessage(null);
      setUploadingFiles(files.map((f) => ({ filename: f.name, progress: 0 })));

      try {
        const batch = await uploadDocumentsWithProgress(files, (percent) => {
          setUploadingFiles(files.map((f) => ({ filename: f.name, progress: percent })));
        });

        const newRejected = batch.results.filter(
          (r) => r.status === 'rejected' && !r.document,
        );
        if (newRejected.length > 0) {
          setRejectedUploads((prev) => [...newRejected, ...prev]);
        }

        const updatedDocs = await listDocuments();
        setDocuments(updatedDocs);

        const newlyAcceptedIds = batch.results
          .filter((r) => r.status === 'accepted' && r.id)
          .map((r) => r.id as string);

        if (newlyAcceptedIds.length > 0) {
          setSelectedDocIds((prev) => Array.from(new Set([...prev, ...newlyAcceptedIds])));
        }

        if (batch.rejectedCount > 0 && batch.acceptedCount > 0) {
          showToast(
            `Uploaded ${batch.acceptedCount} document(s); ${batch.rejectedCount} rejected.`,
          );
        } else if (batch.rejectedCount > 0) {
          showToast(`${batch.rejectedCount} file(s) rejected during validation.`);
        } else {
          showToast(`Uploaded ${batch.acceptedCount} document(s) successfully.`);
        }
      } catch (err) {
        const msg =
          err instanceof ApiClientError ? `${err.code}: ${err.message}` : 'Upload failed';
        setErrorMessage(msg);
      } finally {
        setUploadingFiles([]);
      }
    },
    [showToast],
  );

  const dismissRejectedUpload = useCallback((index: number) => {
    setRejectedUploads((prev) => prev.filter((_, idx) => idx !== index));
  }, []);

  const handleDeleteDocument = useCallback(
    async (id: string) => {
      setErrorMessage(null);
      try {
        await deleteDocument(id);
        setDocuments((prev) => prev.filter((d) => d.id !== id));
        setSelectedDocIds((prev) => prev.filter((docId) => docId !== id));
        showToast('Document removed');
      } catch (err) {
        const msg = err instanceof ApiClientError ? err.message : 'Failed to delete document';
        setErrorMessage(msg);
      }
    },
    [showToast],
  );

  const toggleDocumentSelection = useCallback((id: string) => {
    setSelectedDocIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }, []);

  const selectAllParsed = useCallback(() => {
    setSelectedDocIds(documents.filter((d) => d.status === 'parsed').map((d) => d.id));
  }, [documents]);

  const handleRunAnalysis = useCallback(async () => {
    setErrorMessage(null);
    if (selectedDocIds.length < 2) {
      setErrorMessage('Select at least 2 valid parsed documents to compare.');
      return;
    }
    if (!instruction.trim()) {
      setErrorMessage('Enter an analysis instruction before running.');
      return;
    }
    setIsAnalyzing(true);
    try {
      const result = await createAnalysis(instruction.trim(), selectedDocIds);
      setAnalysisResult(result);
      showToast('Analysis complete');
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? `${err.code}: ${err.message}` : 'Analysis failed';
      setErrorMessage(msg);
    } finally {
      setIsAnalyzing(false);
    }
  }, [instruction, selectedDocIds, showToast]);

  return {
    documents,
    selectedDocIds,
    rejectedUploads,
    uploadingFiles,
    isLoadingDocs,
    isAnalyzing,
    providerName,
    instruction,
    setInstruction,
    analysisResult,
    errorMessage,
    setErrorMessage,
    toastMessage,
    showToast,
    activeEvidence,
    setActiveEvidence,
    handleUploadFiles,
    dismissRejectedUpload,
    handleDeleteDocument,
    toggleDocumentSelection,
    selectAllParsed,
    handleRunAnalysis,
    refreshDocuments,
  };
}
