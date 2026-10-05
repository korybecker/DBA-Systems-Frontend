/**
 * frontend/src/components/presenters/AdCreativeCard.tsx
 *
 * Shows which Meta ad copy a Facebook lead clicked, rendering the static image
 * or video the backend streamed for the lead's ad-set attribution.
 *
 * Pure presenter: props only, no state or side effects. It returns null unless
 * the lead is attributable (hasCreative), so non-Facebook, organic, and
 * unattributed leads render nothing — satisfying the "nothing should show if it
 * is not a Facebook lead" contract.
 *
 * The media URL is an authenticated blob: object URL owned and revoked by
 * hooks/useLeadAdCreative.
 */

import { Card, CardBody, CardTitle, LoadingBlock } from '../ui';

export interface AdCreativeCardProps {
  mediaType: 'image' | 'video' | null;
  label: string | null;
  objectUrl: string | null;
  isLoading: boolean;
  hasCreative: boolean;
}

export function AdCreativeCard({
  mediaType,
  label,
  objectUrl,
  isLoading,
  hasCreative,
}: AdCreativeCardProps) {
  if (!hasCreative) return null;

  return (
    <Card testId="ad-creative-card">
      <CardBody>
        <CardTitle>Ad Copy</CardTitle>
        <p class="text-xs uppercase tracking-wide text-base-content/50 mb-1">
          Meta / Facebook ad
        </p>
        {label && (
          <p class="text-sm font-semibold mb-3" data-testid="ad-creative-label">
            {label}
          </p>
        )}
        {objectUrl ? (
          mediaType === 'video' ? (
            <video
              controls
              src={objectUrl}
              class="rounded-lg w-full"
              data-testid="ad-creative-video"
            />
          ) : (
            <img
              src={objectUrl}
              alt={label ?? 'Ad creative'}
              class="rounded-lg w-full"
              data-testid="ad-creative-image"
            />
          )
        ) : isLoading ? (
          <LoadingBlock />
        ) : (
          <p class="text-base-content/50 text-sm italic" data-testid="ad-creative-missing">
            Preview unavailable
          </p>
        )}
      </CardBody>
    </Card>
  );
}
