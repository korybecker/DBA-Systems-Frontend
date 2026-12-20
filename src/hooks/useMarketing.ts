/**
 * frontend/src/hooks/useMarketing.ts
 *
 * All state, side effects, and API interaction for the ADMIN Marketing page
 * (/marketing): the paginated marketing-entry worklist (buyer broadcasts +
 * agent offers) with kind/status/search filters, the "markets to source"
 * coverage panel, the create/edit editor modal, the uploaded-PDF flow, soft
 * delete + the active/paused toggle, the buyer-flier/agent-offer send modal
 * (single + bulk), and the send-log refresh after a send.
 *
 * Two independent useApiData loads (entries / markets-to-source); the send
 * modal's recipient list is loaded on demand when it opens (it depends on the
 * selected entry).
 */

import { useCallback, useState } from 'preact/hooks';
import {
  apiCreateMarketingEntry,
  apiDeleteMarketingEntry,
  apiGetMarketingDocumentUrl,
  apiGetMarketingEntries,
  apiGetMarketingEntryDocuments,
  apiGetMarketingRecipients,
  apiGetMarketingSettings,
  apiGetMarketsToSource,
  apiSendMarketingEntry,
  apiSendMarketingTest,
  apiUpdateMarketingEntry,
  apiUploadMarketingDocument,
} from '../api/client';
import type {
  MarketingEntry,
  MarketingEntryDocument,
  MarketingEntryKind,
  MarketingEntryPayload,
  MarketingRecipient,
  MarketToSource,
} from '../lib/types';
import { useApiData } from './useApiData';
import { useDebounce } from './useDebounce';
import { useMarketingContracts, type UseMarketingContractsResult } from './useMarketingContracts';
import { offerSubject, offerSubjectForDocuments, streetFromAddress } from '../lib/marketingEmail';
import { usableAgentEmail } from '../lib/email';

const ENTRIES_PER_PAGE = 10;

const MARKETING_SKIP_REASON_LABEL: Record<string, string> = {
  do_not_contact: 'do not contact',
  unsubscribed: 'unsubscribed',
  suppressed: 'suppressed',
  campaign_restricted: 'campaign restricted',
  consent_revoked: 'consent revoked',
  no_email: 'no email',
  invalid_email: 'invalid email',
  bounced: 'bounced',
  not_found: 'not found',
};

