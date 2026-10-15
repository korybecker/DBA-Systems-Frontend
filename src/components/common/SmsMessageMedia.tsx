/**
 * frontend/src/components/common/SmsMessageMedia.tsx
 *
 * Renders a message's image attachments inside the SMS thread: one image per
 * stored attachment, plus a loading placeholder while num_media > media.length
 * (inbound attachments are downloaded/stored by the backend in a background
 * task, so the row appears first and the images fill in on the next poll).
 *
 * Every image is fetched through useSmsMediaUrl to a blob URL (the media
 * endpoint is authenticated), so the JWT never appears in an <img> query
 * string.
 */

import { useSmsMediaUrl } from '../../hooks/useSmsMediaUrl';
import type { SmsMessage, SmsMessageMedia as SmsMessageMediaItem } from '../../lib/types';

function SmsMediaImage({ media }: { media: SmsMessageMediaItem }) {
  const { url, loading, error } = useSmsMediaUrl(media.id);

  if (loading) {
    return <div class="skeleton h-40 w-56 rounded-lg" aria-hidden="true" />;
  }
  if (error || !url) {
    return (
      <div class="flex items-center gap-2 rounded-lg bg-base-300/60 px-3 py-2 text-xs text-base-content/70">
        <span>Image unavailable</span>
      </div>
    );
  }
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" class="block">
      <img
        src={url}
        alt={media.filename || 'Attached image'}
        loading="lazy"
        class="max-h-64 max-w-full rounded-lg border border-base-300 object-contain"
      />
    </a>
  );
}

export function SmsMessageMedia({ message }: { message: SmsMessage }) {
  const pending = Math.max(0, (message.num_media || 0) - message.media.length);
  if (message.media.length === 0 && pending === 0) return null;
  return (
    <div class="flex flex-col gap-1.5" data-testid="sms-message-media">
      {message.media.map((media) => (
        <SmsMediaImage key={media.id} media={media} />
      ))}
      {Array.from({ length: Math.min(pending, 10) }).map((_, i) => (
        <div
          key={`pending-${i}`}
          class="skeleton h-40 w-56 rounded-lg flex items-center justify-center text-[10px] text-base-content/40"
          data-testid="sms-media-pending"
        >
          Loading image…
        </div>
      ))}
    </div>
  );
}
