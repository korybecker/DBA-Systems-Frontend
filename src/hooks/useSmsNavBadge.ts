/**
 * frontend/src/hooks/useSmsNavBadge.ts
 *
 * Messages navigation badge: actionable response work only (Needs Response
 * assigned/effective or unassigned in scope, counted once including overdue).
 * Unread indicators stay separate in the conversation list/bell. Polls the
 * workspace summary endpoint with focus sync + immediate custom-event refresh.
 */

import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { apiGetSmsWorkspaceSummary } from '../api/client';
import { useWindowFocusSync } from './useWindowFocusSync';

export const SMS_NAV_POLL_MS = 30_000;

export function useSmsNavBadge(enabled = true): number {
  const [total, setTotal] = useState(0);
  const enabledRef = useRef(enabled);
  const requestSeqRef = useRef(0);

  const load = useCallback(async () => {
    enabledRef.current = enabled;
    const seq = ++requestSeqRef.current;
    if (!enabled) {
      setTotal(0);
      return;
    }
    try {
      const summary = await apiGetSmsWorkspaceSummary();
      if (!enabledRef.current || requestSeqRef.current !== seq) return;
      setTotal(summary.counts?.badge ?? 0);
    } catch {
      // Silent - the badge is cosmetic; a 401 redirects via handleResponse.
    }
  }, [enabled]);

  useEffect(() => {
    enabledRef.current = enabled;
    requestSeqRef.current += 1;
    if (!enabled) {
      setTotal(0);
      return;
    }
    load();
    const interval = window.setInterval(load, SMS_NAV_POLL_MS);
    const onChanged = () => { void load(); };
    window.addEventListener('messages-changed', onChanged);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('messages-changed', onChanged);
      requestSeqRef.current += 1;
    };
  }, [load, enabled]);

  useWindowFocusSync(load);

  return total;
}
