/**
 * frontend/src/components/common/AcademyInstructionalMaterial.tsx
 *
 * Unified renderer for Phase 2 instructional material: safely rendered
 * Markdown, embedded/referenced videos (iframe embeds or direct HTML5 video
 * files) and external documentation references (Confluence pages etc.) shown
 * as clear reading resources that open in a new tab without losing the
 * employee's place in the Academy.
 */

import type { AcademyDocumentReference, AcademyInstructionalContent, AcademyInstructionalVideo } from '../../lib/academy';
import { AcademyMarkdown } from './AcademyMarkdown';
import { Badge, Card, CardBody, CardTitle } from '../ui';

function safeHttpUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : null;
}

function isDirectVideoFile(url: string): boolean {
  const withoutQuery = url.split('#')[0].split('?')[0].toLowerCase();
  return /\.(mp4|webm|ogg|ogv|mov|m4v)$/.test(withoutQuery);
}

function hostLabel(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

export function VideoEmbed({
  video,
  fallbackTitle,
}: {
  video: AcademyInstructionalVideo;
  fallbackTitle?: string;
}) {
  const url = safeHttpUrl(video.url);
  if (!url) return null;
  const title = video.title.trim() || fallbackTitle || 'Training video';
  return (
    <div class="space-y-2" data-testid="lesson-video-embed">
      {video.title.trim() && (
        <div class="flex items-center gap-2">
          <CardTitle size="base">{title}</CardTitle>
          <Badge variant="ghost" size="xs">Video</Badge>
        </div>
      )}
      <div class="rounded-box overflow-hidden border border-base-300 bg-neutral">
        {isDirectVideoFile(url) ? (
          <video
            class="w-full aspect-video bg-neutral"
            controls
            preload="metadata"
            src={url}
            aria-label={title}
          >
            Your browser cannot play this video.
          </video>
        ) : (
          <iframe
            src={url}
            title={title}
            class="w-full aspect-video border-0"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
            allowFullScreen
            referrerpolicy="strict-origin-when-cross-origin"
            sandbox="allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox"
          />
        )}
      </div>
      <p class="text-xs">
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          class="link link-primary"
          data-testid="video-external-link"
        >
          Open video in a new tab
        </a>
      </p>
    </div>
  );
}

export function DocumentationReferenceCard({
  reference,
  index,
}: {
  reference: AcademyDocumentReference;
  index: number;
}) {
  const url = safeHttpUrl(reference.url);
  if (!url) return null;
  const title = reference.title.trim() || 'External reading';
  return (
    <Card testId={`documentation-reference-${index}`}>
      <CardBody>
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div class="min-w-0">
            <div class="flex items-center gap-2">
              <svg aria-hidden="true" viewBox="0 0 24 24" class="w-5 h-5 text-primary shrink-0" fill="none" stroke="currentColor" stroke-width="1.8">
                <path d="M7 3h7l5 5v13H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" />
                <path d="M14 3v5h5" />
                <path d="M9 13h6M9 17h6" />
              </svg>
              <CardTitle size="base">{title}</CardTitle>
            </div>
            {reference.instruction.trim() && (
              <p class="text-sm text-base-content/70 mt-2 whitespace-pre-wrap">
                {reference.instruction}
              </p>
            )}
            {hostLabel(url) && (
              <p class="text-xs text-base-content/50 mt-1">{hostLabel(url)}</p>
            )}
          </div>
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            class="btn btn-sm btn-primary shrink-0"
            data-testid={`documentation-reference-link-${index}`}
          >
            Open reading
            <svg aria-hidden="true" viewBox="0 0 24 24" class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M14 4h6v6M20 4l-9 9M10 6H5a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-5" />
            </svg>
          </a>
        </div>
      </CardBody>
    </Card>
  );
}

export function AcademyInstructionalMaterial({
  instructional,
  compact = false,
}: {
  instructional: AcademyInstructionalContent | null | undefined;
  compact?: boolean;
}) {
  if (!instructional) return null;
  const markdown = typeof instructional.markdown === 'string' ? instructional.markdown : '';
  const videos = Array.isArray(instructional.videos) ? instructional.videos : [];
  const documents = Array.isArray(instructional.documents) ? instructional.documents : [];
  const hasMarkdown = Boolean(markdown.trim());
  const hasVideos = videos.some((video) => safeHttpUrl(video.url));
  const hasDocuments = documents.some((doc) => safeHttpUrl(doc.url));
  if (!hasMarkdown && !hasVideos && !hasDocuments) return null;

  return (
    <div class="space-y-6" data-testid="instructional-material">
      {hasMarkdown && (
        <div data-testid="instructional-markdown" class={compact ? '' : 'text-base leading-relaxed'}>
          <AcademyMarkdown content={markdown} />
        </div>
      )}

      {hasVideos && (
        <section class="space-y-4" aria-label="Lesson videos" data-testid="instructional-videos">
          {!compact && (
            <h2 class="text-lg font-bold flex items-center gap-2">
              <svg aria-hidden="true" viewBox="0 0 24 24" class="w-5 h-5 text-primary" fill="none" stroke="currentColor" stroke-width="1.8">
                <rect x="3" y="5" width="18" height="14" rx="2" />
                <path d="m10 9 5 3-5 3V9Z" fill="currentColor" stroke="none" />
              </svg>
              Video
            </h2>
          )}
          {videos.map((video, index) => (
            <VideoEmbed key={`${video.url}-${index}`} video={video} />
          ))}
        </section>
      )}

      {hasDocuments && (
        <section class="space-y-3" aria-label="Documentation references" data-testid="instructional-documents">
          {!compact && (
            <h2 class="text-lg font-bold flex items-center gap-2">
              <svg aria-hidden="true" viewBox="0 0 24 24" class="w-5 h-5 text-primary" fill="none" stroke="currentColor" stroke-width="1.8">
                <path d="M7 3h7l5 5v13H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" />
                <path d="M14 3v5h5" />
              </svg>
              Reading resources
            </h2>
          )}
          {documents.map((reference, index) => (
            <DocumentationReferenceCard
              key={`${reference.url}-${index}`}
              reference={reference}
              index={index}
            />
          ))}
          <p class="text-xs text-base-content/60">
            External documentation opens in a new tab so you keep your place in the Academy.
            Opening a link does not record completion — use the completion action after reading.
          </p>
        </section>
      )}
    </div>
  );
}
