/**
 * frontend/src/components/presenters/OperationalHomePresenter.tsx
 *
 * Phase 5E.4 operational Home (/dashboard): concise daily landing for
 * unrestricted authenticated users. Shows workspace shortcuts, personal module
 * shortcuts, today's appointments, the canonical personal commitments summary
 * (authorized domains plus capability-only deal/task commitments, due-today and
 * overdue distinctions, prior-month obligations, immediate callbacks, partial
 * failure reporting) and personally scoped recent seller leads only when the
 * canonical context grants those modules. No historical performance scorecards
 * and no duplicated tables/queues.
 */

import { Link } from 'wouter-preact';
import type { WorkspaceContextResponse } from '../../api/client';
import type { CalendarDayItem, Lead } from '../../lib/types';
import {
  commitmentTargetHref,
  commitmentTypeLabel,
  formatCommitmentDue,
  type CommitmentItem,
  type CommitmentSummary,
} from '../../lib/timeline';
import { canAccessAgents, canAccessBuyers, canAccessProspects } from '../../lib/auth';
import { hasDealContextAccess } from '../../lib/dealAccess';
import { formatTime } from '../../lib/format';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardTitle,
  EmptyState,
  PageHeader,
} from '../ui';

export interface OperationalHomePresenterProps {
  context: WorkspaceContextResponse;
  displayName: string;
  todaysFollowUps: CalendarDayItem[] | null;
  commitmentSummary: CommitmentSummary | null;
  commitmentSummaryLoading: boolean;
  commitmentSummaryError: string | null;
  calendarLoading: boolean;
  calendarError: string | null;
  recentLeads: Lead[] | null;
  leadsLoading: boolean;
  leadsError: string | null;
  onRefresh: () => void;
  onViewDetails: (event: CalendarDayItem) => void;
}

function eventTitle(event: CalendarDayItem): string {
  if (event.buyer_id != null) return event.buyer_name || 'Buyer follow-up';
  if (event.agent_id != null) return event.agent_name || 'Agent follow-up';
  return event.address || 'Follow-up';
}

function commitmentTargetHrefForHome(
  commitment: CommitmentItem,
  dealContext: boolean,
): string | null {
  return commitmentTargetHref(commitment, {
    prospects: canAccessProspects.value,
    agents: canAccessAgents.value,
    buyers: canAccessBuyers.value,
    dealContext,
  });
}

