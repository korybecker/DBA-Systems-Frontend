/**
 * frontend/src/components/presenters/DocumentHistory.tsx
 *
 * Per-lead document history timeline — embedded in LeadDetail (Phase 1).
 * Pure presenter: all fetching/expansion state comes from useLeadDocuments.
 */

import type { DocumentRecord, DocumentEvent } from '../../api/client';
import { Badge, Button, Card, CardBody, CardTitle, Spinner } from '../ui';

function kindBadgeVariant(kind: string): import('../ui').BadgeVariant {
  return kind === 'envelope' ? 'primary' : 'ghost';
}

function statusVariant(status: string): import('../ui').BadgeVariant {
  switch (status) {
    case 'draft_sent': return 'ghost';
    case 'sent': return 'info';
    case 'viewed': return 'accent';
    case 'completed': return 'success';
    case 'declined': return 'error';
    case 'expired': return 'warning';
    case 'voided': return 'neutral';
    default: return 'neutral';
  }
}

function formatTemplateKey(key: string): string {
  return key.split('_').join(' ').replace(/\b\w/g, (c: string) => c.toUpperCase());
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function EventRow({ event }: { event: DocumentEvent }) {
  return (
    <div class="flex gap-3 py-2 text-sm">
      <span class="text-base-content/50 whitespace-nowrap">{formatTime(event.created_at)}</span>
      <Badge variant="ghost" size="xs">{event.event_type}</Badge>
      {event.actor && <span class="text-base-content/60 truncate">{event.actor}</span>}
    </div>
  );
}

export interface DocumentHistoryProps {
  items: DocumentRecord[];
  timelines: Record<string, DocumentEvent[]>;
  isLoading: boolean;
  error: string | null;
  expandedDocId: string | null;
  setExpandedDocId: (id: string | null) => void;
  viewContract: (documentId: string) => void;
  downloadingDocId: string | null;
  downloadError: string | null;
}

export function DocumentHistory(props: DocumentHistoryProps) {
  const {
    items,
    timelines,
    isLoading,
    error,
    expandedDocId,
    setExpandedDocId,
    viewContract,
    downloadingDocId,
    downloadError,
  } = props;

  if (isLoading) {
    return (
      <Card>
        <CardBody>
          <div class="flex justify-center py-6"><Spinner size="sm" /></div>
        </CardBody>
      </Card>
    );
  }

  if (error) {
    return (
      <Card>
        <CardBody>
          <p class="text-sm text-error">{error}</p>
        </CardBody>
      </Card>
    );
  }

  if (items.length === 0) {
    return (
      <Card>
        <CardBody>
          <CardTitle>Documents</CardTitle>
          <p class="text-sm text-base-content/50 py-2">No documents generated yet — drafts and signed offer envelopes will appear here.</p>
        </CardBody>
      </Card>
    );
  }

  return (
    <Card>
      <CardBody>
        <CardTitle>Documents</CardTitle>
        <p class="text-xs text-base-content/50 mb-3">
          Draft previews emailed via Resend and official Documenso envelopes — most recent first. Expand a row to see the audit trail; completed envelopes open the signed contract.
        </p>
        {downloadError && <p class="text-sm text-error mb-3">{downloadError}</p>}
        <div class="space-y-3">
          {items.map((doc) => {
            const events = timelines[doc.id] ?? [];
            const isExpanded = expandedDocId === doc.id;
            return (
              <div key={doc.id} class="rounded-box border border-base-300 p-3">
                <div class="flex flex-wrap items-center gap-2">
                  <Badge variant={kindBadgeVariant(doc.kind)} size="sm">{doc.kind}</Badge>
                  <Badge variant={statusVariant(doc.status)} size="sm">{doc.status}</Badge>
                  <span class="text-sm font-medium truncate">{doc.title}</span>
                </div>
                <div class="mt-2 flex flex-wrap gap-2 text-xs text-base-content/60">
                  <span>{formatTemplateKey(doc.template_key)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatTime(doc.created_at)}</span>
                  {doc.documenso_document_id && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span class="font-mono truncate">{doc.documenso_document_id.slice(0, 12)}…</span>
                    </>
                  )}
                </div>
                {events.length > 0 && (
                  <button
                    type="button"
                    class="btn btn-xs btn-ghost mt-2"
                    onClick={() => setExpandedDocId(isExpanded ? null : doc.id)}
                  >
                    {isExpanded ? 'Hide trail' : `Audit trail (${events.length})`}
                  </button>
                )}
                {doc.status === 'completed' && doc.pdf_storage_key && (
                  <Button
                    variant="primary"
                    size="xs"
                    className="mt-2"
                    loading={downloadingDocId === doc.id}
                    onClick={() => viewContract(doc.id)}
                  >
                    View signed contract
                  </Button>
                )}
                {isExpanded && (
                  <div class="mt-3 border-t border-base-200 pt-2">
                    {events.map((event) => (
                      <EventRow key={event.id} event={event} />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </CardBody>
    </Card>
  );
}
