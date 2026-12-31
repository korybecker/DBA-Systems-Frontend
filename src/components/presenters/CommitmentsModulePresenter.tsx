/**
 * frontend/src/components/presenters/CommitmentsModulePresenter.tsx
 *
 * Personal commitments module inside universal My Work. Renders canonical
 * commitment items with due-today/overdue/immediate distinctions, partial
 * failure reporting, explicit loading/empty/error/retry states, filters and
 * pagination.
 */

import { Link } from 'wouter-preact';
import { canAccessAgents, canAccessBuyers, canAccessProspects } from '../../lib/auth';
import type { CommitmentItem, CommitmentSourceError } from '../../lib/timeline';
import {
  commitmentTargetHref,
  commitmentTypeLabel,
  formatCommitmentDue,
} from '../../lib/timeline';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardTitle,
  EmptyState,
  FormField,
  LoadingBlock,
  Pagination,
  SelectInput,
} from '../ui';

export const COMMITMENT_STATUS_OPTIONS = [
  { value: 'open', label: 'Open' },
  { value: 'due_today', label: 'Due today' },
  { value: 'overdue', label: 'Overdue' },
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'all', label: 'All' },
];

export const COMMITMENT_TYPE_OPTIONS = [
  { value: '', label: 'All types' },
  { value: 'callback', label: 'Callbacks' },
  { value: 'follow_up', label: 'Follow-ups' },
  { value: 'appointment', label: 'Appointments' },
  { value: 'sms_commitment', label: 'SMS commitments' },
  { value: 'sms_response', label: 'SMS responses' },
  { value: 'relationship_check_in', label: 'Relationship check-ins' },
  { value: 'parked_review', label: 'Parked reviews' },
  { value: 'handoff', label: 'Opportunity handoffs' },
  { value: 'deal_handoff', label: 'Deal handoffs' },
  { value: 'transaction_task', label: 'Transaction tasks' },
  { value: 'assignment_execution', label: 'Assignment agreements' },
];

export interface CommitmentsModulePresenterProps {
  items: CommitmentItem[];
  isLoading: boolean;
  error: string | null;
  partialErrors: CommitmentSourceError[];
  total: number;
  page: number;
  pages: number;
  timezone: string;
  status: string;
  type: string;
  onStatusChange: (value: string) => void;
  onTypeChange: (value: string) => void;
  onPageChange: (page: number) => void;
  onRefresh: () => void;
  dealContextAccess?: boolean;
}

function targetHref(item: CommitmentItem, dealContextAccess: boolean): string | null {
  return commitmentTargetHref(item, {
    prospects: canAccessProspects.value,
    agents: canAccessAgents.value,
    buyers: canAccessBuyers.value,
    dealContext: dealContextAccess,
  });
}

export function CommitmentsModulePresenter(props: CommitmentsModulePresenterProps) {
  const {
    items,
    isLoading,
    error,
    partialErrors,
    total,
    page,
    pages,
    timezone,
    status,
    type,
    onStatusChange,
    onTypeChange,
    onPageChange,
    onRefresh,
    dealContextAccess = false,
  } = props;

  return (
    <Card testId="my-work-commitments">
      <CardBody class="gap-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base">Personal commitments</CardTitle>
            <p class="text-xs text-base-content/60">
              Authorized commitments across your domains and departmental deal work. Times shown in {timezone}.
            </p>
          </div>
          <Button size="sm" variant="ghost" onClick={onRefresh} loading={isLoading}>
            Refresh
          </Button>
        </div>

        <div class="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <FormField label="Status">
            <SelectInput
              value={status}
              onChange={(e) => onStatusChange((e.currentTarget as HTMLSelectElement).value)}
              data-testid="commitments-status-filter"
            >
              {COMMITMENT_STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </SelectInput>
          </FormField>
          <FormField label="Type">
            <SelectInput
              value={type}
              onChange={(e) => onTypeChange((e.currentTarget as HTMLSelectElement).value)}
              data-testid="commitments-type-filter"
            >
              {COMMITMENT_TYPE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </SelectInput>
          </FormField>
        </div>

        {error && (
          <div data-testid="commitments-module-error" class="space-y-2">
            <Alert variant="error">{error}</Alert>
            <Button size="xs" variant="ghost" outline onClick={onRefresh} data-testid="commitments-retry">
              Retry
            </Button>
          </div>
        )}
        {partialErrors.length > 0 && (
          <div data-testid="commitments-partial-error">
            <Alert variant="warning">
              Some commitments could not be loaded:{' '}
              {partialErrors.map((entry) => entry.message).join(' ')}
            </Alert>
          </div>
        )}

        {isLoading && items.length === 0 ? (
          <LoadingBlock message="Loading commitments..." />
        ) : error ? null : items.length === 0 ? (
          <EmptyState>
            {partialErrors.length > 0
              ? 'No commitments were returned by the sources that loaded.'
              : 'No commitments match this view.'}
          </EmptyState>
        ) : (
          <>
            <ul class="space-y-2">
              {items.map((item) => {
                const href = targetHref(item, dealContextAccess);
                return (
                  <li
                    key={item.commitment_id}
                    class="flex flex-wrap items-center justify-between gap-2 rounded-box border border-base-300 p-3"
                    data-testid={`commitment-item-${item.commitment_id}`}
                  >
                    <div class="min-w-0">
                      <div class="flex flex-wrap items-center gap-2">
                        <Badge
                          variant={item.overdue ? 'error' : item.due_today ? 'warning' : 'ghost'}
                          size="sm"
                        >
                          {item.overdue ? 'Overdue' : item.due_today ? (item.immediate ? 'Immediate' : 'Due today') : 'Upcoming'}
                        </Badge>
                        <Badge variant="ghost" size="sm">
                          {commitmentTypeLabel(item.type)}
                        </Badge>
                        <span class="font-medium">{item.label}</span>
                      </div>
                      <div class="text-xs text-base-content/60">
                        {item.contact_name || item.metadata?.address || item.contact_id}
                        {' · '}
                        {formatCommitmentDue(item.due_at || item.deadline, timezone, item.immediate)}
                      </div>
                    </div>
                    {href && (
                      <Link href={href} class="btn btn-ghost btn-xs" data-testid={`commitment-open-${item.commitment_id}`}>
                        Open
                      </Link>
                    )}
                  </li>
                );
              })}
            </ul>
            <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-base-content/60">
              <span>{total} commitment{total === 1 ? '' : 's'}</span>
              {pages > 1 && (
                <Pagination page={page} totalPages={pages} onPageChange={onPageChange} />
              )}
            </div>
          </>
        )}
      </CardBody>
    </Card>
  );
}
