/**
 * frontend/src/components/presenters/DashboardPerformancePresenter.tsx
 *
 * Phase 4 role-aware dashboard: personal scorecard snapshot, scoped team/org
 * aggregate for managers/admins, today's calendar reminders and recent leads.
 * Full drilldowns and effectiveness views live on the Performance page.
 */

import type { ComponentChildren } from 'preact';
import { authState } from '../../lib/auth';
import { formatTime } from '../../lib/format';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardTitle,
  EmptyState,
  LoadingBlock,
  PageHeader,
  SelectInput,
} from '../ui';
import { useLocation } from 'wouter-preact';
import type { CalendarDayItem, Lead } from '../../lib/types';
import type { CommitmentSummary } from '../../lib/timeline';
import { CommitmentDueSummary } from './CommitmentDueSummary';
import type { MetricGroups, MetricValue, PerformancePeriod, PerformanceResponse } from '../../api/client';

const PERIODS: { value: PerformancePeriod; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: 'this_week', label: 'This Week' },
  { value: 'this_month', label: 'This Month' },
  { value: 'last_month', label: 'Last Month' },
  { value: 'quarter', label: 'This Quarter' },
  { value: 'year', label: 'This Year' },
];

function metricValue(m: MetricValue | undefined): string {
  if (!m || !m.available || m.value === null || m.value === undefined) return '—';
  if (m.unit === 'rate') return `${(m.value * 100).toFixed(0)}%`;
  if (m.unit === 'seconds') {
    const total = Math.round(m.value);
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
  }
  if (m.unit === 'currency') return `$${Math.round(m.value).toLocaleString()}`;
  if (m.unit === 'days' || m.unit === 'business_days') return `${m.value.toFixed(1)}d`;
  return new Intl.NumberFormat('en-US').format(m.value);
}

function SnapshotStat(props: { label: string; metric?: MetricValue }) {
  return (
    <div class="stat bg-base-100 border border-base-300 rounded-box p-3">
      <div class="stat-title text-xs">{props.label}</div>
      <div class="stat-value text-xl">{metricValue(props.metric)}</div>
      {props.metric?.unit === 'rate' && props.metric.available && props.metric.sufficient_sample === false && (
        <div class="stat-desc text-warning">Insufficient sample</div>
      )}
    </div>
  );
}

export interface DashboardPerformancePresenterProps {
  period: PerformancePeriod;
  setPeriod: (p: PerformancePeriod) => void;
  performance: PerformanceResponse | null;
  todaysFollowUps: CalendarDayItem[];
  recentActivity: Lead[];
  isLoading: boolean;
  error: string | null;
  refresh: () => void;
  onViewDetails: (event: CalendarDayItem) => void;
  rightColumnChildren?: ComponentChildren;
  commitmentSummary?: CommitmentSummary | null;
  commitmentSummaryLoading?: boolean;
  commitmentSummaryError?: string | null;
}

