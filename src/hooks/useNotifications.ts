/**
 * frontend/src/hooks/useNotifications.ts
 *
 * All state, side effects, and API interactions for the navbar notification
 * bell: the latest feed rows, the unread badge count, periodic polling while
 * the bell is mounted (Layout renders it on every authenticated page), and
 * mark-read / mark-all-read mutations with local state sync.
 *
 * Poll interval is deliberately coarser than the live-call monitor (4s): the
 * feed is not latency-critical, and the backend is polled with no-store
 * semantics so a browser cache can never stale the badge.
 */

import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import {
  apiGetNotifications,
  apiGetUnreadNotificationCount,
  apiMarkAllNotificationsRead,
  apiMarkNotificationRead,
  APIError,
  type AppNotification,
} from '../api/client';
import { useWindowFocusSync } from './useWindowFocusSync';

export const NOTIFICATIONS_POLL_MS = 20_000;
export const NOTIFICATIONS_PAGE_SIZE = 20;

export interface UseNotificationsResult {
  items: AppNotification[];
  unreadCount: number;
  isLoading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
  markRead: (notification: AppNotification) => Promise<void>;
  markAllRead: () => Promise<void>;
}

export function useNotifications(): UseNotificationsResult {
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);

  // Load the latest feed page + unread count. Both are read together so a
  // mark-read round-trip can never momentarily desync the badge.
  const load = useCallback(async () => {
    try {
      const [feed, count] = await Promise.all([
        apiGetNotifications(1, NOTIFICATIONS_PAGE_SIZE),
        apiGetUnreadNotificationCount(),
      ]);
      if (!mountedRef.current) return;
      setItems(feed.items ?? []);
      setUnreadCount(count.unread_count ?? 0);
      setError(null);
    } catch (err) {
      if (!mountedRef.current) return;
      setError(err instanceof APIError ? err.message : 'Failed to load notifications.');
    } finally {
      if (mountedRef.current) setIsLoading(false);
    }
  }, []);

  const refetch = useCallback(() => load(), [load]);

  // Initial load + background polling while mounted (Layout renders the bell
  // on every authenticated route, so this covers the whole session).
  useEffect(() => {
    mountedRef.current = true;
    load();
    const poll = window.setInterval(load, NOTIFICATIONS_POLL_MS);
    return () => {
      mountedRef.current = false;
      window.clearInterval(poll);
    };
  }, [load]);

  // Revalidate when the tab regains focus (useWindowFocusSync contract).
  useWindowFocusSync(useCallback(() => load(), [load]));

  const markRead = useCallback(
    async (notification: AppNotification) => {
      // Optimistic local update; the backend enforces ownership anyway.
      setItems((prev) =>
        prev.map((n) => (n.id === notification.id && n.read_at === null ? { ...n, read_at: new Date().toISOString() } : n)),
      );
      setUnreadCount((c) => Math.max(0, c - 1));
      try {
        await apiMarkNotificationRead(notification.id);
        // Re-sync from the server in case the row was already read elsewhere.
        await load();
      } catch (err) {
        setError(err instanceof APIError ? err.message : 'Failed to mark notification read.');
        await load();
      }
    },
    [load],
  );

  const markAllRead = useCallback(async () => {
    setItems((prev) => prev.map((n) => (n.read_at === null ? { ...n, read_at: new Date().toISOString() } : n)));
    setUnreadCount(0);
    try {
      await apiMarkAllNotificationsRead();
      await load();
    } catch (err) {
      setError(err instanceof APIError ? err.message : 'Failed to mark all notifications read.');
      await load();
    }
  }, [load]);

  return { items, unreadCount, isLoading, error, refetch, markRead, markAllRead };
}
