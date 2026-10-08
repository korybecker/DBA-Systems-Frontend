/**
 * frontend/src/hooks/useBilling.ts
 *
 * All state, side effects, and API interaction for the ADMIN Billing &
 * Infrastructure Expenses page (/admin/billing): summary stats, the static
 * expense CRUD (editor modal + soft-delete), the Twilio + Meta usage sections
 * with their manual sync actions, and the on-demand expense-report download.
 *
 * Independent useApiData loads (summary / expenses / twilio usage / meta
 * usage) so each mutation can refetch exactly what it invalidates: expense
 * writes refetch expenses + summary; a usage sync refetches its usage +
 * summary.
 */

import { useCallback, useState } from 'preact/hooks';
import {
  APIError,
  apiCreateExpense,
  apiDeleteExpense,
  apiDownloadExpenseReport,
  apiGetBillingExpenses,
  apiGetBillingSummary,
  apiGetMetaUsage,
  apiGetTwilioUsage,
  apiSyncMetaUsage,
  apiSyncTwilioUsage,
  apiUpdateExpense,
  TAX_CATEGORIES,
  type BillingSummary,
  type ExpenseCreatePayload,
  type ExpenseItem,
  type MetaUsageResponse,
  type TaxCategory,
  type TwilioUsageResponse,
} from '../api/client';
import { useApiData } from './useApiData';

/** Mirrors VALID_EXPENSE_CADENCES (backend billing/schemas.py) and the
 *  expense_items CHECK constraint (migration 009) — change all three together. */
export const EXPENSE_CADENCES = ['monthly', 'yearly', 'one_time'] as const;

/** Re-exported vocabulary mirror of VALID_TAX_CATEGORIES (backend
 *  billing/schemas.py) and the expense_items CHECK constraint (migration 039).
 *  Presenters import it from here so the hook remains the frontend source. */
export { TAX_CATEGORIES };
export type { TaxCategory };

const USAGE_DAYS = 30;

export interface UseBillingResult {
  summary: BillingSummary | null;
  expenses: ExpenseItem[];
  usage: TwilioUsageResponse | null;
  metaUsage: MetaUsageResponse | null;
  isLoading: boolean;
  error: string | null;
  // Report download (on-demand, not the scheduled email)
  isDownloading: boolean;
  downloadError: string | null;
  downloadReport: () => Promise<void>;
  // Editor modal (create + edit share one form)
  isEditorOpen: boolean;
  editingExpense: ExpenseItem | null;
  openCreateModal: () => void;
  openEditModal: (expense: ExpenseItem) => void;
  closeEditor: () => void;
  isSaving: boolean;
  saveError: string | null;
  saveExpense: (payload: ExpenseCreatePayload) => Promise<void>;
  // Soft-delete
  busyExpenseId: string | null;
  deleteExpense: (expense: ExpenseItem) => Promise<void>;
  // Twilio sync
  isSyncing: boolean;
  syncError: string | null;
  syncUsage: () => Promise<void>;
  // Meta ads sync
  isMetaSyncing: boolean;
  metaSyncError: string | null;
  syncMetaUsage: () => Promise<void>;
}

