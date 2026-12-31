/**
 * frontend/src/components/presenters/OperationalHomePresenter.tsx
 *
 * Phase 5E.3 operational Home (/dashboard): concise daily landing for
 * unrestricted authenticated users. Shows workspace shortcuts, personal module
 * shortcuts, today's appointments, the Calendar canonical commitments
 * projection (appointments and commitments remain distinct; partial commitment
 * failures are surfaced), and personally scoped recent seller leads only when
 * the canonical context grants those modules. No historical performance
 * scorecards and no duplicated tables/queues.
 */

import { Link } from 'wouter-preact';
import type { WorkspaceContextResponse } from '../../api/client';
import type {
  CalendarCommitment,
  CalendarDayItem,
  Lead,
} from '../../lib/types';
import { formatDateTime, formatTime } from '../../lib/format';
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
  calendarCommitments: CalendarCommitment[] | null;
  commitmentsError: string | null;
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

function commitmentTypeLabel(commitment: CalendarCommitment): string {
  if (commitment.is_shared_opportunity) return 'shared opportunity';
  return commitment.canonical_type;
}

export function OperationalHomePresenter(props: OperationalHomePresenterProps) {
  const {
    context,
    displayName,
    todaysFollowUps,
    calendarCommitments,
    commitmentsError,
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
  const showCommitmentsCard = showCalendar && !calendarError;
  const showLeads =
    personalKeys.has('acquisitions.direct_to_seller') ||
    personalKeys.has('personal.seller_work');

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

      {(showCalendar || showLeads) && (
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

          {showCommitmentsCard && (
            <Card testId="home-commitments-card">
              <CardBody class="gap-3">
                <div class="flex items-center justify-between gap-2">
                  <CardTitle className="text-base">
                    Commitments due this month
                    {calendarCommitments ? ` (${calendarCommitments.length})` : ''}
                  </CardTitle>
                  <Link href="/calendar" class="btn btn-ghost btn-xs">Open Calendar</Link>
                </div>
                {commitmentsError && (
                  <div data-testid="home-commitments-error">
                    <Alert variant="error">
                      Transaction commitments could not be loaded: {commitmentsError}
                    </Alert>
                  </div>
                )}
                {calendarLoading && calendarCommitments === null ? (
                  <div class="text-xs text-base-content/60" data-testid="home-commitments-loading">
                    Loading commitments...
                  </div>
                ) : calendarCommitments && calendarCommitments.length > 0 ? (
                  <ul class="space-y-2">
                    {calendarCommitments.map((commitment) => {
                      const href = commitment.action_url || commitment.detail_href || null;
                      return (
                        <li
                          key={commitment.canonical_id}
                          class="flex flex-wrap items-center justify-between gap-2 p-2 rounded-box bg-base-200/40"
                          data-testid={`home-commitment-${commitment.canonical_id}`}
                        >
                          <div class="min-w-0">
                            <div class="flex flex-wrap items-center gap-2">
                              <Badge
                                variant={commitment.overdue ? 'error' : commitment.is_shared_opportunity ? 'info' : 'warning'}
                                size="sm"
                              >
                                {commitmentTypeLabel(commitment)}
                              </Badge>
                              <span class="font-medium">{commitment.label}</span>
                            </div>
                            <div class="text-xs text-base-content/60">
                              {formatDateTime(commitment.due_at)}
                            </div>
                          </div>
                          {href && (
                            <Link href={href} class="btn btn-ghost btn-xs">Open</Link>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                ) : commitmentsError ? null : (
                  <EmptyState>No commitments due this month.</EmptyState>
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
