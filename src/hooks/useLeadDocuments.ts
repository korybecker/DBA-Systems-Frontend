/**
 * frontend/src/hooks/useLeadDocuments.ts
 *
 * Hook for the per-lead document history section on the Lead Detail page.
 */

import { useCallback, useState } from 'preact/hooks';
import { apiGetDocumentPdfUrl, apiGetLeadDocuments, type DocumentRecord, type DocumentEvent } from '../api/client';
import { useApiData } from './useApiData';

export function useLeadDocuments(leadId: string) {
  const [expandedDocId, setExpandedDocId] = useState<string | null>(null);

  const fetcher = useCallback(() => apiGetLeadDocuments(leadId), [leadId]);

  const { data, error, isLoading, refetch } = useApiData(fetcher, [leadId]);

  // ── Gatekeeper contract viewing ──────────────────────────────────────────
  const [downloadingDocId, setDownloadingDocId] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  /**
   * Fetch the signed PDF through the API and open it in a new tab. The tab is
   * opened synchronously (user gesture) so popup blockers cannot cancel the
   * navigation; the blob URL is assigned once the authenticated fetch settles.
   */
  const viewContract = useCallback(async (docId: string) => {
    const win = window.open('', '_blank');
    setDownloadingDocId(docId);
    setDownloadError(null);
    try {
      const url = await apiGetDocumentPdfUrl(docId);
      if (!url) {
        win?.close();
        setDownloadError('Signed contract is not available yet.');
        return;
      }
      if (win) {
        win.location.href = url;
      } else {
        window.location.href = url;
      }
      // The PDF viewer keeps the blob alive once loaded; revoke our URL
      // reference after a generous window to avoid a per-view leak.
      setTimeout(() => URL.revokeObjectURL(url), 120_000);
    } catch (err) {
      win?.close();
      setDownloadError(err instanceof Error ? err.message : 'Failed to load the contract.');
    } finally {
      setDownloadingDocId(null);
    }
  }, []);

  const items: DocumentRecord[] = data?.items ?? [];
  const timelines: Record<string, DocumentEvent[]> = data?.timelines ?? {};

  return {
    items,
    timelines,
    error,
    isLoading,
    refetch,
    expandedDocId,
    setExpandedDocId,
    viewContract,
    downloadingDocId,
    downloadError,
  };
}
