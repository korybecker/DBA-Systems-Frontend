/**
 * frontend/src/components/presenters/ContactTimeline.tsx
 *
 * Shared Phase 5A contact timeline presenter used by AgentDetailsModal,
 * BuyerDetailsModal, BuyerProfile and LeadDetail. Pure props-only rendering:
 * filters, cursor pagination, loading, error, upcoming commitment and source
 * link states all come from useContactTimeline via the container.
 */

import { Link } from 'wouter-preact';
import { Alert, Badge, Button, EmptyState, LoadingBlock, type BadgeVariant } from '../ui';
import { formatDateTime } from '../../lib/format';
import {
  commitmentTypeLabel,
  isSafeInternalHref,
  timelineActorLabel,
  timelineCategoryLabel,
  timelineItemLabel,
  timelineStatusBadgeClass,
  TIMELINE_CATEGORIES,
  type TimelineEvent,
} from '../../lib/timeline';
import type { UseContactTimelineResult } from '../../hooks/useContactTimeline';

interface ContactTimelineProps {
  timeline: UseContactTimelineResult;
  testId?: string;
}

function badgeVariantForStatus(status: string | null | undefined): BadgeVariant {
  const cls = timelineStatusBadgeClass(status);
  if (cls === 'badge-success') return 'success';
  if (cls === 'badge-error') return 'error';
  if (cls === 'badge-warning') return 'warning';
  if (cls === 'badge-ghost') return 'ghost';
  return 'info';
}

function categoryVariant(category: string): BadgeVariant {
  switch (category) {
    case 'calls': return 'info';
    case 'sms': return 'primary';
    case 'commitments': return 'warning';
    case 'notes': return 'neutral';
    case 'relationship': return 'accent';
    case 'property': return 'success';
    case 'deal': return 'success';
    case 'bulk': return 'ghost';
    default: return 'neutral';
  }
}

function actorLine(item: TimelineEvent): string | null {
  const performed = item.performed_by ? timelineActorLabel(item.performed_by) : null;
  const recorded = item.recorded_by ? timelineActorLabel(item.recorded_by) : null;
  const parts: string[] = [];
  if (performed) parts.push(`Performed by ${performed}`);
  if (recorded && recorded !== performed) parts.push(`recorded by ${recorded}`);
  return parts.length ? parts.join(' · ') : null;
}

function RelatedActivity({ item }: { item: TimelineEvent }) {
  const related = item.related_events || [];
  if (!related.length) return null;
  return (
    <details class="mt-2 rounded-box border border-base-300 bg-base-200/40 p-2" data-testid="contact-timeline-related">
      <summary class="cursor-pointer text-xs font-medium text-base-content/70">
        Supporting activity ({related.length})
      </summary>
      <ol class="mt-2 space-y-1.5">
        {related.map((ev) => (
          <li key={ev.event_id} class="text-xs" data-testid="contact-timeline-related-item">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="font-medium">{ev.summary}</span>
              {ev.occurred_at && (
                <span class="text-base-content/50">{formatDateTime(ev.occurred_at)}</span>
              )}
            </div>
            {ev.performed_by && (
              <div class="text-base-content/50">By {timelineActorLabel(ev.performed_by)}</div>
            )}
            {ev.metadata?.correction_reason && (
              <div class="text-base-content/60">Reason: {ev.metadata.correction_reason}</div>
            )}
            {ev.metadata?.notes && (
              <div class="text-base-content/70 whitespace-pre-wrap break-words">{ev.metadata.notes}</div>
            )}
          </li>
        ))}
      </ol>
    </details>
  );
}