function DashboardAuxiliary(
  props: Pick<
    DashboardPerformancePresenterProps,
    'todaysFollowUps' | 'recentActivity' | 'onViewDetails' | 'rightColumnChildren' | 'commitmentSummary' | 'commitmentSummaryLoading' | 'commitmentSummaryError'
  >,
) {
  const [, navigate] = useLocation();
  return (
    <div class="grid gap-6 lg:grid-cols-2">
      <div class="min-w-0 space-y-6">
        <Card>
          <CardBody class="gap-3">
            <div class="flex items-center justify-between">
              <CardTitle className="text-base">Today's appointments & follow-ups</CardTitle>
              <Button size="xs" variant="ghost" onClick={() => navigate('/calendar')}>Open Calendar</Button>
            </div>
            {props.todaysFollowUps.length === 0 ? (
              <EmptyState>No events scheduled for today.</EmptyState>
            ) : (
              <ul class="space-y-2">
                {props.todaysFollowUps.map((item) => (
                  <li key={item.id} class="flex items-center justify-between gap-2 p-2 rounded-box bg-base-200/40">
                    <div class="min-w-0">
                      <div class="font-medium truncate">{item.address || item.buyer_name || item.agent_name || 'Event'}</div>
                      <div class="text-xs text-base-content/60">{formatTime(item.event_time)} · {item.event_purpose === 'appointment' ? 'Appointment' : item.event_purpose === 'callback' ? 'Callback' : 'Follow-up'}</div>
                    </div>
                    <Button size="xs" variant="ghost" onClick={() => props.onViewDetails(item)}>View</Button>
                  </li>
                ))}
              </ul>
            )}
            <CommitmentDueSummary
              summary={props.commitmentSummary ?? null}
              isLoading={Boolean(props.commitmentSummaryLoading)}
              error={props.commitmentSummaryError ?? null}
            />
          </CardBody>
        </Card>

        <Card>
          <CardBody class="gap-3">
            <div class="flex items-center justify-between">
              <CardTitle className="text-base">Recent leads</CardTitle>
              <Button size="xs" variant="ghost" onClick={() => navigate('/leads')}>Open Leads</Button>
            </div>
            {props.recentActivity.length === 0 ? (
              <EmptyState>No recent leads.</EmptyState>
            ) : (
              <ul class="space-y-2">
                {props.recentActivity.map((lead) => (
                  <li key={lead.id} class="flex items-center justify-between gap-2 p-2 rounded-box bg-base-200/40">
                    <div class="min-w-0">
                      <div class="font-medium truncate">{lead.address || lead.owner_name || 'Lead'}</div>
                      <div class="text-xs text-base-content/60">{lead.kanban_stage || 'New'} · {lead.owner_name || 'Unknown owner'}</div>
                    </div>
                    <Button size="xs" variant="ghost" onClick={() => navigate(`/leads/${lead.id}`)}>Open</Button>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>
      <div class="min-w-0">{props.rightColumnChildren}</div>
    </div>
  );
}

export function DashboardPerformancePresenter(props: DashboardPerformancePresenterProps) {
  const [, navigate] = useLocation();
  const { performance, isLoading, error } = props;

  if (!performance) {
    return (
      <div class="space-y-6">
        <PageHeader
          title="Dashboard"
          actions={
            <div class="flex flex-wrap items-end gap-2">
              <SelectInput
                aria-label="Dashboard period"
                class="select-sm w-40"
                value={props.period}
                onChange={(e: any) => props.setPeriod(e.currentTarget.value as PerformancePeriod)}
              >
                {PERIODS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
              </SelectInput>
              <Button size="sm" variant="ghost" onClick={props.refresh}>Refresh</Button>
            </div>
          }
        />
        {isLoading ? (
          <LoadingBlock />
        ) : error ? (
          <Alert variant="error">{error}</Alert>
        ) : (
          <EmptyState>No dashboard data available.</EmptyState>
        )}
        <DashboardAuxiliary {...props} />
      </div>
    );
  }

  const selfId = authState.value.profile?.id ?? '';
  const personal = performance.people.find((p) => p.operator_id === selfId) ?? performance.my_scorecard ?? null;
  const isManager = performance.scope.is_manager;
  const isAdmin = performance.scope.is_admin;
  const aggregate: MetricGroups = (isAdmin && performance.company?.metrics) || performance.team?.metrics || performance.aggregate.metrics;

  return (
    <div class="space-y-6">
      <PageHeader
        title="Dashboard"
        actions={
          <div class="flex flex-wrap items-end gap-2">
            <SelectInput
              aria-label="Dashboard period"
              class="select-sm w-40"
              value={props.period}
              onChange={(e: any) => props.setPeriod(e.currentTarget.value as PerformancePeriod)}
            >
              {PERIODS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            </SelectInput>
            <Button size="sm" variant="ghost" onClick={props.refresh}>Refresh</Button>
          </div>
        }
      />

      {error && <Alert variant="error">{error}</Alert>}

      <section class="space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 class="text-xl font-bold">My performance — {performance.period.label}</h2>
            {personal && (
              <p class="text-sm text-base-content/60">
                {personal.current_role_labels.join(' · ') || 'Unspecified role'}
              </p>
            )}
          </div>
          <Button size="sm" variant="primary" onClick={() => navigate('/analytics')}>Open Performance & Analytics</Button>
        </div>
        {personal && personal.metrics ? (
          <>
            <div class="grid grid-cols-2 md:grid-cols-4 gap-3">
              <SnapshotStat label="Valid call attempts" metric={personal.metrics.activity.valid_attempts} />
              <SnapshotStat label="Live contacts" metric={personal.metrics.activity.human_contacts} />
              <SnapshotStat label="Meaningful conversations" metric={personal.metrics.activity.meaningful_conversations} />
              <SnapshotStat label="Appointments booked" metric={personal.metrics.activity.appointments_booked} />
              <SnapshotStat label="Appointments completed" metric={personal.metrics.activity.appointments_completed} />
              <SnapshotStat label="Contracts secured" metric={personal.metrics.results.contracts_signed} />
              <SnapshotStat label="Assignments secured" metric={personal.metrics.results.assignments_secured} />
              <SnapshotStat label="Overdue commitments" metric={personal.metrics.workload.overdue_commitments_total} />
            </div>
            <div class="flex flex-wrap gap-2">
              {Object.values(personal.role_scorecards).slice(0, 3).map((role) => (
                <Badge key={role.role} variant={role.is_current ? 'primary' : 'outline'} size="sm">
                  {role.label}
                </Badge>
              ))}
            </div>
          </>
        ) : (
          <EmptyState>No personal scorecard found for your profile.</EmptyState>
        )}
      </section>

      {(isManager || isAdmin) && (
        <section class="space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h2 class="text-xl font-bold">{isAdmin ? 'Organization snapshot' : 'Team snapshot'}</h2>
            <Button size="sm" variant="ghost" onClick={() => navigate('/analytics')}>View team & role comparisons</Button>
          </div>
          <div class="grid grid-cols-2 md:grid-cols-4 gap-3">
            <SnapshotStat label="Valid call attempts" metric={aggregate.activity.valid_attempts} />
            <SnapshotStat label="Live contacts" metric={aggregate.activity.human_contacts} />
            <SnapshotStat label="Appointments booked" metric={aggregate.activity.appointments_booked} />
            <SnapshotStat label="Contracts secured" metric={aggregate.results.contracts_signed} />
            <SnapshotStat label="Assignments secured" metric={aggregate.results.assignments_secured} />
            <SnapshotStat label="Closed deals" metric={aggregate.results.deals_closed} />
            <SnapshotStat label="Actual assignment fees" metric={aggregate.results.actual_assignment_fee_cents} />
            <SnapshotStat label="Overdue commitments" metric={aggregate.workload.overdue_commitments_total} />
          </div>
        </section>
      )}

      <DashboardAuxiliary {...props} />
    </div>
  );
}