/** Summarize skipped recipients by reason without exposing addresses. */
function summarizeMarketingSkips(skipped: { reason: string }[]): string {
  const counts = new Map<string, number>();
  for (const item of skipped) {
    const label = MARKETING_SKIP_REASON_LABEL[item.reason] ?? 'not eligible';
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  if (counts.size === 0) return 'not eligible';
  return Array.from(counts.entries())
    .map(([label, count]) => `${count} ${label}`)
    .join(', ');
}

// Vocabulary mirrors backend marketing/schemas.py + migration 047 CHECKs.
export const MARKETING_KINDS: MarketingEntryKind[] = ['buyer_broadcast', 'agent_offer'];
export const MARKETING_STATUSES = ['active', 'paused', 'closed'] as const;
export const MARKETING_OFFER_TYPES = ['Cash', 'Subject-To', 'Seller Finance'] as const;

export type MarketingKindFilter = MarketingEntryKind | 'all';
export type MarketingStatusFilter = (typeof MARKETING_STATUSES)[number] | 'all';

export interface UseMarketingResult {
  // Entry worklist
  entries: MarketingEntry[];
  total: number;
  page: number;
  pages: number;
  isLoading: boolean;
  error: string | null;
  goToPage: (page: number) => void;
  // Filters (server-side)
  search: string;
  setSearch: (value: string) => void;
  kindFilter: MarketingKindFilter;
  setKindFilter: (value: MarketingKindFilter) => void;
  statusFilter: MarketingStatusFilter;
  setStatusFilter: (value: MarketingStatusFilter) => void;
  hasActiveFilters: boolean;
  clearFilters: () => void;
  // Markets to source
  marketsToSource: MarketToSource[];
  marketsLoading: boolean;
  marketsError: string | null;
  // Editor modal (create + edit share one form)
  isEditorOpen: boolean;
  editingEntry: MarketingEntry | null;
  createKind: MarketingEntryKind;
  openCreateModal: (kind?: MarketingEntryKind) => void;
  openEditModal: (entry: MarketingEntry) => void;
  closeEditor: () => void;
  isSaving: boolean;
  saveError: string | null;
  saveEntry: (
    payload: MarketingEntryPayload,
    editingId: string | null,
    file?: File | null,
  ) => Promise<void>;
  // Soft delete + status toggle
  busyEntryId: string | null;
  deleteEntry: (entry: MarketingEntry) => Promise<void>;
  togglingEntryId: string | null;
  toggleStatus: (entry: MarketingEntry) => Promise<void>;
  // Document upload + preview
  uploadingEntryId: string | null;
  uploadError: string | null;
  uploadDocument: (entry: MarketingEntry, file: File) => Promise<void>;
  openDocument: (entry: MarketingEntry) => Promise<void>;
  // Send modal
  isSendOpen: boolean;
  sendEntry: MarketingEntry | null;
  openSendModal: (entry: MarketingEntry) => void;
  closeSendModal: () => void;
  recipients: MarketingRecipient[];
  recipientsLoading: boolean;
  recipientsError: string | null;
  isSending: boolean;
  sendError: string | null;
  sendNotice: string | null;
  /** Preview of the subject line the backend will use for this send. */
  sendSubject: string;
  /** Failure resolving the agent-offer subject preview (S-15). */
  subjectError: string | null;
  /** Current contract versions the operator can choose from for an agent send. */
  sendDocuments: MarketingEntryDocument[];
  sendDocumentsLoading: boolean;
  sendDocumentsError: string | null;
  confirmSend: (buyerIds: string[] | null, documentIds?: string[] | null) => Promise<void>;
  // Test-safety (test mode blocks real sends; Send test emails one address)
  testMode: boolean;
  testBuyerEmail: string | null;
  testAgentEmail: string | null;
  isTestOpen: boolean;
  testEntry: MarketingEntry | null;
  testRecipient: string;
  setTestRecipient: (value: string) => void;
  openTestModal: (entry: MarketingEntry) => void;
  closeTestModal: () => void;
  isSendingTest: boolean;
  testError: string | null;
  testNotice: string | null;
  /** Preview of the subject line the backend will use for this test send. */
  testSubject: string;
  confirmTestSend: () => Promise<void>;
  // Agent-offer contract generator (versioned drafts: generate/preview/revert)
  contracts: UseMarketingContractsResult;
}

export function useMarketing(): UseMarketingResult {
  const [page, setPage] = useState(1);

  // ── Filters (server-side) ──────────────────────────────────────────────
  const [search, setSearchValue] = useState('');
  const [kindFilter, setKindFilterValue] = useState<MarketingKindFilter>('all');
  const [statusFilter, setStatusFilterValue] = useState<MarketingStatusFilter>('all');
  const debouncedSearch = useDebounce(search, 300);

  // Any filter change resets to page 1 so the results stay coherent.
  const setSearch = useCallback((value: string) => {
    setSearchValue(value);
    setPage(1);
  }, []);
  const setKindFilter = useCallback((value: MarketingKindFilter) => {
    setKindFilterValue(value);
    setPage(1);
  }, []);
  const setStatusFilter = useCallback((value: MarketingStatusFilter) => {
    setStatusFilterValue(value);
    setPage(1);
  }, []);
  const clearFilters = useCallback(() => {
    setSearchValue('');
    setKindFilterValue('all');
    setStatusFilterValue('all');
    setPage(1);
  }, []);

  // ── Entry worklist ─────────────────────────────────────────────────────
  const {
    data: entriesData,
    error,
    isLoading,
    refetch: refetchEntries,
  } = useApiData(
    () =>
      apiGetMarketingEntries({
        page,
        per_page: ENTRIES_PER_PAGE,
        search: debouncedSearch.trim() || undefined,
        kind: kindFilter === 'all' ? undefined : kindFilter,
        status: statusFilter === 'all' ? undefined : statusFilter,
      }),
    [page, debouncedSearch, kindFilter, statusFilter],
  );

  // ── Markets to source (coverage panel) ─────────────────────────────────
  const {
    data: marketsData,
    error: marketsError,
    isLoading: marketsLoading,
    refetch: refetchMarkets,
  } = useApiData(() => apiGetMarketsToSource(), []);

  // ── Editor modal ───────────────────────────────────────────────────────
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<MarketingEntry | null>(null);
  const [createKind, setCreateKind] = useState<MarketingEntryKind>('buyer_broadcast');
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const openCreateModal = useCallback((kind: MarketingEntryKind = 'buyer_broadcast') => {
    setEditingEntry(null);
    setCreateKind(kind);
    setSaveError(null);
    setIsEditorOpen(true);
  }, []);

  const openEditModal = useCallback((entry: MarketingEntry) => {
    setEditingEntry(entry);
    setSaveError(null);
    setIsEditorOpen(true);
  }, []);

  const closeEditor = useCallback(() => {
    setIsEditorOpen(false);
    setEditingEntry(null);
    setSaveError(null);
  }, []);

  const saveEntry = useCallback(
    async (
      payload: MarketingEntryPayload,
      editingId: string | null,
      file?: File | null,
    ) => {
      setIsSaving(true);
      setSaveError(null);
      try {
        let targetId = editingId;
        if (editingId) {
          // kind is immutable on update — never send it.
          const { kind: _kind, ...rest } = payload;
          await apiUpdateMarketingEntry(editingId, rest);
        } else {
          const created = await apiCreateMarketingEntry(payload);
          targetId = created.id;
        }
        // The wizard's "attach" step — upload after the entry exists.
        if (file && targetId) {
          await apiUploadMarketingDocument(targetId, file);
        }
        setIsEditorOpen(false);
        setEditingEntry(null);
        await Promise.all([refetchEntries(), refetchMarkets()]);
      } catch (err) {
        setSaveError(err instanceof Error ? err.message : 'Failed to save marketing entry');
      } finally {
        setIsSaving(false);
      }
    },
    [refetchEntries, refetchMarkets],
  );

  // ── Soft delete + status toggle ────────────────────────────────────────
  const [busyEntryId, setBusyEntryId] = useState<string | null>(null);
  const [togglingEntryId, setTogglingEntryId] = useState<string | null>(null);

  const deleteEntry = useCallback(
    async (entry: MarketingEntry) => {
      const label = entry.title || entry.lead_address || 'this entry';
      if (!window.confirm(`Delete the marketing entry "${label}"?`)) return;
      setBusyEntryId(entry.id);
      try {
        await apiDeleteMarketingEntry(entry.id);
        await Promise.all([refetchEntries(), refetchMarkets()]);
      } finally {
        setBusyEntryId(null);
      }
    },
    [refetchEntries, refetchMarkets],
  );

  const toggleStatus = useCallback(
    async (entry: MarketingEntry) => {
      const next = entry.status === 'active' ? 'paused' : 'active';
      setTogglingEntryId(entry.id);
      try {
        await apiUpdateMarketingEntry(entry.id, { status: next });
        await Promise.all([refetchEntries(), refetchMarkets()]);
      } finally {
        setTogglingEntryId(null);
      }
    },
    [refetchEntries, refetchMarkets],
  );

  // ── Document upload + preview ──────────────────────────────────────────
  const [uploadingEntryId, setUploadingEntryId] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const uploadDocument = useCallback(
    async (entry: MarketingEntry, file: File) => {
      setUploadingEntryId(entry.id);
      setUploadError(null);
      try {
        await apiUploadMarketingDocument(entry.id, file);
        await refetchEntries();
      } catch (err) {
        setUploadError(err instanceof Error ? err.message : 'Failed to upload the PDF');
      } finally {
        setUploadingEntryId(null);
      }
    },
    [refetchEntries],
  );

  const openDocument = useCallback(async (entry: MarketingEntry) => {
    setUploadError(null);
    try {
      const url = await apiGetMarketingDocumentUrl(entry.id);
      if (!url) {
        setUploadError('No PDF is attached to this entry yet.');
        return;
      }
      const win = window.open(url, '_blank');
      // Revoke once the viewer has had a chance to load the blob.
      if (win) {
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      } else {
        URL.revokeObjectURL(url);
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to open the PDF');
    }
  }, []);

  // ── Send modal ─────────────────────────────────────────────────────────
  const [isSendOpen, setIsSendOpen] = useState(false);
  const [sendEntry, setSendEntry] = useState<MarketingEntry | null>(null);
  const [recipients, setRecipients] = useState<MarketingRecipient[]>([]);
  const [recipientsLoading, setRecipientsLoading] = useState(false);
  const [recipientsError, setRecipientsError] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [sendNotice, setSendNotice] = useState<string | null>(null);
  const [sendSubject, setSendSubject] = useState('Buyer/Developer Opportunity');
  const [sendDocuments, setSendDocuments] = useState<MarketingEntryDocument[]>([]);
  const [sendDocumentsLoading, setSendDocumentsLoading] = useState(false);
  const [sendDocumentsError, setSendDocumentsError] = useState<string | null>(null);
  // Surfaced failure while resolving an agent-offer subject preview (S-15); the
  // preview keeps its title-based fallback rather than swallowing the error.
  const [subjectError, setSubjectError] = useState<string | null>(null);

  // Subject preview mirrors the backend: agent offers list up to three
  // covered properties, then collapse to "Offers: n contracts" (a joint
  // contract counts once). Buyers keep the constant subject. Falls back to the
  // entry's own address until docs load.
  const resolveSubject = useCallback(
    (entry: MarketingEntry, apply: (subject: string) => void) => {
      if (entry.kind !== 'agent_offer') {
        apply('Buyer/Developer Opportunity');
        return;
      }
      apply(offerSubject([streetFromAddress(entry.title || entry.lead_address || '')]));
      apiGetMarketingEntryDocuments(entry.id)
        .then((res) => {
          setSubjectError(null);
          apply(offerSubjectForDocuments(res.items ?? []));
        })
        .catch((err) => {
          // Surface the failure instead of swallowing it (S-15); the subject
          // preview keeps its title-based fallback.
          setSubjectError(
            err instanceof Error ? err.message : 'Failed to load contract streets for the subject.',
          );
        });
    },
    [],
  );

  const openSendModal = useCallback(
    (entry: MarketingEntry) => {
      setSendEntry(entry);
      setIsSendOpen(true);
      setSendError(null);
      setSendNotice(null);
      setRecipients([]);
      setRecipientsError(null);
      setSubjectError(null);
      setSendDocuments([]);
      setSendDocumentsError(null);
      resolveSubject(entry, setSendSubject);
      // Agent offers can send a subset of the current contract versions; load
      // those for the modal. Buyer broadcasts keep the recipient picker only.
      if (entry.kind === 'agent_offer') {
        setSendDocumentsLoading(true);
        apiGetMarketingEntryDocuments(entry.id)
          .then((res) =>
            setSendDocuments((res.items ?? []).filter((doc) => doc.is_current)),
          )
          .catch((err) =>
            setSendDocumentsError(
              err instanceof Error ? err.message : 'Failed to load current contracts',
            ),
          )
          .finally(() => setSendDocumentsLoading(false));
      }
      // Only buyer broadcasts have a recipient preview; agent offers target one.
      if (entry.kind === 'buyer_broadcast') {
        setRecipientsLoading(true);
        apiGetMarketingRecipients(entry.id)
          .then((res) => setRecipients(res.items ?? []))
          .catch((err) =>
            setRecipientsError(err instanceof Error ? err.message : 'Failed to load recipients'),
          )
          .finally(() => setRecipientsLoading(false));
      }
    },
    [resolveSubject],
  );

  const closeSendModal = useCallback(() => {
    setIsSendOpen(false);
    setSendEntry(null);
    setRecipients([]);
    setRecipientsError(null);
    setSendError(null);
    setSendNotice(null);
    setSendDocuments([]);
    setSendDocumentsError(null);
  }, []);

  const confirmSend = useCallback(
    async (buyerIds: string[] | null, documentIds?: string[] | null) => {
      if (!sendEntry) return;
      const audience: 'buyer' | 'agent' =
        sendEntry.kind === 'agent_offer' ? 'agent' : 'buyer';
      const target = buyerIds ? `${buyerIds.length} selected buyer(s)` : 'all matching buyers';
      if (audience === 'buyer' && !window.confirm(`Send this flier to ${target}?`)) return;
      setIsSending(true);
      setSendError(null);
      setSendNotice(null);
      try {
        const result = await apiSendMarketingEntry(
          sendEntry.id,
          audience,
          buyerIds,
          documentIds ?? null,
        );
        setSendNotice(
          `Queued ${result.queued_count} email(s)` +
            (result.skipped_count
              ? ` — ${result.skipped_count} skipped (${summarizeMarketingSkips(result.skipped)}).`
              : '.'),
        );
        setIsSendOpen(false);
        setSendEntry(null);
      } catch (err) {
        setSendError(err instanceof Error ? err.message : 'Failed to send');
      } finally {
        setIsSending(false);
      }
    },
    [sendEntry],
  );

  // ── Test safety (test mode blocks real sends; Send test emails one address) ─
  const { data: settingsData } = useApiData(() => apiGetMarketingSettings(), []);
  const testMode = settingsData?.test_mode ?? false;
  const testBuyerEmail = settingsData?.test_buyer_email ?? null;
  const testAgentEmail = settingsData?.test_agent_email ?? null;

  const [isTestOpen, setIsTestOpen] = useState(false);
  const [testEntry, setTestEntry] = useState<MarketingEntry | null>(null);
  const [testRecipient, setTestRecipient] = useState('');
  const [isSendingTest, setIsSendingTest] = useState(false);
  const [testError, setTestError] = useState<string | null>(null);
  const [testNotice, setTestNotice] = useState<string | null>(null);
  const [testSubject, setTestSubject] = useState('Buyer/Developer Opportunity');

  const openTestModal = useCallback(
    (entry: MarketingEntry) => {
      setTestEntry(entry);
      setTestError(null);
      setTestNotice(null);
      setSubjectError(null);
      resolveSubject(entry, setTestSubject);
      // Default to the audience's configured test address, or the entry's agent.
      setTestRecipient(
        entry.kind === 'agent_offer'
          ? usableAgentEmail(entry.agent_email) || usableAgentEmail(testAgentEmail) || ''
          : testBuyerEmail || '',
      );
      setIsTestOpen(true);
    },
    [testAgentEmail, testBuyerEmail, resolveSubject],
  );

  const closeTestModal = useCallback(() => {
    setIsTestOpen(false);
    setTestEntry(null);
    setTestError(null);
    setTestNotice(null);
  }, []);

  const confirmTestSend = useCallback(async () => {
    if (!testEntry) return;
    const email = testRecipient.trim();
    if (!email) {
      setTestError('Enter the test recipient email.');
      return;
    }
    setIsSendingTest(true);
    setTestError(null);
    setTestNotice(null);
    try {
      await apiSendMarketingTest(testEntry.id, email);
      setTestNotice(`Test email queued to ${email}.`);
      setIsTestOpen(false);
      setTestEntry(null);
      await refetchEntries();
    } catch (err) {
      setTestError(err instanceof Error ? err.message : 'Failed to send the test email');
    } finally {
      setIsSendingTest(false);
    }
  }, [testEntry, testRecipient, refetchEntries]);

  const goToPage = useCallback((p: number) => setPage(p), []);

  // Generating/reverting contracts flips the entry's server-side `has_document`
  // flag, but the cached worklist row (and any open send/test-modal entry) still
  // holds the stale value. Refresh both so the Send / Send test gates unlock
  // without the user uploading a throwaway PDF or reloading the page.
  const handleContractsChanged = useCallback(
    (entryId: string) => {
      setSendEntry((prev) =>
        prev && prev.id === entryId ? { ...prev, has_document: true } : prev,
      );
      setTestEntry((prev) =>
        prev && prev.id === entryId ? { ...prev, has_document: true } : prev,
      );
      void refetchEntries();
    },
    [refetchEntries],
  );

  // Agent-offer contract generator (own hook; own modal/listing/version state).
  const contracts = useMarketingContracts({ onDocumentsChanged: handleContractsChanged });

  return {
    entries: entriesData?.items ?? [],
    total: entriesData?.total ?? 0,
    page,
    pages: entriesData?.pages ?? 0,
    isLoading,
    error,
    goToPage,
    search,
    setSearch,
    kindFilter,
    setKindFilter,
    statusFilter,
    setStatusFilter,
    hasActiveFilters:
      search.trim() !== '' || kindFilter !== 'all' || statusFilter !== 'all',
    clearFilters,
    marketsToSource: marketsData?.items ?? [],
    marketsLoading,
    marketsError,
    isEditorOpen,
    editingEntry,
    createKind,
    openCreateModal,
    openEditModal,
    closeEditor,
    isSaving,
    saveError,
    saveEntry,
    busyEntryId,
    deleteEntry,
    togglingEntryId,
    toggleStatus,
    uploadingEntryId,
    uploadError,
    uploadDocument,
    openDocument,
    isSendOpen,
    sendEntry,
    openSendModal,
    closeSendModal,
    recipients,
    recipientsLoading,
    recipientsError,
    isSending,
    sendError,
    sendNotice,
    sendSubject,
    subjectError,
    sendDocuments,
    sendDocumentsLoading,
    sendDocumentsError,
    confirmSend,
    testMode,
    testBuyerEmail,
    testAgentEmail,
    isTestOpen,
    testEntry,
    testRecipient,
    setTestRecipient,
    openTestModal,
    closeTestModal,
    isSendingTest,
    testError,
    testNotice,
    testSubject,
    confirmTestSend,
    contracts,
  };
}
