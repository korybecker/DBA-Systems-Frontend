/**
 * frontend/src/hooks/useSmsNavBadge.ts
 *
 * The /messages nav unread dot: polls apiGetSmsUnreadCounts on a cadence
 * matching the notification bell (20s) plus useWindowFocusSync, and exposes
 * the total for Layout to render a Badge on the Messages nav item.
 * Mirrors NotificationBell — no realtime push, polling keeps it live.
 */

import { useCallback, useEffect, useState } from 'preact/hooks';
import { apiGetSmsUnreadCounts } from '../api/client';
import { useWindowFocusSync } from './useWindowFocusSync';

export const SMS_NAV_POLL_MS = 20_000;

export function useSmsNavBadge(): number {
  const [total, setTotal] = useState(0);

  const load = useCallback(async () => {
    try {
      const counts = await apiGetSmsUnreadCounts();
      setTotal(counts.total ?? 0);
    } catch {
      // Silent — the badge is cosmetic; a 401 redirects via handleResponse.
    }
  }, []);

  useEffect(() => {
    load();
    const interval = window.setInterval(load, SMS_NAV_POLL_MS);
    return () => window.clearInterval(interval);
  }, [load]);

  useWindowFocusSync(load);

  return total;
}