export function useBilling(): UseBillingResult {
  const {
    data: summary,
    error: summaryError,
    isLoading: summaryLoading,
    refetch: refetchSummary,
  } = useApiData<BillingSummary>(() => apiGetBillingSummary(), []);

  const {
    data: expensesData,
    error: expensesError,
    isLoading: expensesLoading,
    refetch: refetchExpenses,
  } = useApiData(() => apiGetBillingExpenses({ per_page: 100 }), []);

  const {
    data: usage,
    error: usageError,
    isLoading: usageLoading,
    refetch: refetchUsage,
  } = useApiData<TwilioUsageResponse>(() => apiGetTwilioUsage(USAGE_DAYS), []);

  const {
    data: metaUsage,
    error: metaUsageError,
    isLoading: metaUsageLoading,
    refetch: refetchMetaUsage,
  } = useApiData<MetaUsageResponse>(() => apiGetMetaUsage(USAGE_DAYS), []);

  // ── Report download ────────────────────────────────────────────────────────
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const downloadReport = useCallback(async () => {
    setIsDownloading(true);
    setDownloadError(null);
    try {
      await apiDownloadExpenseReport();
    } catch (err) {
      setDownloadError(err instanceof APIError ? err.message : 'Failed to download report.');
    } finally {
      setIsDownloading(false);
    }
  }, []);

  // ── Editor modal ─────────────────────────────────────────────────────────
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<ExpenseItem | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const openCreateModal = useCallback(() => {
    setEditingExpense(null);
    setSaveError(null);
    setIsEditorOpen(true);
  }, []);

  const openEditModal = useCallback((expense: ExpenseItem) => {
    setEditingExpense(expense);
    setSaveError(null);
    setIsEditorOpen(true);
  }, []);

  const closeEditor = useCallback(() => {
    setIsEditorOpen(false);
    setEditingExpense(null);
    setSaveError(null);
  }, []);

  const saveExpense = useCallback(
    async (payload: ExpenseCreatePayload) => {
      setIsSaving(true);
      setSaveError(null);
      try {
        if (editingExpense) {
          await apiUpdateExpense(editingExpense.id, payload);
        } else {
          await apiCreateExpense(payload);
        }
        setIsEditorOpen(false);
        setEditingExpense(null);
        await Promise.all([refetchExpenses(), refetchSummary()]);
      } catch (err) {
        setSaveError(err instanceof APIError ? err.message : 'Failed to save expense.');
      } finally {
        setIsSaving(false);
      }
    },
    [editingExpense, refetchExpenses, refetchSummary],
  );

  // ── Soft-delete ──────────────────────────────────────────────────────────
  const [busyExpenseId, setBusyExpenseId] = useState<string | null>(null);

  const deleteExpense = useCallback(
    async (expense: ExpenseItem) => {
      if (!confirm(`Delete expense "${expense.name}"? This can be reviewed by an admin later.`)) return;
      setBusyExpenseId(expense.id);
      try {
        await apiDeleteExpense(expense.id);
        await Promise.all([refetchExpenses(), refetchSummary()]);
      } catch (err) {
        alert(err instanceof APIError ? err.message : 'Failed to delete expense.');
      } finally {
        setBusyExpenseId(null);
      }
    },
    [refetchExpenses, refetchSummary],
  );

  // ── Twilio sync ──────────────────────────────────────────────────────────
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  const syncUsage = useCallback(async () => {
    setIsSyncing(true);
    setSyncError(null);
    try {
      await apiSyncTwilioUsage();
      await Promise.all([refetchUsage(), refetchSummary()]);
    } catch (err) {
      setSyncError(err instanceof APIError ? err.message : 'Twilio sync failed.');
    } finally {
      setIsSyncing(false);
    }
  }, [refetchUsage, refetchSummary]);

  // ── Meta ads sync ────────────────────────────────────────────────────────
  const [isMetaSyncing, setIsMetaSyncing] = useState(false);
  const [metaSyncError, setMetaSyncError] = useState<string | null>(null);

  const syncMetaUsage = useCallback(async () => {
    setIsMetaSyncing(true);
    setMetaSyncError(null);
    try {
      await apiSyncMetaUsage();
      await Promise.all([refetchMetaUsage(), refetchSummary()]);
    } catch (err) {
      setMetaSyncError(err instanceof APIError ? err.message : 'Meta sync failed.');
    } finally {
      setIsMetaSyncing(false);
    }
  }, [refetchMetaUsage, refetchSummary]);

  return {
    summary,
    expenses: expensesData?.items ?? [],
    usage,
    metaUsage,
    isLoading: summaryLoading || expensesLoading || usageLoading || metaUsageLoading,
    error: summaryError ?? expensesError ?? usageError ?? metaUsageError,
    isDownloading,
    downloadError,
    downloadReport,
    isEditorOpen,
    editingExpense,
    openCreateModal,
    openEditModal,
    closeEditor,
    isSaving,
    saveError,
    saveExpense,
    busyExpenseId,
    deleteExpense,
    isSyncing,
    syncError,
    syncUsage,
    isMetaSyncing,
    metaSyncError,
    syncMetaUsage,
  };
}
