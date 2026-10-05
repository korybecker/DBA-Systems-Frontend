/**
 * frontend/src/hooks/useLeadAdCreative.ts
 *
 * Loads the Meta ad creative a lead clicked so the Lead Detail page can render
 * the image/video copy. The backend resolves the lead's ad-set attribution to
 * an R2 object and streams it from /api/leads/{id}/ad-creative; this hook turns
 * that response into a revocable blob: object URL for <img>/<video>.
 *
 * Owns the owning page's state for that surface (Lead Detail). Non-Facebook and
 * unattributed leads are ineligible, so no request is made and hasCreative is
 * false — the Ad card stays hidden.
 *
 * The bearer token travels in the Authorization header (never the URL) via the
 * single fetch gateway; the object URL is revoked on unmount or re-load.
 */

import { useEffect, useState } from 'preact/hooks';
import { APIError, apiCreateLeadAdCreativeUrl } from '../api/client';
import type { Lead } from '../lib/types';

export interface LeadAdCreative {
  /** "image" | "video" — which element to render. Null when ineligible. */
  mediaType: 'image' | 'video' | null;
  /** Human label for the clicked copy (ad name · ad set name). */
  label: string | null;
  /** Revocable blob: URL once loaded; null while loading or unavailable. */
  objectUrl: string | null;
  isLoading: boolean;
  /** True when the lead is attributable and the card should render at all. */
  hasCreative: boolean;
}

export function useLeadAdCreative(lead: Lead | null): LeadAdCreative {
  const mediaType = lead?.ad_creative_media_type ?? null;
  const label = lead?.ad_creative_label ?? null;
  const leadId = lead?.id ?? null;
  const eligible =
    lead?.lead_source === 'Facebook' && mediaType !== null && Boolean(leadId);

  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    setObjectUrl(null);
    if (!eligible || !leadId) {
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    let createdUrl: string | null = null;
    setIsLoading(true);

    apiCreateLeadAdCreativeUrl(leadId)
      .then((url) => {
        // If the effect was torn down while the fetch was in flight, do not
        // leak the object URL.
        if (cancelled) {
          URL.revokeObjectURL(url);
          return;
        }
        createdUrl = url;
        setObjectUrl(url);
      })
      .catch((err) => {
        if (cancelled) return;
        // A 404 means the asset is not in the bucket — a missing preview, not
        // an error worth surfacing on the page.
        if (!(err instanceof APIError && err.status === 404)) {
          console.error('Failed to load ad creative:', err);
        }
        setObjectUrl(null);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [eligible, leadId]);

  return {
    mediaType,
    label,
    objectUrl,
    isLoading,
    hasCreative: eligible,
  };
}
