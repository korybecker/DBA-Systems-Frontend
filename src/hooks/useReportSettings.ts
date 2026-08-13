/**
 * frontend/src/hooks/useReportSettings.ts
 *
 * Hook for the ADMIN per-org email report subscriptions surface (Settings →
 * Organization → Reports). Read via GET /api/admin/report-settings; write via
 * PATCH per report_type (ADMIN only, org-scoped overlay rows that shadow the
 * global defaults).
 */

import { useCallback, useState } from 'preact/hooks';
import {
  apiGetReportSettings,
  apiUpdateReportSetting,
  APIError,
  type ReportSubscription,
} from '../api/client';
import { useApiData } from './useApiData';

export interface UseReportSettingsResult {
  subscriptions: ReportSubscription[];
  isLoading: boolean;
  error: string | null;
  refetch: () => Promise<ReportSubscription[] | null>;
  isSaving: boolean;
  saveError: string | null;
  savingReportType: string | null;
  saveSubscription: (
    reportType: string,
    patch: { recipients: string[]; schedule: string; enabled: boolean },
  ) => Promise<void>;
}

export function useReportSettings(): UseReportSettingsResult {
  const { data, error, isLoading, refetch } = useApiData<ReportSubscription[]>(
    () => apiGetReportSettings(),
    [],
  );

  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savingReportType, setSavingReportType] = useState<string | null>(null);

  const saveSubscription = useCallback(
    async (
      reportType: string,
      patch: { recipients: string[]; schedule: string; enabled: boolean },
    ) => {
      setIsSaving(true);
      setSavingReportType(reportType);
      setSaveError(null);
      try {
        await apiUpdateReportSetting(reportType, patch);
        await refetch();
      } catch (err) {
        setSaveError(err instanceof APIError ? err.message : 'Failed to save report settings.');
      } finally {
        setIsSaving(false);
        setSavingReportType(null);
      }
    },
    [refetch],
  );

  return {
    subscriptions: data ?? [],
    isLoading,
    error,
    refetch,
    isSaving,
    saveError,
    savingReportType,
    saveSubscription,
  };
}
