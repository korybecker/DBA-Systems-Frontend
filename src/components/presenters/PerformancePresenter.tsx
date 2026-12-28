/**
 * frontend/src/components/presenters/PerformancePresenter.tsx
 *
 * Phase 4 cohesive Performance & Analytics UI. Role-aware tabs rendered from
 * the canonical metric registry response: personal scorecards, team grouped
 * by responsibility, company overview, acquisition/disposition funnels,
 * relationship development, campaign/source/market effectiveness, acquisition
 * cohorts, workload health and data quality. Every metric exposes its counts,
 * minimum-sample state and evidence basis; drilldowns show source evidence.
 */

import { useEffect, useMemo, useState } from 'preact/hooks';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardTitle,
  DataTable,
  EmptyState,
  FormField,
  LoadingBlock,
  Modal,
  PageHeader,
  SelectInput,
  TextInput,
} from '../ui';
import { formatCurrency, formatDateTimeShort } from '../../lib/format';
import { authState } from '../../lib/auth';
import type {
  CampaignRow,
  CampaignSourceRow,
  CampaignsResponse,
  CohortsResponse,
  DrilldownResponse,
  MarketRow,
  MetricGroup,
  MetricGroups,
  MetricValue,
  PerformancePerson,
  PerformancePeriod,
  PerformanceResponse,
  RoleScorecard,
} from '../../api/client';
import type { PerformanceTab, RegistryResponse } from '../../hooks/usePerformance';

const PERIOD_OPTIONS: { value: PerformancePeriod; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: 'this_week', label: 'This Week' },
  { value: 'this_month', label: 'This Month' },
  { value: 'last_month', label: 'Last Month' },
  { value: 'quarter', label: 'This Quarter' },
  { value: 'year', label: 'This Year' },
  { value: 'custom', label: 'Custom Range' },
];

const GROUP_LABELS: Record<string, string> = {
  activity: 'Activity',
  productivity: 'Productivity',
  conversion: 'Conversion',
  results: 'Results',
  dispositions: 'Dispositions',
  workload: 'Workload health',
  relationships: 'Relationship development',
  data_quality: 'Data quality',
};

const BASIS_LABELS: Record<string, string> = {
  recorded: 'Recorded',
  legacy_estimate: 'Legacy estimate',
  derived_legacy: 'Derived from history',
  explicit_role: 'Explicit role evidence',
};

const DRILL_METRICS = new Set([
  'valid_attempts', 'human_contacts', 'completed_outreach', 'meaningful_conversations',
  'call_meaningful_conversations', 'appointments_booked', 'appointments_completed',
  'appointments_conducted', 'appointments_no_show', 'appointments_canceled',
  'appointments_rescheduled', 'drafts_sent', 'offers_submitted', 'contracts_signed',
  'buyer_engagements', 'buyer_offers_made', 'buyer_qualifications', 'assignments_secured',
  'deals_closed', 'deal_fell_through', 'closings_coordinated', 'email_replies',
  'marketing_drafts_created', 'marketing_approvals', 'distributions_created',
  'relationships_established_new', 'relationships_progressed', 'relationships_reactivated',
  'relationship_meaningful_interactions', 'unworked_overdue_count',
  'worked_needs_decision_count', 'overdue_commitments_total', 'technical_failures',
  'pending_dispatches', 'inbound_calls_answered',
]);

function metricValueText(metric: MetricValue): string {
  if (!metric.available || metric.value === null || metric.value === undefined) return '—';
  if (metric.unit === 'rate') return `${(metric.value * 100).toFixed(1)}%`;
  if (metric.unit === 'currency') return formatCurrency(metric.value);
  if (metric.unit === 'seconds') {
    const total = Math.round(metric.value);
    const m = Math.floor(total / 60);
    return `${m}:${String(total % 60).padStart(2, '0')}`;
  }
  if (metric.unit === 'days' || metric.unit === 'business_days') {
    return `${metric.value.toFixed(1)}d`;
  }
  return new Intl.NumberFormat('en-US').format(metric.value);
}

function metricSubtext(metric: MetricValue): string {
  if (!metric.available) return metric.note || 'No eligible denominator in this period';
  if (metric.unit === 'rate') {
    const base = `${metric.numerator ?? 0} of ${metric.denominator ?? 0}`;
    if (metric.threshold) {
      return `${base} · min sample ${metric.threshold}`;
    }
    return base;
  }
  if (metric.unit === 'currency' && metric.value === 0) {
    return 'Recorded value';
  }
  return metric.description ? metric.description.slice(0, 92) : '';
}

function metricValue(group: MetricGroup | undefined, key: string): MetricValue | null {
  if (!group) return null;
  return group[key] ?? null;
}

function metricNumber(group: MetricGroup | undefined, key: string): number {
  const m = metricValue(group, key);
  if (!m || !m.available || m.value === null || m.value === undefined) return 0;
  return Number(m.value);
}

function MetricCard(props: {
  metric: MetricValue;
  onDrilldown?: (metric: MetricValue) => void;
  compact?: boolean;
}) {
  const { metric, onDrilldown, compact = false } = props;
  const clickable = Boolean(onDrilldown && DRILL_METRICS.has(metric.key) && metric.available);
  const content = (
    <>
      <div class="flex items-start justify-between gap-2">
        <span class="text-xs font-semibold text-base-content/70 leading-tight" title={metric.description}>
          {metric.label}
        </span>
        <div class="flex flex-wrap justify-end gap-1">
          {metric.basis === 'legacy_estimate' && <Badge variant="warning" size="xs">Legacy estimate</Badge>}
          {metric.unit === 'rate' && metric.available && metric.sufficient_sample === false && (
            <Badge variant="warning" size="xs">Insufficient sample</Badge>
          )}
        </div>
      </div>
      <div class={`${compact ? 'text-xl' : 'text-2xl'} font-bold mt-1`}>{metricValueText(metric)}</div>
      <div class="text-xs text-base-content/50 mt-1 break-words">{metricSubtext(metric)}</div>
    </>
  );
  if (clickable) {
    return (
      <button
        type="button"
        class="card bg-base-100 border border-base-300 shadow-sm p-3 text-left hover:border-primary transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
        onClick={() => onDrilldown?.(metric)}
        title="View evidence"
      >
        {content}
      </button>
    );
  }
  return (
    <div class="card bg-base-100 border border-base-300 p-3">
      {content}
    </div>
  );
}

