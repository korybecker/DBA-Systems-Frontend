/**
 * frontend/src/components/presenters/RecentDocuments.tsx
 *
 * Dashboard widget — compact recent-documents feed (Phase 1).
 * Pure presenter: props come from useRecentDocuments.
 */

import type { DocumentRecord } from '../../api/client';
import { Badge, Card, CardBody, CardTitle, Spinner } from '../ui';

function kindVariant(kind: string): import('../ui').BadgeVariant {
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

export interface RecentDocumentsProps {
  items: DocumentRecord[];
  total: number;
  isLoading: boolean;
  error: string | null;
}

export function RecentDocuments(props: RecentDocumentsProps) {
  const { items, total, isLoading, error } = props;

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
        <CardBody><p class="text-sm text-error">{error}</p></CardBody>
      </Card>
    );
  }

  return (
    <Card>
      <CardBody>
        <div class="flex items-center justify-between">
          <CardTitle>Recent Documents</CardTitle>
          {total > 0 && <span class="text-xs text-base-content/50">{total} total</span>}
        </div>
        {items.length === 0 ? (
          <p class="text-sm text-base-content/50 py-2">
            No documents yet — generated drafts and signed envelopes will surface here (most recent first).
          </p>
        ) : (
          <div class="mt-3 space-y-2">
            {items.map((doc) => (
              <div key={doc.id} class="flex flex-wrap items-center gap-2 rounded-box border border-base-200 px-3 py-2">
                <Badge variant={kindVariant(doc.kind)} size="xs">{doc.kind}</Badge>
                <Badge variant={statusVariant(doc.status)} size="xs">{doc.status}</Badge>
                <span class="text-sm font-medium truncate flex-1 min-w-[10rem]">{doc.title}</span>
                <span class="text-xs text-base-content/50 hidden sm:inline">{formatTemplateKey(doc.template_key)}</span>
                <span class="text-xs text-base-content/50">{new Date(doc.created_at).toLocaleDateString()}</span>
              </div>
            ))}
          </div>
        )}
      </CardBody>
    </Card>
  );
}