export function OperationalHomePresenter(props: OperationalHomePresenterProps) {
  const {
    context,
    displayName,
    todaysFollowUps,
    commitmentSummary,
    commitmentSummaryLoading,
    commitmentSummaryError,
    calendarLoading,
    calendarError,
    recentLeads,
    leadsLoading,
    leadsError,
    onRefresh,
    onViewDetails,
  } = props;

  const personalKeys = new Set(context.personal_modules.map((module) => module.key));
  const showCalendar = personalKeys.has('personal.calendar');
  const showCommitments = personalKeys.has('personal.commitments');
  const showLeads =
    personalKeys.has('acquisitions.direct_to_seller') ||
    personalKeys.has('personal.seller_work');
  const preview = Array.isArray(commitmentSummary?.preview)
    ? commitmentSummary!.preview
    : [];
  const partialErrors = Array.isArray(commitmentSummary?.errors)
    ? commitmentSummary!.errors
    : [];

  return (
    <div class="space-y-6" data-testid="operational-home">
      <PageHeader
        title="Home"
        subtitle={
          displayName
            ? `Welcome back, ${displayName}. Your daily operational overview.`
            : 'Your daily operational overview.'
        }
        actions={
          <Button size="sm" variant="ghost" onClick={onRefresh} data-testid="home-refresh">
            Refresh
          </Button>
        }
      />

      {context.workspaces.length > 0 && (
        <section class="space-y-3" data-testid="home-workspaces">
          <div>
            <h2 class="text-xl font-bold">Workspaces</h2>
            <p class="text-sm text-base-content/60">
              Jump into the departments and workflows available to you.
            </p>
          </div>
          <div class="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {context.workspaces.map((workspace) => (
              <Card key={workspace.key} testId={`home-workspace-${workspace.key}`}>
                <CardBody class="gap-2">
                  <div class="flex items-start justify-between gap-2">
                    <CardTitle className="text-base">{workspace.label}</CardTitle>
                    {workspace.key === context.primary_workspace_key && (
                      <Badge variant="primary" size="sm">Primary</Badge>
                    )}
                  </div>
                  <p class="text-sm text-base-content/65">{workspace.description}</p>
                  <div class="flex flex-wrap gap-1">
                    {workspace.modules.slice(0, 4).map((module) => (
                      <Badge key={module.key} variant="ghost" size="sm">{module.label}</Badge>
                    ))}
                    {workspace.modules.length > 4 && (
                      <Badge variant="ghost" size="sm">+{workspace.modules.length - 4} more</Badge>
                    )}
                  </div>
                  <div class="pt-1">
                    <Link
                      href={workspace.href}
                      class="btn btn-primary btn-sm"
                      data-testid={`home-workspace-open-${workspace.key}`}
                    >
                      Open {workspace.label}
                    </Link>
                  </div>
                </CardBody>
              </Card>
            ))}
          </div>
        </section>
      )}

      {context.personal_modules.length > 0 && (
        <section class="space-y-3" data-testid="home-personal-modules">
          <div>
            <h2 class="text-xl font-bold">Your shortcuts</h2>
            <p class="text-sm text-base-content/60">Personal queues and work surfaces for your role.</p>
          </div>
          <div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {context.personal_modules.map((module) => (
              <Link
                key={module.key}
                href={module.href}
                class="card bg-base-100 shadow hover:shadow-md transition-shadow"
                data-testid={`home-module-${module.key}`}
              >
                <div class="card-body p-4 gap-1">
                  <div class="font-medium">{module.label}</div>
                  <p class="text-xs text-base-content/60">{module.description}</p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {(showCalendar || showCommitments || showLeads) && (
        <section class="grid gap-6 lg:grid-cols-2">
          {showCalendar && (
            <Card testId="home-calendar-card">
              <CardBody class="gap-3">
                <div class="flex items-center justify-between gap-2">
                  <CardTitle className="text-base">Today's appointments and follow-ups</CardTitle>
                  <Link href="/calendar" class="btn btn-ghost btn-xs">Open Calendar</Link>
                </div>
                {calendarError && (
                  <div data-testid="home-calendar-error">
                    <Alert variant="error">{calendarError}</Alert>
                  </div>
                )}
                {calendarLoading && todaysFollowUps === null ? (
                  <div class="text-xs text-base-content/60" data-testid="home-calendar-loading">
                    Loading today's schedule...
                  </div>
                ) : !todaysFollowUps || todaysFollowUps.length === 0 ? (
                  <EmptyState>No events scheduled for today.</EmptyState>
                ) : (
                  <ul class="space-y-2">
                    {todaysFollowUps.map((item) => (
                      <li
                        key={item.id}
                        class="flex items-center justify-between gap-2 p-2 rounded-box bg-base-200/40"
                        data-testid={`home-event-${item.id}`}
                      >
                        <div class="min-w-0">
                          <div class="font-medium truncate">{eventTitle(item)}</div>
                          <div class="text-xs text-base-content/60">
                            {formatTime(item.event_time)} |{' '}
                            {item.event_purpose === 'appointment'
                              ? 'Appointment'
                              : item.event_purpose === 'callback'
                                ? 'Callback'
                                : 'Follow-up'}
                          </div>
                        </div>
                        <Button size="xs" variant="ghost" onClick={() => onViewDetails(item)}>View</Button>
                      </li>
                    ))}
                  </ul>
                )}
              </CardBody>
            </Card>
          )}

          {showCommitments && (
            <Card testId="home-commitments-card">
              <CardBody class="gap-3">
                <div class="flex items-center justify-between gap-2">
                  <CardTitle className="text-base">
                    Your commitments
                    {commitmentSummary ? ` (${commitmentSummary.total_open} open)` : ''}
                  </CardTitle>
                  <Link
                    href="/work?view=commitments"
                    class="btn btn-ghost btn-xs"
                    data-testid="home-commitments-open-work"
                  >
                    Open My Work
                  </Link>
                </div>
                {commitmentSummary && (
                  <div class="flex flex-wrap items-center gap-2 text-sm">
                    <Link
                      href="/work?view=commitments&status=due_today"
                      class="inline-flex items-center gap-1 link link-hover"
                      data-testid="home-commitment-due-today"
                    >
                      <span class="text-base-content/70">Due today</span>
                      <Badge variant={commitmentSummary.due_today > 0 ? 'warning' : 'ghost'} size="sm">
                        {commitmentSummary.due_today}
                      </Badge>
                    </Link>
                    <Link
                      href="/work?view=commitments&status=overdue"
                      class="inline-flex items-center gap-1 link link-hover"
                      data-testid="home-commitment-overdue"
                    >
                      <span class="text-base-content/70">Overdue</span>
                      <Badge variant={commitmentSummary.overdue > 0 ? 'error' : 'ghost'} size="sm">
                        {commitmentSummary.overdue}
                      </Badge>
                    </Link>
                    <span class="text-xs text-base-content/50">
                      {commitmentSummary.timezone}
                    </span>
                  </div>
                )}
                {commitmentSummaryError && (
                  <div data-testid="home-commitments-error" class="space-y-2">
                    <Alert variant="error">{commitmentSummaryError}</Alert>
                    <Button size="xs" variant="ghost" outline onClick={onRefresh}>Retry</Button>
                  </div>
                )}
                {partialErrors.length > 0 && (
                  <div data-testid="home-commitments-partial-error">
                    <Alert variant="warning">
                      Some commitments could not be loaded:{' '}
                      {partialErrors.map((error) => error.message).join(' ')}
                    </Alert>
                  </div>
                )}
                {commitmentSummaryLoading && commitmentSummary === null ? (
                  <div class="text-xs text-base-content/60" data-testid="home-commitments-loading">
                    Loading commitments...
                  </div>
                ) : commitmentSummaryError ? null : preview.length > 0 ? (
                  <ul class="space-y-2">
                    {preview.map((commitment) => {
                      const href = commitmentTargetHrefForHome(
                        commitment,
                        hasDealContextAccess(context),
                      );
                      return (
                        <li
                          key={commitment.commitment_id}
                          class="flex flex-wrap items-center justify-between gap-2 p-2 rounded-box bg-base-200/40"
                          data-testid={`home-commitment-${commitment.commitment_id}`}
                        >
                          <div class="min-w-0">
                            <div class="flex flex-wrap items-center gap-2">
                              <Badge
                                variant={commitment.overdue ? 'error' : 'warning'}
                                size="sm"
                              >
                                {commitment.overdue
                                  ? 'Overdue'
                                  : commitment.immediate
                                    ? 'Immediate'
                                    : 'Due today'}
                              </Badge>
                              <Badge variant="ghost" size="sm">
                                {commitmentTypeLabel(commitment.type)}
                              </Badge>
                              <span class="font-medium">{commitment.label}</span>
                            </div>
                            <div class="text-xs text-base-content/60">
                              {commitment.contact_name
                                || commitment.metadata?.address
                                || commitment.contact_id}
                              {' · '}
                              {formatCommitmentDue(
                                commitment.due_at || commitment.deadline,
                                commitmentSummary?.timezone,
                                commitment.immediate,
                              )}
                            </div>
                          </div>
                          {href && (
                            <Link href={href} class="btn btn-ghost btn-xs">Open</Link>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <EmptyState>
                    {partialErrors.length > 0
                      ? 'No actionable commitments were returned by the sources that loaded.'
                      : 'No due-today or overdue commitments.'}
                  </EmptyState>
                )}
              </CardBody>
            </Card>
          )}

          {showLeads && (
            <Card testId="home-leads-card">
              <CardBody class="gap-3">
                <div class="flex items-center justify-between gap-2">
                  <CardTitle className="text-base">Your recent seller leads</CardTitle>
                  <Link href="/leads" class="btn btn-ghost btn-xs">Open Leads</Link>
                </div>
                {leadsError && <Alert variant="error">{leadsError}</Alert>}
                {leadsLoading && recentLeads === null ? (
                  <div class="text-xs text-base-content/60" data-testid="home-leads-loading">
                    Loading recent seller leads...
                  </div>
                ) : !recentLeads || recentLeads.length === 0 ? (
                  <EmptyState>No recent seller leads owned by you.</EmptyState>
                ) : (
                  <ul class="space-y-2">
                    {recentLeads.map((lead) => (
                      <li key={lead.id} class="flex items-center justify-between gap-2 p-2 rounded-box bg-base-200/40">
                        <div class="min-w-0">
                          <div class="font-medium truncate">{lead.address || lead.owner_name || 'Lead'}</div>
                          <div class="text-xs text-base-content/60">
                            {lead.kanban_stage || 'New'} | {lead.owner_name || 'Unknown owner'}
                          </div>
                        </div>
                        <Link
                          href={`/leads/${encodeURIComponent(lead.id)}`}
                          class="btn btn-ghost btn-xs"
                        >
                          Open
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </CardBody>
            </Card>
          )}
        </section>
      )}
    </div>
  );
}
