/**
 * frontend/src/hooks/useFacebookLeadSms.ts
 *
 * Hook for the ADMIN organization-level Meta/Facebook lead SMS alert
 * recipients (Settings → Organization → Facebook Lead SMS Alerts). Reads and
 * writes via GET/PATCH /api/admin/settings (the org settings surface), where
 * the numbers live in `facebook_lead_sms_numbers`.
 */

import { useCallback, useState } from 'preact/hooks';
import {
  apiGetOrgSettings,
  apiUpdateOrgSettings,
  APIError,
} from '../api/client';
import { useApiData } from './useApiData';

export interface UseFacebookLeadSmsResult {
  numbers: string[];
  isLoading: boolean;
  error: string | null;
  isSaving: boolean;
  saveError: string | null;
  saveNumbers: (numbers: string[]) => Promise<void>;
}

export function useFacebookLeadSms(): UseFacebookLeadSmsResult {
  const { data, error, isLoading, refetch } = useApiData(
    () => apiGetOrgSettings(),
    [],
  );

  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const saveNumbers = useCallback(
    async (numbers: string[]) => {
      setIsSaving(true);
      setSaveError(null);
      try {
        await apiUpdateOrgSettings({ facebook_lead_sms_numbers: numbers });
        await refetch();
      } catch (err) {
        setSaveError(
          err instanceof APIError ? err.message : 'Failed to save alert numbers.',
        );
      } finally {
        setIsSaving(false);
      }
    },
    [refetch],
  );

  return {
    numbers: data?.facebook_lead_sms_numbers ?? [],
    isLoading,
    error,
    isSaving,
    saveError,
    saveNumbers,
  };
}
