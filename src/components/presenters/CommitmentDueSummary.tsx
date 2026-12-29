/**
 * frontend/src/components/presenters/CommitmentDueSummary.tsx
 *
 * Compact Due Today / Overdue canonical commitment summary rendered inside the
 * existing Today's Battle Plan card (no new Dashboard widget).
 */

import { Link } from 'wouter-preact';
import { Badge } from '../ui';
import type { CommitmentSummary } from '../../lib/timeline';

const DOMAIN_LABELS: Record<string, string> = {
  agent: 'Agents',
  buyer: 'Buyers',
  lead: 'Seller Prospects',
};

interface CommitmentDueSummaryProps {
  summary: CommitmentSummary | null;
  isLoading: boolean;
  error: string | null;
  testId?: string;
}

export function CommitmentDueSummary({
  summary,
  isLoading,
  error,
  testId = 'dashboard-commitment-summary',
}: CommitmentDueSummaryProps) {
  if (isLoading && !summary) {
    return (
      <div class="mt-3 border-t border-base-300 pt-3 text-xs text-base-content/60" data-testid={testId}>
        Loading commitments…
      </div>
    );
  }
  if (error) {
    return (
      <div class="mt-3 border-t border-base-300 pt-3 text-xs text-base-content/60" data-testid={testId}>
        Commitments unavailable.
      </div>
    );
  }
  if (!summary) return null;
  const domains = Array.isArray(summary.domains) ? summary.domains : [];
  const activeDomains = domains.filter((d) => {
    const counts = summary.by_domain?.[d];
    return counts && (counts.due_today > 0 || counts.overdue > 0);
  });
  const linkDomain = activeDomains[0] || domains[0] || 'agent';
  return (
    <div
      class="mt-3 border-t border-base-300 pt-3"
      data-testid={testId}
      title={`${summary.definitions?.due_today || ''} ${summary.definitions?.overdue || ''}`.trim()}
    >
      <div class="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span class="font-medium">Commitments</span>
        <div class="flex flex-wrap items-center gap-2">
          <Link
            href={`/work?domain=${encodeURIComponent(linkDomain)}&queue=followups_due`}
            class="inline-flex items-center gap-1 link link-hover"
            data-testid="dashboard-due-today-link"
          >
            <span class="text-base-content/70">Due today</span>
            <Badge variant={summary.due_today > 0 ? 'warning' : 'ghost'} size="sm">
              {summary.due_today}
            </Badge>
          </Link>
          <Link
            href={`/work?domain=${encodeURIComponent(linkDomain)}&queue=overdue`}
            class="inline-flex items-center gap-1 link link-hover"
            data-testid="dashboard-overdue-link"
          >
            <span class="text-base-content/70">Overdue</span>
            <Badge variant={summary.overdue > 0 ? 'error' : 'ghost'} size="sm">
              {summary.overdue}
            </Badge>
          </Link>
        </div>
      </div>
      {activeDomains.length > 1 && (
        <div class="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-base-content/60">
          {activeDomains.map((d) => {
            const counts = summary.by_domain[d];
            return (
              <span key={d}>
                {DOMAIN_LABELS[d] || d}:{' '}
                <Link
                  href={`/work?domain=${encodeURIComponent(d)}&queue=followups_due`}
                  class="link link-hover"
                  data-testid={`dashboard-due-today-link-${d}`}
                >
                  {counts.due_today} due today
                </Link>
                {', '}
                <Link
                  href={`/work?domain=${encodeURIComponent(d)}&queue=overdue`}
                  class="link link-hover"
                  data-testid={`dashboard-overdue-link-${d}`}
                >
                  {counts.overdue} overdue
                </Link>
              </span>
            );
          })}
        </div>
      )}
      <p class="text-[11px] text-base-content/45 mt-1">
        Open commitments assigned to you; overdue excludes items due later today. Manage in My Work.
      </p>
    </div>
  );
}
