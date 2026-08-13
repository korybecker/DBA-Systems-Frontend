/**
 * frontend/src/hooks/useNotificationSettings.ts
 *
 * All state, side effects, and API interactions for the Settings →
 * Notifications tab: loads the merged two-tier preference catalog, and
 * toggles each row via the correct endpoint — optional-tier events are
 * per-user (PATCH /api/notifications/preferences), mandatory-tier events
 * are organization-wide and ADMIN-only (PATCH /api/notifications/preferences/org).
 *
 * Toggles are optimistic with rollback on failure (kanban-drag pattern).
 */

import { useCallback, useState } from 'preact/hooks';
import {
  apiGetNotificationPreferences,
  apiUpdateNotificationPreference,
  apiUpdateOrgNotificationPreference,
  APIError,
  type NotificationPreferenceItem,
} from '../api/client';
import { isAdmin } from '../lib/auth';
import { useApiData } from './useApiData';

export interface UseNotificationSettingsResult {
  preferences: NotificationPreferenceItem[] | null;
  isLoading: boolean;
  error: string | null;
  savingEventType: string | null;
  saveError: string | null;
  toggle: (item: NotificationPreferenceItem, enabled: boolean) => Promise<void>;
}

export function useNotificationSettings(): UseNotificationSettingsResult {
  const { data, error, isLoading, refetch, setData } = useApiData<NotificationPreferenceItem[]>(
    () => apiGetNotificationPreferences(),
    [],
  );
  const [savingEventType, setSavingEventType] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const toggle = useCallback(
    async (item: NotificationPreferenceItem, enabled: boolean) => {
      if (item.tier === 'mandatory' && !isAdmin.value) return;
      setSavingEventType(item.event_type);
      setSaveError(null);

      // Optimistic update with rollback on failure.
      const snapshot = data;
      setData((prev) =>
        (prev ?? []).map((p) =>
          p.event_type === item.event_type ? { ...p, enabled } : p,
        ),
      );

      try {
        if (item.tier === 'mandatory') {
          await apiUpdateOrgNotificationPreference(item.event_type, enabled);
        } else {
          await apiUpdateNotificationPreference(item.event_type, enabled);
        }
        // Silent server re-sync so the merged view stays authoritative.
        await refetch();
      } catch (err) {
        setData(snapshot);
        setSaveError(err instanceof APIError ? err.message : 'Failed to update notification preference.');
      } finally {
        setSavingEventType(null);
      }
    },
    [data, refetch, setData],
  );

  return {
    preferences: data,
    isLoading,
    error,
    savingEventType,
    saveError,
    toggle,
  };
}