function EventBody({ item }: { item: TimelineEvent }) {
  const meta = item.metadata || {};
  const status = item.status;
  if (item.event_type === 'call') {
    return (
      <div class="mt-1 space-y-1">
        <div class="flex flex-wrap items-center gap-1.5">
          <Badge variant={meta.direction === 'inbound' ? 'info' : 'primary'} size="sm">
            {meta.direction === 'inbound' ? 'Inbound' : 'Outbound'}
          </Badge>
          {status && <Badge variant={badgeVariantForStatus(status)} size="sm">{status}</Badge>}
          {item.provenance === 'legacy' && <Badge variant="ghost" size="sm">Legacy record</Badge>}
          {meta.has_recording && <Badge variant="neutral" size="sm">Recording available</Badge>}
          {meta.legacy_disposition && (
            <Badge variant="ghost" size="sm">Legacy disposition: {meta.legacy_disposition}</Badge>
          )}
        </div>
        {meta.duration ? (
          <p class="text-xs text-base-content/60">Duration: {meta.duration}s</p>
        ) : null}
      </div>
    );
  }
  if (item.event_type === 'sms_inbound' || item.event_type === 'sms_outbound') {
    return (
      <div class="mt-1 space-y-1.5">
        <div class="flex flex-wrap items-center gap-1.5">
          <Badge variant={item.event_type === 'sms_inbound' ? 'info' : 'primary'} size="sm">
            {item.event_type === 'sms_inbound' ? 'Inbound' : 'Outbound'}
          </Badge>
          {status && <Badge variant={badgeVariantForStatus(status)} size="sm">{status}</Badge>}
        </div>
        {meta.body && (
          <p class="text-sm text-base-content/80 whitespace-pre-wrap break-words">{meta.body}</p>
        )}
        {meta.error_code && (
          <p class="text-xs text-error">Provider error: {meta.error_code}</p>
        )}
      </div>
    );
  }
  if (item.event_type === 'internal_note') {
    return meta.body ? (
      <p class="mt-1 text-sm text-base-content/80 whitespace-pre-wrap break-words">{meta.body}</p>
    ) : null;
  }
  if (item.event_type === 'meaningful_conversation_confirmed') {
    return (
      <div class="mt-1">
        <Badge variant="success" size="sm">Meaningful conversation</Badge>
        {meta.notes && (
          <p class="mt-1 text-sm text-base-content/80 whitespace-pre-wrap break-words">{meta.notes}</p>
        )}
      </div>
    );
  }
  if (item.event_type === 'bulk_sms' || item.event_type === 'bulk_marketing_email') {
    return (
      <div class="mt-1 space-y-1">
        <div class="flex flex-wrap items-center gap-1.5">
          <Badge variant="ghost" size="sm">Bulk communication</Badge>
          {status && <Badge variant={badgeVariantForStatus(status)} size="sm">{status}</Badge>}
        </div>
        {meta.body_preview && (
          <p class="text-xs text-base-content/60 whitespace-pre-wrap break-words">
            {meta.body_preview}
          </p>
        )}
        {meta.suppressed_reason && (
          <p class="text-xs text-base-content/50">Suppression: {meta.suppressed_reason}</p>
        )}
      </div>
    );
  }
  if (item.category === 'commitments' && status) {
    return (
      <div class="mt-1 flex flex-wrap items-center gap-1.5">
        {status && <Badge variant={badgeVariantForStatus(status)} size="sm">{status}</Badge>}
        {meta.scheduled_for && (
          <span class="text-xs text-base-content/60">Scheduled: {formatDateTime(meta.scheduled_for)}</span>
        )}
      </div>
    );
  }
  if (item.category === 'relationship') {
    const prev = meta.previous_owner?.name;
    const next = meta.new_owner?.name;
    return (
      <div class="mt-1 text-xs text-base-content/60 space-y-0.5">
        {prev && <div>Previous owner: {prev}</div>}
        {next && <div>New owner: {next}</div>}
        {meta.reason && <div>Reason: {meta.reason}</div>}
      </div>
    );
  }
  if (item.category === 'property' || item.category === 'deal') {
    const prop = item.context?.property;
    const deal = item.context?.deal;
    return (
      <div class="mt-1 text-xs text-base-content/60 space-y-0.5">
        {prop?.address && <div>Property: {prop.address}</div>}
        {deal?.deal_id && <div>Deal stage: {String(deal.stage || '').replace(/_/g, ' ')}</div>}
        {item.status && <Badge variant={badgeVariantForStatus(item.status)} size="sm">{item.status}</Badge>}
      </div>
    );
  }
  if (status) {
    return (
      <div class="mt-1">
        <Badge variant={badgeVariantForStatus(status)} size="sm">{status}</Badge>
      </div>
    );
  }
  return null;
}

