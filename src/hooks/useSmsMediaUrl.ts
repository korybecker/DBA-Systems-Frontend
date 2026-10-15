/**
 * frontend/src/hooks/useSmsMediaUrl.ts
 *
 * Resolve one SMS/MMS attachment to a blob: object URL for <img> rendering.
 *
 * The media endpoint is authenticated — the JWT must ride in the Authorization
 * header, never in an <img> query string (P1-6: query-string tokens leak into
 * proxy/server logs and history). So an <img src> cannot point at it directly:
 * the hook fetches the bytes and swaps in a blob URL.
 *
 * Memory discipline (the createObjectURL leak): URLs are held in a small
 * bounded LRU keyed by media id and revokeObjectURL() is called for every
 * entry evicted past the cap. A threaded view that unmounts/remounts as an
 * agent scrolls reuses the cached URL instead of re-downloading, while the cap
 * keeps the number of pinned image blobs bounded for a long session.
 *
 * The effect depends on a single stable media id, so the Messages page's 6s
 * poll (which rebuilds the message array every tick) does NOT re-fetch or
 * re-create the URL.
 */

import { useEffect, useState } from 'preact/hooks';
import { apiGetSmsMediaBlobUrl } from '../api/client';

const CACHE_MAX = 30;

const cache = new Map<string, string>();

function cacheGet(id: string): string | undefined {
  const url = cache.get(id);
  if (url !== undefined) {
    // Refresh recency: Map preserves insertion order.
    cache.delete(id);
    cache.set(id, url);
  }
  return url;
}

function cacheSet(id: string, url: string): void {
  const previous = cache.get(id);
  if (previous && previous !== url) URL.revokeObjectURL(previous);
  cache.delete(id);
  cache.set(id, url);
  while (cache.size > CACHE_MAX) {
    const oldest = cache.keys().next().value as string | undefined;
    if (oldest === undefined) break;
    const evicted = cache.get(oldest);
    cache.delete(oldest);
    if (evicted) URL.revokeObjectURL(evicted);
  }
}

export interface SmsMediaUrlState {
  url: string | null;
  loading: boolean;
  error: boolean;
}

export function useSmsMediaUrl(mediaId: string | null | undefined): SmsMediaUrlState {
  const [state, setState] = useState<SmsMediaUrlState>(() => {
    const cached = mediaId ? cacheGet(mediaId) : undefined;
    return cached
      ? { url: cached, loading: false, error: false }
      : { url: null, loading: Boolean(mediaId), error: false };
  });

  useEffect(() => {
    if (!mediaId) {
      setState({ url: null, loading: false, error: false });
      return;
    }
    const cached = cacheGet(mediaId);
    if (cached) {
      setState({ url: cached, loading: false, error: false });
      return;
    }
    let cancelled = false;
    setState({ url: null, loading: true, error: false });
    apiGetSmsMediaBlobUrl(mediaId)
      .then((url) => {
        if (cancelled) {
          // Unmounted before the fetch resolved — never leak the orphaned URL.
          URL.revokeObjectURL(url);
          return;
        }
        cacheSet(mediaId, url);
        setState({ url, loading: false, error: false });
      })
      .catch(() => {
        if (!cancelled) setState({ url: null, loading: false, error: true });
      });
    return () => {
      cancelled = true;
    };
  }, [mediaId]);

  return state;
}
