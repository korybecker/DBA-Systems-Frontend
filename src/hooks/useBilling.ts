/**
 * frontend/src/hooks/useBilling.ts
 *
 * All state, side effects, and API interaction for the ADMIN Billing &
 * Infrastructure Expenses page (/admin/billing): summary stats, the static
 * expense CRUD (editor modal + soft-delete), and the Twilio usage section
 * with its manual sync action.
 *
 * Three independent useApiData loads (summary / expenses / usage) so each
 * mutation can refetch exactly what it invalidates: expense writes refetch
 * expenses + summary; a Twilio sync refetches usage + summary.
 */

import { useCallback, useState } from 'preact/hooks';
import {
  APIError,
  apiCreateExpense,
  apiDeleteExpense,
  apiGetBillingExpenses,
  apiGetBillingSummary,
  apiGetTwilioUsage,
  apiSyncTwilioUsage,
  apiUpdateExpense,
  type BillingSummary,
  type ExpenseCreatePayload,
  type ExpenseItem,
  type TwilioUsageResponse,
} from '../api/client';
import { useApiData } from './useApiData';

/** Mirrors VALID_EXPENSE_CADENCES (backend billing/schemas.py) and the
 *  expense_items CHECK constraint (migration 009) — change all three together. */
export const EXPENSE_CADENCES = ['monthly', 'yearly', 'one_time'] as const;

const TWILIO_USAGE_DAYS = 30;

export interface UseBillingResult {
  summary: BillingSummary | null;
  expenses: ExpenseItem[];
  usage: TwilioUsageResponse | null;
  isLoading: boolean;
  error: string | null;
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
  } = useApiData<TwilioUsageResponse>(() => apiGetTwilioUsage(TWILIO_USAGE_DAYS), []);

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

  return {
    summary,
    expenses: expensesData?.items ?? [],
    usage,
    isLoading: summaryLoading || expensesLoading || usageLoading,
    error: summaryError ?? expensesError ?? usageError,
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
  };
}