function UpcomingSection({ timeline }: { timeline: UseContactTimelineResult }) {
  const upcoming = timeline.upcomingCommitments;
  if (!upcoming.length) return null;
  return (
    <div class="mb-4" data-testid="contact-timeline-upcoming">
      <h4 class="text-sm font-semibold mb-2">Upcoming commitments</h4>
      <ul class="space-y-1.5">
        {upcoming.map((c) => {
          const when = c.scheduled_for || c.due_at;
          return (
            <li
              key={c.commitment_id}
              class="rounded-box border border-base-300 p-2 flex flex-wrap items-center justify-between gap-2"
              data-testid="contact-timeline-upcoming-item"
            >
              <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-1.5">
                  <Badge variant="warning" size="sm">{commitmentTypeLabel(c.commitment_type)}</Badge>
                  {c.status && (
                    <Badge variant={badgeVariantForStatus(c.status)} size="sm">
                      {String(c.status).replace(/_/g, ' ')}
                    </Badge>
                  )}
                  <span class="text-sm font-medium">{c.summary}</span>
                </div>
                <div class="text-xs text-base-content/60 mt-0.5">
                  {when ? formatDateTime(when) : 'No deadline'}
                  {c.assigned_operator?.name ? ` · ${c.assigned_operator.name}` : ''}
                </div>
              </div>
              {isSafeInternalHref(c.detail_href) && (
                <Link href={c.detail_href} class="link link-primary text-xs">
                  Open
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function ContactTimeline({ timeline, testId }: ContactTimelineProps) {
  const {
    contact,
    items,
    isLoading,
    isLoadingMore,
    error,
    hasMore,
    selectedCategories,
    dateFrom,
    dateTo,
    toggleCategory,
    setDateFrom,
    setDateTo,
    clearFilters,
    loadMore,
    refetch,
  } = timeline;

  return (
    <div data-testid={testId || 'contact-timeline'} class="space-y-3">
      <UpcomingSection timeline={timeline} />

      <div class="flex flex-wrap items-end gap-2" data-testid="contact-timeline-filters">
        <div class="flex flex-wrap gap-1" role="group" aria-label="Timeline categories">
          {TIMELINE_CATEGORIES.map((cat) => {
            const active = selectedCategories.includes(cat);
            return (
              <button
                key={cat}
                type="button"
                class={`btn btn-xs ${active ? 'btn-primary' : 'btn-ghost'}`}
                aria-pressed={active}
                data-testid={`contact-timeline-category-${cat}`}
                onClick={() => toggleCategory(cat)}
              >
                {timelineCategoryLabel(cat)}
              </button>
            );
          })}
        </div>
        <label class="flex items-center gap-1 text-xs">
          <span class="text-base-content/60">From</span>
          <input
            type="date"
            class="input input-bordered input-xs"
            value={dateFrom}
            data-testid="contact-timeline-date-from"
            onChange={(e: any) => setDateFrom(e.currentTarget.value)}
          />
        </label>
        <label class="flex items-center gap-1 text-xs">
          <span class="text-base-content/60">To</span>
          <input
            type="date"
            class="input input-bordered input-xs"
            value={dateTo}
            data-testid="contact-timeline-date-to"
            onChange={(e: any) => setDateTo(e.currentTarget.value)}
          />
        </label>
        <Button
          variant="ghost"
          size="xs"
          data-testid="contact-timeline-clear-filters"
          onClick={clearFilters}
        >
          Clear
        </Button>
      </div>

      {error && (
        <Alert variant="error" testId="contact-timeline-error">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span>{error}</span>
            <Button
              variant="ghost"
              size="xs"
              data-testid="contact-timeline-retry"
              onClick={() => {
                if (items.length > 0 && hasMore) {
                  void loadMore();
                } else {
                  refetch();
                }
              }}
            >
              Retry
            </Button>
          </div>
        </Alert>
      )}

      {isLoading && items.length === 0 ? (
        <LoadingBlock height="h-28" size="sm" testId="contact-timeline-loading" />
      ) : !isLoading && !error && items.length === 0 ? (
        <EmptyState testId="contact-timeline-empty">
          No activity matches these filters.
        </EmptyState>
      ) : (
        <ol class="space-y-2" data-testid="contact-timeline-list">
          {items.map((item) => {
            const performedLine = actorLine(item);
            return (
              <li
                key={item.event_id}
                class="rounded-box border border-base-300 p-3"
                data-testid="contact-timeline-item"
                data-event-id={item.event_id}
                data-event-type={item.event_type}
                data-category={item.category}
              >
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <Badge variant={categoryVariant(item.category)} size="sm">
                      {timelineCategoryLabel(item.category)}
                    </Badge>
                    <Badge variant="neutral" size="sm">{timelineItemLabel(item)}</Badge>
                    {item.provenance === 'legacy' && (
                      <Badge variant="ghost" size="sm">Legacy record</Badge>
                    )}
                  </div>
                  <span class="text-xs text-base-content/50">
                    {formatDateTime(item.occurred_at)}
                  </span>
                </div>
                <p class="mt-1 text-sm font-medium break-words">{item.summary}</p>
                <EventBody item={item} />
                {item.recorded_at && (
                  <p class="text-xs text-base-content/50 mt-1">
                    Recorded {formatDateTime(item.recorded_at)}
                  </p>
                )}
                {performedLine && (
                  <p class="text-xs text-base-content/50 mt-0.5">{performedLine}</p>
                )}
                <RelatedActivity item={item} />
                {isSafeInternalHref(item.detail_href) && (
                  <div class="mt-2">
                    <Link href={item.detail_href} class="link link-primary text-xs" data-testid="contact-timeline-source-link">
                      View details
                    </Link>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}

      {hasMore && !isLoading && (
        <div class="flex justify-center">
          <Button
            variant="ghost"
            size="sm"
            outline
            loading={isLoadingMore}
            data-testid="contact-timeline-load-more"
            onClick={loadMore}
          >
            Load more
          </Button>
        </div>
      )}
      {contact && (
        <p class="text-xs text-base-content/40" data-testid="contact-timeline-context">
          {contact.name}
        </p>
      )}
    </div>
  );
}