function MetricGrid(props: {
  group: MetricGroup | undefined;
  onDrilldown?: (metric: MetricValue) => void;
  keys?: string[];
}) {
  const { group, onDrilldown, keys } = props;
  if (!group) return null;
  const entries = keys
    ? keys.map((k) => metricValue(group, k)).filter((m): m is MetricValue => Boolean(m))
    : Object.values(group).filter((m) => m.key !== 'buyer_human_contacts');
  if (entries.length === 0) return null;
  return (
    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
      {entries.map((m) => (
        <MetricCard key={m.key} metric={m} onDrilldown={onDrilldown} compact />
      ))}
    </div>
  );
}

function MetricSection(props: {
  title: string;
  description?: string;
  group: MetricGroup | undefined;
  onDrilldown?: (metric: MetricValue) => void;
  keys?: string[];
}) {
  return (
    <section class="space-y-3">
      <div>
        <h3 class="text-lg font-semibold">{props.title}</h3>
        {props.description && <p class="text-xs text-base-content/60">{props.description}</p>}
      </div>
      <MetricGrid group={props.group} onDrilldown={props.onDrilldown} keys={props.keys} />
    </section>
  );
}

function roleMetricGroups(role: RoleScorecard): { key: string; label: string; group: MetricGroup }[] {
  return Object.entries(role.metric_groups || {})
    .filter(([, group]) => group && Object.keys(group).length > 0)
    .map(([key, group]) => ({
      key,
      label: GROUP_LABELS[key] ?? key.replace(/_/g, ' '),
      group,
    }));
}

function RoleScorecards(props: {
  person: PerformancePerson;
  onDrilldown?: (metric: MetricValue) => void;
  compact?: boolean;
}) {
  const roles = useMemo(() => {
    const list = Object.values(props.person.role_scorecards || {});
    return list.sort((a, b) => Number(b.is_current) - Number(a.is_current));
  }, [props.person]);

  if (roles.length === 0) {
    return <p class="text-sm text-base-content/60">No role history recorded for this period.</p>;
  }
  return (
    <div class="space-y-4">
      {roles.map((role) => (
        <Card key={role.role} className={props.compact ? 'bg-base-100' : ''}>
          <CardBody class="gap-4">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base">{role.label}</CardTitle>
                <p class="text-xs text-base-content/50">
                  {role.is_current ? 'Current responsibility' : 'Role held during this period'} · metrics attributed to the role held when each activity occurred
                </p>
              </div>
              {!role.is_current && <Badge variant="outline" size="sm">Period role</Badge>}
            </div>
            {roleMetricGroups(role).map((section) => (
              <div key={section.key} class="space-y-2">
                <h4 class="text-sm font-semibold text-base-content/80">{section.label}</h4>
                <MetricGrid group={section.group} onDrilldown={props.onDrilldown} />
              </div>
            ))}
          </CardBody>
        </Card>
      ))}
    </div>
  );
}

function PersonSnapshot(props: { person: PerformancePerson; onDrilldown?: (metric: MetricValue) => void }) {
  const { person, onDrilldown } = props;
  const { metrics } = person;
  return (
    <div class="space-y-5">
      <Card>
        <CardBody class="gap-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-xl">{person.name}</CardTitle>
              <p class="text-sm text-base-content/60">
                {person.current_role_labels.join(' · ') || 'Unspecified role'}
                {!person.is_active && ' · inactive / departed'}
                {!person.role_history_coverage && ' · historical role not recorded'}
              </p>
            </div>
            <div class="flex flex-wrap gap-1">
              {person.current_role_labels.map((label) => <Badge key={label} variant="outline" size="sm">{label}</Badge>)}
            </div>
          </div>
          <MetricGrid
            group={metrics.results}
            onDrilldown={onDrilldown}
            keys={[
              'appointments_booked', 'appointments_completed', 'drafts_sent',
              'offers_submitted', 'contracts_signed', 'assignments_secured',
              'deals_closed', 'actual_assignment_fee_cents',
            ]}
          />
        </CardBody>
      </Card>
      <RoleScorecards person={person} onDrilldown={onDrilldown} />
    </div>
  );
}

