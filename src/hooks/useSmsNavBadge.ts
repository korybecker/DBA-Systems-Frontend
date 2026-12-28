/**
 * frontend/src/hooks/useSmsNavBadge.ts
 *
 * Messages navigation badge: actionable response work only (Needs Response
 * assigned/effective or unassigned in scope, counted once including overdue).
 * Unread indicators stay separate in the conversation list/bell. Polls the
 * workspace summary endpoint with focus sync + immediate custom-event refresh.
 */

import { useCallback, useEffect, useState } from 'preact/hooks';
import { apiGetSmsWorkspaceSummary } from '../api/client';
import { useWindowFocusSync } from './useWindowFocusSync';

export const SMS_NAV_POLL_MS = 30_000;

export function useSmsNavBadge(): number {
  const [total, setTotal] = useState(0);

  const load = useCallback(async () => {
    try {
      const summary = await apiGetSmsWorkspaceSummary();
      setTotal(summary.counts?.badge ?? 0);
    } catch {
      // Silent — the badge is cosmetic; a 401 redirects via handleResponse.
    }
  }, []);

  useEffect(() => {
    load();
    const interval = window.setInterval(load, SMS_NAV_POLL_MS);
    const onChanged = () => { void load(); };
    window.addEventListener('messages-changed', onChanged);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('messages-changed', onChanged);
    };
  }, [load]);

  useWindowFocusSync(load);

  return total;
}
