/**
 * frontend/src/hooks/useCallsNavBadge.ts
 *
 * Calls navigation badge: work requiring immediate attention only
 * (needs-callback assigned/unassigned eligible + overdue scheduled, excluding
 * future scheduled, terminal, historical, and restricted obligations). Polls
 * the summary endpoint + focus sync + immediate custom-event refresh after
 * callback mutations. Mirrors useSmsNavBadge; unread bell notifications remain
 * an independent surface.
 */

import { useCallback, useEffect, useState } from 'preact/hooks';
import { apiGetCallbackSummary } from '../api/client';
import type { CallbackSummary } from '../lib/calls';
import { useWindowFocusSync } from './useWindowFocusSync';

export const CALLBACK_NAV_POLL_MS = 30_000;

const EMPTY_SUMMARY: CallbackSummary = {
  badge: 0,
  personal: 0,
  unassigned: 0,
  scheduled: 0,
  overdue: 0,
  restricted: 0,
  needs_callback: 0,
  actionable: 0,
  open_total: 0,
};

export function useCallsNavBadge(): CallbackSummary {
  const [summary, setSummary] = useState<CallbackSummary>(EMPTY_SUMMARY);

  const load = useCallback(async () => {
    try {
      const next = await apiGetCallbackSummary();
      setSummary({ ...EMPTY_SUMMARY, ...next });
    } catch {
      // Badge is cosmetic; 401 handling lives in the API client.
    }
  }, []);

  useEffect(() => {
    load();
    const interval = window.setInterval(load, CALLBACK_NAV_POLL_MS);
    const onChanged = () => load();
    window.addEventListener('callbacks-changed', onChanged);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('callbacks-changed', onChanged);
    };
  }, [load]);

  useWindowFocusSync(load);

  return summary;
}