function PeriodControls(props: {
  period: PerformancePeriod;
  setPeriod: (p: PerformancePeriod) => void;
  startDate: string;
  setStartDate: (v: string) => void;
  endDate: string;
  setEndDate: (v: string) => void;
  periodInfo?: PerformanceResponse['period'] | null;
}) {
  return (
    <div class="flex flex-wrap items-end gap-2">
      <FormField label="Reporting period" className="min-w-40">
        <SelectInput
          aria-label="Reporting period"
          data-testid="performance-period"
          value={props.period}
          onChange={(e) => props.setPeriod((e.currentTarget as HTMLSelectElement).value as PerformancePeriod)}
        >
          {PERIOD_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </SelectInput>
      </FormField>
      {props.period === 'custom' && (
        <>
          <FormField label="Start" className="min-w-36">
            <TextInput type="date" value={props.startDate} onInput={(e) => props.setStartDate((e.currentTarget as HTMLInputElement).value)} />
          </FormField>
          <FormField label="End" className="min-w-36">
            <TextInput type="date" value={props.endDate} onInput={(e) => props.setEndDate((e.currentTarget as HTMLInputElement).value)} />
          </FormField>
        </>
      )}
      {props.periodInfo && (
        <div class="text-xs text-base-content/50 pb-2">
          {props.periodInfo.start_date} – {props.periodInfo.end_date} · {props.periodInfo.timezone}
          {!props.periodInfo.is_complete && ' · in progress'}
        </div>
      )}
    </div>
  );
}

function AggregateSections(props: {
  metrics: MetricGroups;
  onDrilldown?: (metric: MetricValue) => void;
  sections?: (keyof MetricGroups)[];
}) {
  const sections = props.sections ?? ['activity', 'conversion', 'results', 'dispositions'];
  return (
    <div class="space-y-6">
      {sections.map((groupKey) => (
        <MetricSection
          key={groupKey}
          title={GROUP_LABELS[groupKey] ?? groupKey}
          group={props.metrics[groupKey]}
          onDrilldown={props.onDrilldown}
        />
      ))}
    </div>
  );
}

const ROLE_GROUP_ORDER: { key: string; label: string }[] = [
  { key: 'acquisitions_appointment_setter', label: 'Acquisitions Appointment Setters' },
  { key: 'full_cycle_acquisitions_representative', label: 'Full-Cycle Acquisitions Representatives' },
  { key: 'dispositions_representative', label: 'Dispositions Representatives' },
  { key: 'transaction_coordinator', label: 'Transaction Coordinators' },
  { key: 'administrator', label: 'Administration' },
  { key: 'unspecified', label: 'Unspecified role' },
];

function TeamView(props: {
  people: PerformancePerson[];
  onDrilldown: (metric: MetricValue, operatorId?: string) => void;
}) {
  const [selectedId, setSelectedId] = useState<string>('');
  const selected = props.people.find((p) => p.operator_id === selectedId) ?? null;

  const groups = useMemo(() => {
    const map = new Map<string, PerformancePerson[]>();
    for (const person of props.people) {
      const roles = person.current_roles.length > 0 ? person.current_roles : ['unspecified'];
      for (const role of roles) {
        const list = map.get(role) ?? [];
        list.push(person);
        map.set(role, list);
      }
    }
    return ROLE_GROUP_ORDER
      .map((g) => ({ ...g, people: map.get(g.key) ?? [] }))
      .filter((g) => g.people.length > 0);
  }, [props.people]);

  const summaryColumns = (
    <>
      <th class="min-w-44">Employee</th>
      <th class="text-right">Valid attempts</th>
      <th class="text-right">Human contacts</th>
      <th class="text-right">Meaningful</th>
      <th class="text-right">Appts booked</th>
      <th class="text-right">Appts completed</th>
      <th class="text-right">Contracts</th>
      <th class="text-right">Assignments</th>
      <th class="text-right">Closed</th>
      <th class="text-right">Overdue commitments</th>
      <th />
    </>
  );

  return (
    <div class="space-y-6">
      <Alert variant="info">
        Employees are grouped by responsibility so comparable work is compared. For employees whose responsibility changed during the period, open their role cards to see metrics attributed to the role held when each activity occurred.
      </Alert>
      {groups.map((group) => (
        <section key={group.key} class="space-y-2">
          <h3 class="text-lg font-semibold">{group.label}</h3>
          <DataTable framed head={summaryColumns} testId={`team-table-${group.key}`}>
            {group.people.map((person) => {
              const a = person.metrics.activity;
              const r = person.metrics.results;
              const w = person.metrics.workload;
              return (
                <tr key={person.operator_id} class={selectedId === person.operator_id ? 'bg-base-200' : ''}>
                  <td>
                    <div class="font-semibold">
                      {person.name}
                      {!person.is_active && <span class="text-xs text-base-content/50 font-normal"> (inactive)</span>}
                    </div>
                    <div class="text-xs text-base-content/50">{person.current_role_labels.join(' · ')}</div>
                  </td>
                  <td class="text-right">
                    {(() => {
                      const m = metricValue(a, 'valid_attempts');
                      return m ? metricValueText(m) : '—';
                    })()}
                  </td>
                  <td class="text-right">{metricNumber(a, 'human_contacts')}</td>
                  <td class="text-right">{metricNumber(a, 'meaningful_conversations')}</td>
                  <td class="text-right">{metricNumber(a, 'appointments_booked')}</td>
                  <td class="text-right">{metricNumber(a, 'appointments_completed')}</td>
                  <td class="text-right">{metricNumber(r, 'contracts_signed')}</td>
                  <td class="text-right">{metricNumber(r, 'assignments_secured')}</td>
                  <td class="text-right">{metricNumber(r, 'deals_closed')}</td>
                  <td class="text-right">{metricNumber(w, 'overdue_commitments_total')}</td>
                  <td class="text-right">
                    <Button size="xs" variant="ghost" onClick={() => setSelectedId(selectedId === person.operator_id ? '' : person.operator_id)}>
                      {selectedId === person.operator_id ? 'Hide' : 'Role cards'}
                    </Button>
                  </td>
                </tr>
              );
            })}
          </DataTable>
        </section>
      ))}
      {selected && (
        <section class="space-y-3">
          <div class="flex items-center justify-between">
            <h3 class="text-lg font-semibold">Role scorecards — {selected.name}</h3>
            <Button size="xs" variant="ghost" onClick={() => setSelectedId('')}>Close</Button>
          </div>
          <RoleScorecards person={selected} onDrilldown={(m) => props.onDrilldown(m, selected.operator_id)} />
        </section>
      )}
    </div>
  );
}

function FunnelStep(props: {
  label: string;
  value: number;
  previous?: number;
  onDrilldown?: () => void;
}) {
  const rate = props.previous && props.previous > 0 ? props.value / props.previous : null;
  return (
    <div class="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border border-base-300 rounded-box bg-base-100">
      <button
        type="button"
        class={`text-left font-medium ${props.onDrilldown ? 'hover:text-primary' : ''}`}
        onClick={props.onDrilldown}
        disabled={!props.onDrilldown}
      >
        {props.label}
      </button>
      <div class="flex items-center gap-3 text-sm">
        <span class="font-semibold">{new Intl.NumberFormat('en-US').format(props.value)}</span>
        {rate !== null && <Badge variant="outline" size="sm">{(rate * 100).toFixed(1)}% of previous</Badge>}
      </div>
    </div>
  );
}

function AcquisitionFunnel(props: { metrics: MetricGroups; onDrilldown: (m: MetricValue) => void }) {
  const a = props.metrics.activity;
  const r = props.metrics.results;
  const steps = [
    { key: 'valid_attempts', group: a, label: 'Valid outbound attempts' },
    { key: 'human_contacts', group: a, label: 'Human contacts' },
    { key: 'meaningful_conversations', group: a, label: 'Meaningful conversations' },
    { key: 'appointments_booked', group: a, label: 'Appointments booked' },
    { key: 'appointments_completed', group: a, label: 'Appointments completed' },
    { key: 'drafts_sent', group: a, label: 'Offer drafts sent' },
    { key: 'offers_submitted', group: a, label: 'Offers submitted' },
    { key: 'contracts_signed', group: r, label: 'Acquisition contracts secured' },
    { key: 'assignments_secured', group: r, label: 'Assignment agreements secured' },
    { key: 'deals_closed', group: r, label: 'Deals closed' },
  ];
  return (
    <div class="space-y-6">
      <section class="space-y-2">
        <h3 class="text-lg font-semibold">Acquisition-to-disposition funnel</h3>
        <p class="text-xs text-base-content/60">Period activity/results (event dates in the selected period). Rates are adjacent-step ratios; cohort conversion is on the Cohorts tab.</p>
        <div class="space-y-2">
          {steps.map((step, index) => {
            const m = metricValue(step.group, step.key);
            const value = metricNumber(step.group, step.key);
            return (
              <FunnelStep
                key={step.key}
                label={step.label}
                value={value}
                previous={index > 0 ? metricNumber(steps[index - 1].group, steps[index - 1].key) : undefined}
                onDrilldown={m && DRILL_METRICS.has(m.key) ? () => props.onDrilldown(m) : undefined}
              />
            );
          })}
        </div>
      </section>
      <MetricSection title="Conversion rates" group={props.metrics.conversion} onDrilldown={props.onDrilldown} />
    </div>
  );
}

function DispositionsView(props: { metrics: MetricGroups; onDrilldown: (m: MetricValue) => void }) {
  return (
    <div class="space-y-6">
      <Alert variant="info">
        A signed assignment agreement is a disposition milestone; only a completed closing is a closed deal. Purchase price is acquisition contract value, not revenue. Unknown financial inputs remain unknown.
      </Alert>
      <MetricSection title="Dispositions funnel" group={props.metrics.dispositions} onDrilldown={props.onDrilldown} />
      <MetricSection title="Financial results" group={props.metrics.results} onDrilldown={props.onDrilldown} keys={[
        'actual_assignment_fee_cents', 'expected_assignment_fee_cents',
        'buyer_assignment_price_cents', 'funds_received_cents',
        'outstanding_receivables_cents', 'deal_gross_profit_cents',
        'avg_days_contract_to_assignment', 'avg_days_contract_to_close',
      ]} />
      <MetricSection title="Conversion" group={props.metrics.conversion} onDrilldown={props.onDrilldown} keys={[
        'buyer_qualification_rate', 'offer_to_assignment_rate', 'assignment_to_close_rate',
      ]} />
    </div>
  );
}

function RelationshipsView(props: { data: PerformanceResponse; onDrilldown: (m: MetricValue, operatorId?: string) => void }) {
  const agg = props.data.team?.metrics ?? props.data.aggregate.metrics;
  return (
    <div class="space-y-6">
      <MetricSection title="Organization / team relationship development" group={agg.relationships} onDrilldown={props.onDrilldown} />
      <DataTable framed head={<><th>Employee</th><th class="text-right">New established</th><th class="text-right">Nurture → Active</th><th class="text-right">Reactivated</th><th class="text-right">Meaningful interactions</th><th class="text-right">Recent meaningful</th><th class="text-right">Overdue check-ins</th><th class="text-right">Check-in adherence</th></>}>
        {props.data.people.map((p) => {
          const rel = p.metrics.relationships;
          const adm = metricValue(rel, 'relationship_checkin_adherence_rate');
          return (
            <tr key={p.operator_id}>
              <td class="font-medium">{p.name}{!p.is_active && <span class="text-xs text-base-content/50"> (inactive)</span>}</td>
              <td class="text-right">{metricNumber(rel, 'relationships_established_new')}</td>
              <td class="text-right">{metricNumber(rel, 'relationships_progressed')}</td>
              <td class="text-right">{metricNumber(rel, 'relationships_reactivated')}</td>
              <td class="text-right">{metricNumber(rel, 'relationship_meaningful_interactions')}</td>
              <td class="text-right">{metricNumber(rel, 'relationships_recent_meaningful')}</td>
              <td class="text-right">{metricNumber(p.metrics.workload, 'overdue_relationship_maintenance')}</td>
              <td class="text-right">{adm ? metricValueText(adm) : '—'}</td>
            </tr>
          );
        })}
      </DataTable>
      <p class="text-xs text-base-content/60">Relationship maintenance uses the existing configurable check-in schedules. Ownership is operational context for maintenance responsibility; development credit goes to the employee who performed the status change or interaction.</p>
    </div>
  );
}

function WorkloadView(props: { data: PerformanceResponse }) {
  return (
    <div class="space-y-5">
      <Alert variant="info">
        These indicators are visibility tools for coaching and management. They never trigger automatic reassignment or punitive queues. Parked follow-ups and restricted/blocked contacts are excluded from neglect indicators; legacy estimated allocation dates are excluded from SLA aging.
      </Alert>
      <DataTable framed head={<><th>Employee</th><th class="text-right">Active assigned</th><th class="text-right">Unworked past threshold</th><th class="text-right">Oldest unworked</th><th class="text-right">Worked · needs decision</th><th class="text-right">Overdue commitments</th><th class="text-right">Overdue events</th><th class="text-right">SMS responses overdue</th><th class="text-right">SMS commitments overdue</th><th class="text-right">Parked due</th><th class="text-right">Overdue check-ins</th></>}>
        {props.data.people.map((p) => {
          const w = p.metrics.workload;
          return (
            <tr key={p.operator_id}>
              <td class="font-medium">{p.name}{!p.is_active && <span class="text-xs text-base-content/50"> (inactive)</span>}</td>
              <td class="text-right">{metricNumber(w, 'active_assigned_contacts')}</td>
              <td class="text-right">{metricNumber(w, 'unworked_overdue_count')}</td>
              <td class="text-right">{metricNumber(w, 'oldest_unworked_business_days')}</td>
              <td class="text-right">{metricNumber(w, 'worked_needs_decision_count')}</td>
              <td class="text-right">{metricNumber(w, 'overdue_commitments_total')}</td>
              <td class="text-right">{metricNumber(w, 'overdue_events')}</td>
              <td class="text-right">{metricNumber(w, 'overdue_sms_responses')}</td>
              <td class="text-right">{metricNumber(w, 'overdue_sms_commitments')}</td>
              <td class="text-right">{metricNumber(w, 'parked_due_count')}</td>
              <td class="text-right">{metricNumber(w, 'overdue_relationship_maintenance')}</td>
            </tr>
          );
        })}
      </DataTable>
      <p class="text-xs text-base-content/60">
        Thresholds: unworked allocations flagged after {props.data.settings.workload_thresholds.unworked_business_days} business days; worked contacts needing a decision after {props.data.settings.workload_thresholds.worked_decision_business_days} business days. Deadlines for events, callbacks, SMS responses and parked follow-ups come from the authoritative Phase 3 work/commitment services.
      </p>
    </div>
  );
}

function DataQualityView(props: {
  data: PerformanceResponse;
  isAdmin: boolean;
  onDrilldown: (m: MetricValue) => void;
  onSaveSettings: (payload: {
    timezone?: string;
    ranking_thresholds?: Record<string, number>;
    workload_thresholds?: Record<string, number>;
    cohort_windows?: number[];
  }) => Promise<void>;
  settingsSaving: boolean;
}) {
  const { data } = props;
  const settings = data.settings;
  const [timezone, setTimezone] = useState(settings.timezone);
  const [validAttempts, setValidAttempts] = useState(String(settings.ranking_thresholds.valid_attempts ?? 20));
  const [humanContacts, setHumanContacts] = useState(String(settings.ranking_thresholds.human_contacts ?? 20));
  const [meaningful, setMeaningful] = useState(String(settings.ranking_thresholds.meaningful_conversations ?? 20));
  const [appointments, setAppointments] = useState(String(settings.ranking_thresholds.eligible_appointments ?? 10));
  const [offers, setOffers] = useState(String(settings.ranking_thresholds.eligible_offers ?? 5));
  const [unworkedDays, setUnworkedDays] = useState(String(settings.workload_thresholds.unworked_business_days ?? 2));
  const [decisionDays, setDecisionDays] = useState(String(settings.workload_thresholds.worked_decision_business_days ?? 3));
  const [windows, setWindows] = useState((settings.cohort_windows ?? [30, 60, 90]).join(', '));

  useEffect(() => {
    setTimezone(settings.timezone);
    setValidAttempts(String(settings.ranking_thresholds.valid_attempts ?? 20));
    setHumanContacts(String(settings.ranking_thresholds.human_contacts ?? 20));
    setMeaningful(String(settings.ranking_thresholds.meaningful_conversations ?? 20));
    setAppointments(String(settings.ranking_thresholds.eligible_appointments ?? 10));
    setOffers(String(settings.ranking_thresholds.eligible_offers ?? 5));
    setUnworkedDays(String(settings.workload_thresholds.unworked_business_days ?? 2));
    setDecisionDays(String(settings.workload_thresholds.worked_decision_business_days ?? 3));
    setWindows((settings.cohort_windows ?? [30, 60, 90]).join(', '));
  }, [settings]);

  const handleSave = () => {
    props.onSaveSettings({
      timezone,
      ranking_thresholds: {
        valid_attempts: Number(validAttempts),
        human_contacts: Number(humanContacts),
        meaningful_conversations: Number(meaningful),
        eligible_appointments: Number(appointments),
        eligible_offers: Number(offers),
      },
      workload_thresholds: {
        unworked_business_days: Number(unworkedDays),
        worked_decision_business_days: Number(decisionDays),
      },
      cohort_windows: windows.split(',').map((v) => Number(v.trim())).filter((n) => Number.isFinite(n) && n > 0),
    });
  };

  return (
    <div class="space-y-6">
      <MetricSection title="Data completeness & basis" group={data.data_quality.metrics} onDrilldown={props.onDrilldown} />
      <Card>
        <CardBody class="gap-2">
          <CardTitle className="text-base">Historical & basis notes</CardTitle>
          <ul class="list-disc pl-5 text-sm text-base-content/70 space-y-1">
            {data.data_quality.notes.map((note) => <li key={note}>{note}</li>)}
            <li>Legacy estimates are separately labelled and never used for structured rankings.</li>
            <li>Unattributed calls in this scope: {data.unattributed.calls ?? 0}. Contacts missing source: {data.unattributed.contacts_missing_source ?? 0}.</li>
          </ul>
        </CardBody>
      </Card>
      {props.isAdmin && (
        <Card>
          <CardBody class="gap-3">
            <CardTitle className="text-base">Performance settings (administrator)</CardTitle>
            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              <FormField label="Reporting timezone">
                <TextInput value={timezone} onInput={(e) => setTimezone((e.currentTarget as HTMLInputElement).value)} />
              </FormField>
              <FormField label="Min valid attempts (contact rate)">
                <TextInput type="number" min="1" value={validAttempts} onInput={(e) => setValidAttempts((e.currentTarget as HTMLInputElement).value)} />
              </FormField>
              <FormField label="Min human contacts (meaningful rate)">
                <TextInput type="number" min="1" value={humanContacts} onInput={(e) => setHumanContacts((e.currentTarget as HTMLInputElement).value)} />
              </FormField>
              <FormField label="Min meaningful conversations (booking rate)">
                <TextInput type="number" min="1" value={meaningful} onInput={(e) => setMeaningful((e.currentTarget as HTMLInputElement).value)} />
              </FormField>
              <FormField label="Min eligible appointments (attendance)">
                <TextInput type="number" min="1" value={appointments} onInput={(e) => setAppointments((e.currentTarget as HTMLInputElement).value)} />
              </FormField>
              <FormField label="Min eligible offers (offer → contract)">
                <TextInput type="number" min="1" value={offers} onInput={(e) => setOffers((e.currentTarget as HTMLInputElement).value)} />
              </FormField>
              <FormField label="Unworked allocation threshold (business days)">
                <TextInput type="number" min="0" value={unworkedDays} onInput={(e) => setUnworkedDays((e.currentTarget as HTMLInputElement).value)} />
              </FormField>
              <FormField label="Worked contact decision threshold (business days)">
                <TextInput type="number" min="0" value={decisionDays} onInput={(e) => setDecisionDays((e.currentTarget as HTMLInputElement).value)} />
              </FormField>
              <FormField label="Cohort windows (days, comma-separated)">
                <TextInput value={windows} onInput={(e) => setWindows((e.currentTarget as HTMLInputElement).value)} />
              </FormField>
            </div>
            <div>
              <Button size="sm" variant="primary" onClick={handleSave} disabled={props.settingsSaving}>
                {props.settingsSaving ? 'Saving…' : 'Save settings'}
              </Button>
            </div>
          </CardBody>
        </Card>
      )}
    </div>
  );
}

function CampaignsView(props: {
  campaigns: CampaignsResponse | null;
  loading: boolean;
  domain: string;
  setDomain: (d: 'all' | 'lead' | 'agent' | 'buyer') => void;
}) {
  if (props.loading && !props.campaigns) return <LoadingBlock />;
  if (!props.campaigns) return <EmptyState>Campaign effectiveness is unavailable for this period.</EmptyState>;
  const c = props.campaigns;
  return (
    <div class="space-y-6">
      <div class="flex flex-wrap items-end justify-between gap-3">
        <div class="grid grid-cols-2 md:grid-cols-4 gap-3 w-full max-w-3xl">
          <div class="stat bg-base-100 border border-base-300 rounded-box p-3"><div class="stat-title text-xs">Cohort contacts</div><div class="stat-value text-xl">{c.summary.contacts}</div></div>
          <div class="stat bg-base-100 border border-base-300 rounded-box p-3"><div class="stat-title text-xs">Worked</div><div class="stat-value text-xl">{c.summary.worked}</div></div>
          <div class="stat bg-base-100 border border-base-300 rounded-box p-3"><div class="stat-title text-xs">Contracts</div><div class="stat-value text-xl">{c.summary.contracts_signed}</div></div>
          <div class="stat bg-base-100 border border-base-300 rounded-box p-3"><div class="stat-title text-xs">Sourcing exposures</div><div class="stat-value text-xl">{c.summary.sourcing_exposures}</div></div>
        </div>
        <FormField label="Domain">
          <SelectInput value={props.domain} onChange={(e) => props.setDomain((e.currentTarget as HTMLSelectElement).value as 'all' | 'lead' | 'agent' | 'buyer')}>
            <option value="all">All domains</option>
            <option value="lead">Seller leads / property</option>
            <option value="agent">Agents</option>
            <option value="buyer">Buyers</option>
          </SelectInput>
        </FormField>
      </div>
      <ul class="list-disc pl-5 text-xs text-base-content/60 space-y-1">
        {c.notes.map((note) => <li key={note}>{note}</li>)}
      </ul>
      <section class="space-y-2">
        <h3 class="text-lg font-semibold">Original acquisition sources</h3>
        <DataTable framed head={<><th>Source</th><th class="text-right">Contacts</th><th class="text-right">Worked</th><th class="text-right">Worked rate</th><th class="text-right">Human contacted</th><th class="text-right">Qualified buyers</th><th class="text-right">Contracts</th><th class="text-right">Assignments</th><th class="text-right">Closed</th><th>Raw labels preserved</th></>}>
          {c.sources.map((s: CampaignSourceRow) => (
            <tr key={s.source}>
              <td class="font-medium">{s.source}{!s.normalized && <span class="text-xs text-base-content/50"> (raw / unmatched)</span>}</td>
              <td class="text-right">{s.contacts}</td>
              <td class="text-right">{s.worked}</td>
              <td class="text-right">{s.worked_rate === null ? '—' : `${(s.worked_rate * 100).toFixed(1)}%`}</td>
              <td class="text-right">{s.human_contacted}</td>
              <td class="text-right">{s.buyers_qualified}</td>
              <td class="text-right">{s.contracts_signed}</td>
              <td class="text-right">{s.assignments_secured}</td>
              <td class="text-right">{s.deals_closed}</td>
              <td class="text-xs text-base-content/60 max-w-xs break-words">{s.raw_labels.join(', ')}</td>
            </tr>
          ))}
        </DataTable>
      </section>
      <section class="space-y-2">
        <h3 class="text-lg font-semibold">Original acquisition campaigns</h3>
        <DataTable framed head={<><th>Campaign</th><th>Channel</th><th>Campaign market</th><th class="text-right">Cohort contacts</th><th class="text-right">Import rows</th><th class="text-right">Created</th><th class="text-right">Matched existing</th><th class="text-right">Duplicates</th><th class="text-right">Allocated</th><th class="text-right">Worked</th><th class="text-right">Relationships</th><th class="text-right">Restricted</th><th class="text-right">Contracts</th><th class="text-right">Exposures</th></>}>
          {c.campaigns.map((camp: CampaignRow) => (
            <tr key={camp.campaign_id ?? 'unattributed'}>
              <td class="font-medium">{camp.campaign_name}</td>
              <td>{camp.source_channel || '—'}</td>
              <td>{camp.campaign_market}</td>
              <td class="text-right">{camp.contacts}</td>
              <td class="text-right">{camp.imported_rows_received}</td>
              <td class="text-right">{camp.imported_created}</td>
              <td class="text-right">{camp.matched_existing}</td>
              <td class="text-right">{camp.duplicates}</td>
              <td class="text-right">{camp.allocated}</td>
              <td class="text-right">{camp.worked}</td>
              <td class="text-right">{camp.relationships}</td>
              <td class="text-right">{camp.restricted}</td>
              <td class="text-right">{camp.contracts_signed}</td>
              <td class="text-right">{camp.sourcing_exposures}</td>
            </tr>
          ))}
        </DataTable>
      </section>
      <section class="space-y-2">
        <h3 class="text-lg font-semibold">Market dimensions</h3>
        <p class="text-xs text-base-content/60">Non-additive: buyers may appear in multiple purchasing markets; organization totals are deduplicated. Campaign market, property market, agent service market and buyer purchasing markets are distinct.</p>
        <DataTable framed head={<><th>Dimension</th><th>Market</th><th class="text-right">Contacts</th><th class="text-right">Leads</th><th class="text-right">Agents</th><th class="text-right">Buyers</th><th class="text-right">Worked</th><th class="text-right">Relationships</th><th class="text-right">Contracts</th></>}>
          {c.markets.map((m: MarketRow) => (
            <tr key={`${m.dimension}-${m.market}`}>
              <td class="capitalize">{m.dimension.replace(/_/g, ' ')}{m.non_additive && <span class="text-xs text-base-content/50"> · non-additive</span>}</td>
              <td class="font-medium">{m.market}</td>
              <td class="text-right">{m.contacts}</td>
              <td class="text-right">{m.leads}</td>
              <td class="text-right">{m.agents}</td>
              <td class="text-right">{m.buyers}</td>
              <td class="text-right">{m.worked}</td>
              <td class="text-right">{m.relationships}</td>
              <td class="text-right">{m.contracts_signed}</td>
            </tr>
          ))}
        </DataTable>
      </section>
    </div>
  );
}

function CohortsView(props: {
  cohorts: CohortsResponse | null;
  loading: boolean;
  windowDays: number;
  setWindowDays: (n: number) => void;
}) {
  if (props.loading && !props.cohorts) return <LoadingBlock />;
  if (!props.cohorts) return <EmptyState>Acquisition cohort effectiveness is unavailable for this period.</EmptyState>;
  const c = props.cohorts;
  const windows = c.allowed_windows ?? [30, 60, 90];
  return (
    <div class="space-y-6">
      <div class="flex flex-wrap items-end justify-between gap-3">
        <div class="space-y-1">
          <div class="flex items-center gap-2">
            <h3 class="text-lg font-semibold">Acquisition cohort — {c.cohort_start_date} to {c.cohort_end_date}</h3>
            <Badge variant={c.matured ? 'success' : 'warning'} size="sm">{c.matured ? 'Matured window' : 'Immature cohort'}</Badge>
          </div>
          <p class="text-xs text-base-content/60">Observation window {c.window_days} days ends {c.observe_until.slice(0, 10)}. {c.pending_outcomes}</p>
        </div>
        <FormField label="Observation window">
          <SelectInput value={String(props.windowDays)} onChange={(e) => props.setWindowDays(Number((e.currentTarget as HTMLSelectElement).value))}>
            {windows.map((w) => <option key={w} value={String(w)}>{w} days{w === c.window_days ? ' (current)' : ''}</option>)}
          </SelectInput>
        </FormField>
      </div>
      <div class="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div class="stat bg-base-100 border border-base-300 rounded-box p-3"><div class="stat-title text-xs">Cohort acquired</div><div class="stat-value text-xl">{c.totals.acquired}</div></div>
        <div class="stat bg-base-100 border border-base-300 rounded-box p-3"><div class="stat-title text-xs">Fully observed contacts</div><div class="stat-value text-xl">{c.totals.matured_contacts}</div></div>
        <div class="stat bg-base-100 border border-base-300 rounded-box p-3"><div class="stat-title text-xs">Immature contacts</div><div class="stat-value text-xl">{c.totals.immature_contacts}</div></div>
        <div class="stat bg-base-100 border border-base-300 rounded-box p-3"><div class="stat-title text-xs">Observation window</div><div class="stat-value text-xl">{c.window_days}d</div></div>
      </div>
      {Object.values(c.domains).map((block) => (
        <section key={block.domain} class="space-y-2">
          <h4 class="font-semibold capitalize">{block.domain} cohort — {block.acquired} acquired · {block.matured_contacts} fully observed · {block.immature_contacts} immature</h4>
          <DataTable framed head={<><th>Milestone</th><th class="text-right">Reached</th><th class="text-right">Rate (domain cohort)</th><th class="text-right">Pending / not yet</th></>}>
            {Object.entries(block.milestones).map(([key, raw]) => {
              const reached = Number(raw ?? 0);
              const rate = block.rates[key];
              const pending = block.pending[key] ?? 0;
              return (
                <tr key={key}>
                  <td class="capitalize">{key.replace(/_/g, ' ')}</td>
                  <td class="text-right">{reached}</td>
                  <td class="text-right">{rate === null || rate === undefined ? '—' : `${(rate * 100).toFixed(1)}%`}</td>
                  <td class="text-right">{pending}</td>
                </tr>
              );
            })}
          </DataTable>
        </section>
      ))}
      <ul class="list-disc pl-5 text-xs text-base-content/60 space-y-1">
        {c.notes.map((note) => <li key={note}>{note}</li>)}
      </ul>
    </div>
  );
}

function DrilldownModal(props: {
  drilldown: DrilldownResponse | null;
  loading: boolean;
  onClose: () => void;
}) {
  if (!props.drilldown && !props.loading) return null;
  const d = props.drilldown;
  return (
    <Modal
      open={Boolean(props.drilldown || props.loading)}
      onClose={props.onClose}
      title={d ? `${d.label} — evidence` : 'Loading evidence…'}
      maxWidth="3xl"
      testId="performance-drilldown-modal"
    >
      {props.loading ? (
        <LoadingBlock />
      ) : d ? (
        <div class="space-y-3">
          <p class="text-sm text-base-content/70">{d.description}</p>
          <div class="flex items-center gap-2 text-xs text-base-content/60">
            <Badge variant="outline" size="sm">{BASIS_LABELS[d.basis] ?? d.basis}</Badge>
            <span>{d.period.start_date} – {d.period.end_date} · {d.total} evidence rows</span>
          </div>
          {d.items.length === 0 ? (
            <EmptyState>No matching evidence was recorded in the selected scope and period.</EmptyState>
          ) : (
            <div class="max-h-[60vh] overflow-auto">
              <DataTable framed head={<><th>When</th><th>Employee</th><th>Contact / deal</th><th>Evidence</th><th>Basis</th></>}>
                {d.items.map((item, idx) => (
                  <tr key={`${item.source_type}-${item.source_id}-${idx}`}>
                    <td class="whitespace-nowrap text-xs">{item.occurred_at ? formatDateTimeShort(item.occurred_at) : '—'}</td>
                    <td class="text-sm">{item.employee_name || 'Unattributed'}</td>
                    <td class="text-xs">
                      <div class="capitalize">{item.entity_type || '—'}</div>
                      <div class="text-base-content/50 break-all">{item.entity_id || '—'}</div>
                    </td>
                    <td class="text-sm">{item.label || 'Recorded evidence'}</td>
                    <td class="text-xs">{BASIS_LABELS[item.basis || 'recorded'] ?? item.basis ?? 'Recorded'}</td>
                  </tr>
                ))}
              </DataTable>
            </div>
          )}
        </div>
      ) : null}
    </Modal>
  );
}

export interface PerformancePresenterProps {
  isAdmin: boolean;
  isManager: boolean;
  role: string;
  period: PerformancePeriod;
  setPeriod: (p: PerformancePeriod) => void;
  startDate: string;
  setStartDate: (v: string) => void;
  endDate: string;
  setEndDate: (v: string) => void;
  selectedOperatorId: string;
  setSelectedOperatorId: (v: string) => void;
  tab: PerformanceTab;
  setTab: (t: PerformanceTab) => void;
  data: PerformanceResponse | null;
  registry: RegistryResponse | null;
  campaigns: CampaignsResponse | null;
  cohorts: CohortsResponse | null;
  cohortWindow: number;
  setCohortWindow: (n: number) => void;
  campaignDomain: 'all' | 'lead' | 'agent' | 'buyer';
  setCampaignDomain: (d: 'all' | 'lead' | 'agent' | 'buyer') => void;
  drilldown: DrilldownResponse | null;
  drilldownLoading: boolean;
  openDrilldown: (metric: MetricValue, operatorId?: string) => void;
  closeDrilldown: () => void;
  saveSettings: (payload: {
    timezone?: string;
    ranking_thresholds?: Record<string, number>;
    workload_thresholds?: Record<string, number>;
    cohort_windows?: number[];
  }) => Promise<void>;
  settingsSaving: boolean;
  error: string | null;
  isLoading: boolean;
  loadingSecondary: boolean;
  refresh: () => void;
}

export function PerformancePresenter(props: PerformancePresenterProps) {
  const { data, isAdmin, isManager } = props;
  const selfId = authState.value.profile?.id ?? '';

  const tabs = useMemo((): { key: PerformanceTab; label: string }[] => {
    const list: { key: PerformanceTab; label: string }[] = [{ key: 'personal', label: 'Personal' }];
    if (isManager || isAdmin) list.push({ key: 'team', label: 'Team' });
    if (isAdmin) list.push({ key: 'company', label: 'Company' });
    if (isManager || isAdmin) {
      list.push({ key: 'acquisition', label: 'Acquisition funnel' });
      list.push({ key: 'dispositions', label: 'Dispositions' });
      list.push({ key: 'relationships', label: 'Relationships' });
    }
    if (isAdmin) {
      list.push({ key: 'campaigns', label: 'Campaigns & markets' });
      list.push({ key: 'cohorts', label: 'Cohort effectiveness' });
    }
    list.push({ key: 'workload', label: 'Workload health' });
    if (isManager || isAdmin) list.push({ key: 'data_quality', label: 'Data quality' });
    return list;
  }, [isAdmin, isManager]);

  useEffect(() => {
    if (!tabs.some((t) => t.key === props.tab)) {
      props.setTab('personal');
    }
  }, [tabs, props.tab]);

  if (props.isLoading && !data) return <LoadingBlock />;
  if (props.error && !data) return <Alert variant="error">{props.error}</Alert>;
  if (!data) return <EmptyState>No performance response was returned for this scope.</EmptyState>;

  const personal = data.my_scorecard
    ?? data.people.find((p) => p.operator_id === selfId)
    ?? data.people[0]
    ?? null;
  const aggregateMetrics = (isAdmin && data.company?.metrics) || data.team?.metrics || data.aggregate.metrics;

  const handleDrilldown = (metric: MetricValue, operatorId?: string) => props.openDrilldown(metric, operatorId);

  return (
    <div class="space-y-6">
      <PageHeader
        title="Performance & Analytics"
        actions={
          <div class="flex flex-wrap items-end gap-2">
            <PeriodControls
              period={props.period}
              setPeriod={props.setPeriod}
              startDate={props.startDate}
              setStartDate={props.setStartDate}
              endDate={props.endDate}
              setEndDate={props.setEndDate}
              periodInfo={data.period}
            />
            <Button size="sm" variant="ghost" onClick={props.refresh}>Refresh</Button>
          </div>
        }
      />

      {props.error && <Alert variant="error">{props.error}</Alert>}

      <div class="flex flex-wrap gap-1 border-b border-base-300 pb-2">
        {tabs.map((t) => (
          <Button
            key={t.key}
            size="sm"
            variant={props.tab === t.key ? 'primary' : 'ghost'}
            onClick={() => props.setTab(t.key)}
            data-testid={`performance-tab-${t.key}`}
          >
            {t.label}
          </Button>
        ))}
      </div>

      {props.tab === 'personal' && (
        personal
          ? <PersonSnapshot person={personal} onDrilldown={handleDrilldown} />
          : <EmptyState>No performance record was found for your employee profile.</EmptyState>
      )}

      {props.tab === 'team' && (isManager || isAdmin) && (
        <TeamView people={data.people} onDrilldown={handleDrilldown} />
      )}

      {props.tab === 'company' && isAdmin && (
        <div class="space-y-6">
          <div class="grid grid-cols-2 md:grid-cols-5 gap-3">
            <div class="stat bg-base-100 border border-base-300 rounded-box p-3"><div class="stat-title text-xs">Visible employees</div><div class="stat-value text-xl">{data.people.length}</div></div>
            <div class="stat bg-base-100 border border-base-300 rounded-box p-3"><div class="stat-title text-xs">Valid attempts</div><div class="stat-value text-xl">{metricNumber(data.aggregate.metrics.activity, 'valid_attempts')}</div></div>
            <div class="stat bg-base-100 border border-base-300 rounded-box p-3"><div class="stat-title text-xs">Contracts secured</div><div class="stat-value text-xl">{metricNumber(data.aggregate.metrics.results, 'contracts_signed')}</div></div>
            <div class="stat bg-base-100 border border-base-300 rounded-box p-3"><div class="stat-title text-xs">Assignments secured</div><div class="stat-value text-xl">{metricNumber(data.aggregate.metrics.results, 'assignments_secured')}</div></div>
            <div class="stat bg-base-100 border border-base-300 rounded-box p-3"><div class="stat-title text-xs">Closed deals</div><div class="stat-value text-xl">{metricNumber(data.aggregate.metrics.results, 'deals_closed')}</div></div>
          </div>
          <AggregateSections metrics={data.aggregate.metrics} onDrilldown={handleDrilldown} />
        </div>
      )}

      {props.tab === 'acquisition' && (isManager || isAdmin) && (
        <AcquisitionFunnel metrics={aggregateMetrics} onDrilldown={handleDrilldown} />
      )}

      {props.tab === 'dispositions' && (isManager || isAdmin) && (
        <DispositionsView metrics={aggregateMetrics} onDrilldown={handleDrilldown} />
      )}

      {props.tab === 'relationships' && (isManager || isAdmin) && (
        <RelationshipsView data={data} onDrilldown={handleDrilldown} />
      )}

      {props.tab === 'campaigns' && isAdmin && (
        <CampaignsView
          campaigns={props.campaigns}
          loading={props.loadingSecondary}
          domain={props.campaignDomain}
          setDomain={props.setCampaignDomain}
        />
      )}

      {props.tab === 'cohorts' && isAdmin && (
        <CohortsView
          cohorts={props.cohorts}
          loading={props.loadingSecondary}
          windowDays={props.cohortWindow}
          setWindowDays={props.setCohortWindow}
        />
      )}

      {props.tab === 'workload' && <WorkloadView data={data} />}

      {props.tab === 'data_quality' && (isManager || isAdmin) && (
        <DataQualityView
          data={data}
          isAdmin={isAdmin}
          onDrilldown={handleDrilldown}
          onSaveSettings={async (payload) => {
            await props.saveSettings(payload);
          }}
          settingsSaving={props.settingsSaving}
        />
      )}

      <DrilldownModal drilldown={props.drilldown} loading={props.drilldownLoading} onClose={props.closeDrilldown} />
    </div>
  );
}
