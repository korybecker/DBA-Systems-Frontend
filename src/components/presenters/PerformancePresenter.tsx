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
  const completeness = metric.completeness;
  if (completeness === 'unknown') return 'Unknown';
  if (completeness === 'not_applicable') return '—';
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
  if (!metric.available) return metric.note || 'Unavailable (no eligible data in this period)';
  if (metric.unit === 'rate') {
    const base = `${metric.numerator ?? 0} of ${metric.denominator ?? 0}`;
    return metric.threshold ? `${base} · min sample ${metric.threshold}` : base;
  }
  if (metric.completeness === 'partial' || metric.completeness === 'complete' || metric.completeness === 'not_applicable') {
    const known = metric.known_count ?? 0;
    const unknown = metric.unknown_count ?? 0;
    if (metric.completeness === 'partial') return `${known} known, ${unknown} unknown`;
    if (metric.completeness === 'complete') return 'Complete recorded total';
    return 'No eligible financial activity';
  }
  if (metric.sample_size && metric.sample_size > 0 && (metric.unit === 'days' || metric.unit === 'business_days')) {
    return `Sample: ${metric.sample_size} record(s)`;
  }
  return '';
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
          {metric.completeness === 'unknown' && <Badge variant="warning" size="xs">Unknown</Badge>}
          {metric.completeness === 'partial' && <Badge variant="warning" size="xs">Partial total</Badge>}
          {metric.completeness === 'complete' && <Badge variant="success" size="xs">Complete</Badge>}
          {metric.completeness === 'not_applicable' && <Badge variant="outline" size="xs">N/A</Badge>}
          {metric.unit === 'rate' && metric.available && metric.sufficient_sample === false && (
            <Badge variant="warning" size="xs">Insufficient sample</Badge>
          )}
          {metric.unit === 'rate' && metric.available && metric.sufficient_sample === true && (
            <Badge variant="outline" size="xs">Sample ready</Badge>
          )}
        </div>
      </div>
      <div class={`${compact ? 'text-xl' : 'text-2xl'} font-bold mt-1`}>{metricValueText(metric)}</div>
      <div class="text-xs text-base-content/50 mt-1 break-words" title={metric.description}>{metricSubtext(metric)}</div>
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
  const [expanded, setExpanded] = useState(false);
  if (!group) return null;
  const entries = keys
    ? keys.map((k) => metricValue(group, k)).filter((m): m is MetricValue => Boolean(m))
    : Object.values(group).filter((m) => m.key !== 'buyer_human_contacts');
  if (entries.length === 0) return null;
  const visibleEntries = expanded || entries.length <= 6 ? entries : entries.slice(0, 6);
  return (
    <div class="space-y-2">
      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {visibleEntries.map((m) => (
          <MetricCard key={m.key} metric={m} onDrilldown={onDrilldown} compact />
        ))}
      </div>
      {entries.length > 6 && (
        <Button size="xs" variant="ghost" onClick={() => setExpanded((v) => !v)}>
          {expanded ? 'Show fewer metrics' : `Show all ${entries.length} metrics`}
        </Button>
      )}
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
  return (
    <div class="space-y-5">
      <Card>
        <CardBody class="gap-2">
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
          <p class="text-xs text-base-content/50">Role scorecards below use metrics attributed to the role held when each activity occurred. Select any metric with a drilldown affordance to view evidence.</p>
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

type TeamColumn = { label: string; metricKey: string };

const ROLE_TEAM_COLUMNS: Record<string, TeamColumn[]> = {
  acquisitions_appointment_setter: [
    { label: 'Valid call attempts', metricKey: 'valid_attempts' },
    { label: 'Live contacts', metricKey: 'human_contacts' },
    { label: 'Meaningful', metricKey: 'meaningful_conversations' },
    { label: 'Booked', metricKey: 'appointments_booked' },
    { label: 'Completed', metricKey: 'appointments_completed' },
    { label: 'No-show', metricKey: 'appointments_no_show' },
    { label: 'Show rate', metricKey: 'appointment_show_rate' },
    { label: 'Assisted contracts', metricKey: 'assisted_contracts_signed' },
  ],
  full_cycle_acquisitions_representative: [
    { label: 'Valid call attempts', metricKey: 'valid_attempts' },
    { label: 'Live contacts', metricKey: 'human_contacts' },
    { label: 'Meaningful', metricKey: 'meaningful_conversations' },
    { label: 'Conducted', metricKey: 'appointments_conducted' },
    { label: 'Drafts sent', metricKey: 'drafts_sent' },
    { label: 'Offers submitted', metricKey: 'offers_submitted' },
    { label: 'Contracts', metricKey: 'contracts_signed' },
    { label: 'Offer → contract', metricKey: 'offer_to_contract_rate' },
  ],
  dispositions_representative: [
    { label: 'Buyer qualifications', metricKey: 'buyer_qualifications' },
    { label: 'Buyer engagements', metricKey: 'buyer_engagements' },
    { label: 'Buyer offers', metricKey: 'buyer_offers_made' },
    { label: 'Assignments secured', metricKey: 'assignments_secured' },
    { label: 'Deals closed', metricKey: 'deals_closed' },
    { label: 'Actual fees', metricKey: 'actual_assignment_fee_cents' },
  ],
  transaction_coordinator: [
    { label: 'Closings coordinated', metricKey: 'closings_coordinated' },
    { label: 'On time', metricKey: 'on_time_closings' },
    { label: 'Late', metricKey: 'late_closings' },
    { label: 'Unknown target', metricKey: 'unknown_target_closings' },
    { label: 'Avg contract → close', metricKey: 'avg_days_contract_to_close' },
  ],
  administrator: [
    { label: 'Contracts', metricKey: 'contracts_signed' },
    { label: 'Assignments secured', metricKey: 'assignments_secured' },
    { label: 'Deals closed', metricKey: 'deals_closed' },
  ],
  unspecified: [
    { label: 'Valid call attempts', metricKey: 'valid_attempts' },
    { label: 'Live contacts', metricKey: 'human_contacts' },
    { label: 'Meaningful', metricKey: 'meaningful_conversations' },
    { label: 'Contracts', metricKey: 'contracts_signed' },
    { label: 'Assignments secured', metricKey: 'assignments_secured' },
    { label: 'Deals closed', metricKey: 'deals_closed' },
  ],
};

function findMetricInGroups(groups: Record<string, MetricGroup> | undefined, key: string): MetricValue | null {
  if (!groups) return null;
  for (const group of Object.values(groups)) {
    if (group && group[key]) return group[key];
  }
  return null;
}

function roleSpecificMetric(person: PerformancePerson, role: string, key: string): MetricValue | null {
  if (role === 'unspecified') {
    return findMetricInGroups(person.metrics as unknown as Record<string, MetricGroup>, key);
  }
  const card = person.role_scorecards?.[role];
  if (!card) return null;
  const fromGroups = findMetricInGroups(card.metric_groups, key);
  if (fromGroups) return fromGroups;
  return findMetricInGroups(card.all_metrics as unknown as Record<string, MetricGroup> | undefined, key);
}

function TeamView(props: {
  people: PerformancePerson[];
  onDrilldown: (metric: MetricValue, operatorId?: string) => void;
  operatorDetail: PerformancePerson | null;
  operatorDetailLoading: boolean;
  onLoadOperatorDetail: (operatorId: string) => void;
  onClearOperatorDetail: () => void;
}) {
  const [selectedId, setSelectedId] = useState<string>('');
  const [search, setSearch] = useState('');
  const [includeInactive, setIncludeInactive] = useState(true);
  const [sortMode, setSortMode] = useState<'name' | 'primary_desc'>('name');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return props.people.filter((person) => {
      if (!includeInactive && !person.is_active) return false;
      if (!q) return true;
      return (
        person.name.toLowerCase().includes(q)
        || (person.username || '').toLowerCase().includes(q)
        || person.current_role_labels.join(' ').toLowerCase().includes(q)
      );
    });
  }, [props.people, search, includeInactive]);

  const groups = useMemo(() => {
    const map = new Map<string, PerformancePerson[]>();
    for (const person of filtered) {
      const roles = person.current_roles.length > 0 ? person.current_roles : ['unspecified'];
      for (const role of roles) {
        const list = map.get(role) ?? [];
        list.push(person);
        map.set(role, list);
      }
    }
    return ROLE_GROUP_ORDER
      .map((g) => {
        const cols = ROLE_TEAM_COLUMNS[g.key] ?? [];
        const people = [...(map.get(g.key) ?? [])];
        if (sortMode === 'name') {
          people.sort((a, b) => a.name.localeCompare(b.name));
        } else if (cols.length > 0) {
          const key = cols[0].metricKey;
          people.sort((a, b) => {
            const av = Number(roleSpecificMetric(a, g.key, key)?.value ?? -1);
            const bv = Number(roleSpecificMetric(b, g.key, key)?.value ?? -1);
            return bv - av || a.name.localeCompare(b.name);
          });
        }
        return { ...g, people, columns: cols };
      })
      .filter((g) => g.people.length > 0);
  }, [filtered, sortMode]);

  const selectPerson = (person: PerformancePerson) => {
    if (selectedId === person.operator_id) {
      setSelectedId('');
      props.onClearOperatorDetail();
      return;
    }
    setSelectedId(person.operator_id);
    props.onLoadOperatorDetail(person.operator_id);
  };

  return (
    <div class="space-y-5">
      <div class="flex flex-wrap items-end gap-3">
        <FormField label="Filter employees" className="min-w-64">
          <TextInput
            data-testid="team-search"
            value={search}
            onInput={(e: any) => setSearch(e.currentTarget.value)}
            placeholder="Name, username, or responsibility…"
          />
        </FormField>
        <FormField label="Sort within group" className="min-w-44">
          <SelectInput value={sortMode} onChange={(e: any) => setSortMode(e.currentTarget.value as 'name' | 'primary_desc')}>
            <option value="name">Name A–Z</option>
            <option value="primary_desc">Primary metric high–low</option>
          </SelectInput>
        </FormField>
        <label class="label cursor-pointer gap-2 pb-2">
          <input
            type="checkbox"
            class="checkbox checkbox-sm"
            checked={includeInactive}
            onChange={(e: any) => setIncludeInactive(Boolean(e.currentTarget.checked))}
          />
          <span class="label-text text-sm">Include inactive / departed history</span>
        </label>
        <span class="text-xs text-base-content/50 pb-2">{filtered.length} of {props.people.length} employees</span>
      </div>
      <Alert variant="info">
        Employees are grouped by responsibility and each group shows only role-specific historical values (the role held when the activity occurred). A multi-responsibility employee appears in each relevant group with that role's metrics — never with unrestricted overall numbers repeated. Inactive departed employees remain visible in historical reporting when included.
      </Alert>
      {groups.length === 0 && <EmptyState>No employees match this filter.</EmptyState>}
      {groups.map((group) => (
        <section key={group.key} class="space-y-2">
          <div class="flex items-center justify-between">
            <h3 class="text-lg font-semibold">{group.label}</h3>
            <span class="text-xs text-base-content/50">{group.people.length} employee(s)</span>
          </div>
          <DataTable
            framed
            testId={`team-table-${group.key}`}
            head={(
              <>
                <th class="min-w-48">Employee</th>
                {group.columns.map((c) => <th key={c.metricKey} class="text-right whitespace-nowrap">{c.label}</th>)}
                <th />
              </>
            )}
          >
            {group.people.map((person) => (
              <tr key={`${group.key}-${person.operator_id}`} class={selectedId === person.operator_id ? 'bg-base-200' : ''}>
                <td>
                  <div class="font-semibold">
                    {person.name}
                    {!person.is_active && <span class="text-xs text-base-content/50 font-normal"> (inactive)</span>}
                  </div>
                  <div class="text-xs text-base-content/50">
                    {person.is_active ? 'Active' : 'Inactive / departed'}
                    {person.current_roles.length > 1 ? ' · multiple responsibilities' : ''}
                  </div>
                </td>
                {group.columns.map((c) => {
                  const m = roleSpecificMetric(person, group.key, c.metricKey);
                  return (
                    <td key={c.metricKey} class="text-right whitespace-nowrap">
                      {m ? metricValueText(m) : '—'}
                    </td>
                  );
                })}
                <td class="text-right">
                  <Button
                    size="xs"
                    variant="ghost"
                    data-testid={`team-detail-${group.key}-${person.operator_id}`}
                    onClick={() => selectPerson(person)}
                  >
                    {selectedId === person.operator_id ? 'Hide role cards' : 'Role cards'}
                  </Button>
                </td>
              </tr>
            ))}
          </DataTable>
        </section>
      ))}
      {selectedId && (
        <section class="space-y-3">
          <div class="flex items-center justify-between">
            <h3 class="text-lg font-semibold">
              Role scorecards — {props.operatorDetail?.name || props.people.find((p) => p.operator_id === selectedId)?.name}
            </h3>
            <Button size="xs" variant="ghost" onClick={() => { setSelectedId(''); props.onClearOperatorDetail(); }}>Close</Button>
          </div>
          {props.operatorDetailLoading && <LoadingBlock />}
          {!props.operatorDetailLoading && props.operatorDetail && (
            <RoleScorecards person={props.operatorDetail} onDrilldown={(m) => props.onDrilldown(m, props.operatorDetail!.operator_id)} />
          )}
        </section>
      )}
    </div>
  );
}

function FunnelStep(props: {
  label: string;
  value: number;
  available?: boolean;
  onDrilldown?: () => void;
}) {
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
      <span class="text-sm font-semibold">
        {props.available === false ? '—' : new Intl.NumberFormat('en-US').format(props.value)}
      </span>
    </div>
  );
}

function AcquisitionFunnel(props: { metrics: MetricGroups; onDrilldown: (m: MetricValue) => void }) {
  const a = props.metrics.activity;
  const r = props.metrics.results;
  const steps = [
    { key: 'valid_attempts', group: a, label: 'Valid call attempts' },
    { key: 'human_contacts', group: a, label: 'Live contacts' },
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
        <h3 class="text-lg font-semibold">Reporting-period activity counts</h3>
        <p class="text-xs text-base-content/60">
          Counts use event/period dates in the selected period. They are not a sequential conversion funnel: valid paths may skip appointments or drafts (e.g., direct offers/contracts), and dispositions/creative structures differ. Denominator-aligned operational rates are shown separately below; genuine acquisition-cohort conversion lives on the Cohort effectiveness tab.
        </p>
        <div class="space-y-2">
          {steps.map((step) => {
            const m = metricValue(step.group, step.key);
            return (
              <FunnelStep
                key={step.key}
                label={step.label}
                value={metricNumber(step.group, step.key)}
                available={Boolean(m?.available)}
                onDrilldown={m && DRILL_METRICS.has(m.key) && m.available ? () => props.onDrilldown(m) : undefined}
              />
            );
          })}
        </div>
      </section>
      <section class="space-y-2">
        <h3 class="text-lg font-semibold">Denominator-aligned operational rates</h3>
        <p class="text-xs text-base-content/60">Each rate below exposes its own numerator, denominator, and minimum sample threshold. Values are never artificially capped at 100%.</p>
        <MetricGrid group={props.metrics.conversion} onDrilldown={props.onDrilldown} />
      </section>
    </div>
  );
}

function DispositionsView(props: { metrics: MetricGroups; onDrilldown: (m: MetricValue) => void }) {
  return (
    <div class="space-y-6">
      <Alert variant="info">
        A signed assignment agreement is a disposition milestone; only a completed closing is a closed deal. Purchase price is acquisition contract value, not revenue. Unknown financial inputs remain unknown with completeness indicators.
      </Alert>
      <section class="space-y-2">
        <h3 class="text-lg font-semibold">Dispositions activity & milestones</h3>
        <p class="text-xs text-base-content/60">Period counts by event date; an unsuccessful buyer pursuit is not a fell-through deal or completed disposition.</p>
        <MetricGrid group={props.metrics.dispositions} onDrilldown={props.onDrilldown} />
      </section>
      <section class="space-y-2">
        <h3 class="text-lg font-semibold">Financial results</h3>
        <p class="text-xs text-base-content/60">Actual receipts are reported by receipt date on the Performance/Dashboard period filters; expected/actual fees, outstanding amounts, and gross profit preserve unknown vs known/completeness.</p>
        <MetricGrid
          group={props.metrics.results}
          onDrilldown={props.onDrilldown}
          keys={[
            'actual_assignment_fee_cents', 'expected_assignment_fee_cents',
            'buyer_assignment_price_cents', 'funds_received_cents',
            'outstanding_receivables_cents', 'deal_gross_profit_cents',
            'avg_days_contract_to_assignment', 'avg_days_contract_to_close',
          ]}
        />
      </section>
      <section class="space-y-2">
        <h3 class="text-lg font-semibold">Conversion rates</h3>
        <MetricGrid
          group={props.metrics.conversion}
          onDrilldown={props.onDrilldown}
          keys={['buyer_qualification_rate', 'offer_to_assignment_rate', 'assignment_to_close_rate']}
        />
      </section>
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
          const rel = p.metrics?.relationships ?? {};
          const adm = metricValue(rel, 'relationship_checkin_adherence_rate');
          return (
            <tr key={p.operator_id}>
              <td class="font-medium">{p.name}{!p.is_active && <span class="text-xs text-base-content/50"> (inactive)</span>}</td>
              <td class="text-right">{metricNumber(rel, 'relationships_established_new')}</td>
              <td class="text-right">{metricNumber(rel, 'relationships_progressed')}</td>
              <td class="text-right">{metricNumber(rel, 'relationships_reactivated')}</td>
              <td class="text-right">{metricNumber(rel, 'relationship_meaningful_interactions')}</td>
              <td class="text-right">{metricNumber(rel, 'relationships_recent_meaningful')}</td>
              <td class="text-right">{metricNumber(p.metrics?.workload, 'overdue_relationship_maintenance')}</td>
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
          const w = p.metrics?.workload ?? {};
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
      <MetricSection title="Data completeness & basis" group={data.data_quality.metrics ?? undefined} onDrilldown={props.onDrilldown} />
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
              <FormField label="Min valid call attempts (contact rate)">
                <TextInput type="number" min="1" value={validAttempts} onInput={(e) => setValidAttempts((e.currentTarget as HTMLInputElement).value)} />
              </FormField>
              <FormField label="Min live contacts (meaningful rate)">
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
      <section class="space-y-2">
        <div class="flex flex-wrap items-center gap-2">
          <h3 class="text-base font-semibold">Cohort-lifetime financial results</h3>
          <Badge variant="outline" size="sm" data-testid="campaign-financial-basis">{c.financial_basis || 'cohort_lifetime_to_date'}</Badge>
        </div>
        <p class="text-xs text-base-content/60">{c.financial_period_note || 'Reporting-period financial transactions are reported on Performance/Dashboard.'}</p>
        <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
          {([
            ['Expected assignment fee', c.summary.expected_assignment_fee, c.summary.financial_completeness?.expected_assignment_fee],
            ['Actual assignment fee', c.summary.actual_assignment_fee, c.summary.financial_completeness?.actual_assignment_fee],
            ['Funds received', c.summary.funds_received, c.summary.financial_completeness?.funds_received],
          ] as const).map(([label, value, meta]) => (
            <div key={label} class="card bg-base-100 border border-base-300 p-3">
              <div class="flex items-center justify-between gap-2">
                <span class="text-xs font-semibold text-base-content/70">{label}</span>
                {meta && (
                  <Badge variant={meta.completeness === 'unknown' ? 'warning' : meta.completeness === 'partial' ? 'warning' : meta.completeness === 'complete' ? 'success' : 'outline'} size="xs">
                    {meta.completeness === 'partial' ? `Partial (${meta.known_count} known / ${meta.unknown_count} unknown)` : meta.completeness === 'unknown' ? 'Unknown' : meta.completeness === 'complete' ? 'Complete' : 'Not applicable'}
                  </Badge>
                )}
              </div>
              <div class="text-xl font-bold mt-1">
                {value === null || value === undefined ? 'Unknown' : formatCurrency(value)}
              </div>
              {meta && meta.unknown_count > 0 && meta.known_count > 0 && (
                <div class="text-xs text-base-content/50 mt-1">{meta.known_count} known, {meta.unknown_count} unknown deal(s)</div>
              )}
            </div>
          ))}
        </div>
      </section>
      <ul class="list-disc pl-5 text-xs text-base-content/60 space-y-1">
        {c.notes.map((note) => <li key={note}>{note}</li>)}
      </ul>
      <section class="space-y-2">
        <h3 class="text-lg font-semibold">Original acquisition sources</h3>
        <DataTable framed head={<><th>Source</th><th class="text-right">Contacts</th><th class="text-right">Worked</th><th class="text-right">Worked rate</th><th class="text-right">Live contacted</th><th class="text-right">Qualified buyers</th><th class="text-right">Contracts</th><th class="text-right">Assignments</th><th class="text-right">Closed</th><th>Raw labels preserved</th></>}>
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
  tab: PerformanceTab;
  setTab: (t: PerformanceTab) => void;
  data: PerformanceResponse | null;
  operatorDetail: PerformancePerson | null;
  operatorDetailLoading: boolean;
  loadOperatorDetail: (operatorId: string) => void;
  clearOperatorDetail: () => void;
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
  isUpdating?: boolean;
  lastUpdatedAt?: number | null;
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
      props.setTab(isAdmin ? 'company' : isManager ? 'team' : 'personal');
    }
  }, [tabs, props.tab, isAdmin, isManager]);

  const personal = data
    ? (data.my_scorecard
      ?? data.people.find((p) => p.operator_id === selfId)
      ?? data.people[0]
      ?? null)
    : null;
  const aggregateMetrics = data
    ? ((isAdmin && data.company?.metrics) || data.team?.metrics || data.aggregate.metrics)
    : null;

  const handleDrilldown = (metric: MetricValue, operatorId?: string) => props.openDrilldown(metric, operatorId);
  const freshnessIso = data?.generated_at
    ?? (props.lastUpdatedAt ? new Date(props.lastUpdatedAt).toISOString() : null);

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
              periodInfo={data?.period}
            />
            {freshnessIso && (
              <span class="text-xs text-base-content/50 pb-2" data-testid="performance-freshness">
                {props.isUpdating && <span class="mr-1" data-testid="performance-updating">Updating… ·</span>}
                Updated {formatDateTimeShort(freshnessIso)}
              </span>
            )}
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

      {!data && props.tab !== 'campaigns' && props.tab !== 'cohorts' && (
        props.isLoading
          ? <LoadingBlock />
          : <EmptyState>No performance response was returned for this scope.</EmptyState>
      )}

      {data && props.tab === 'personal' && (
        personal
          ? <PersonSnapshot person={personal} onDrilldown={handleDrilldown} />
          : <EmptyState>No performance record was found for your employee profile.</EmptyState>
      )}

      {data && props.tab === 'team' && (isManager || isAdmin) && (
        <TeamView
          key={`${data.period.start}-${data.period.end}`}
          people={data.people}
          onDrilldown={handleDrilldown}
          operatorDetail={props.operatorDetail}
          operatorDetailLoading={props.operatorDetailLoading}
          onLoadOperatorDetail={props.loadOperatorDetail}
          onClearOperatorDetail={props.clearOperatorDetail}
        />
      )}

      {data && props.tab === 'company' && isAdmin && (
        <div class="space-y-6">
          <div class="grid grid-cols-2 md:grid-cols-5 gap-3">
            <div class="stat bg-base-100 border border-base-300 rounded-box p-3"><div class="stat-title text-xs">Visible employees</div><div class="stat-value text-xl">{data.people.length}</div></div>
            <div class="stat bg-base-100 border border-base-300 rounded-box p-3"><div class="stat-title text-xs">Valid call attempts</div><div class="stat-value text-xl">{metricNumber(data.aggregate.metrics.activity, 'valid_attempts')}</div></div>
            <div class="stat bg-base-100 border border-base-300 rounded-box p-3"><div class="stat-title text-xs">Contracts secured</div><div class="stat-value text-xl">{metricNumber(data.aggregate.metrics.results, 'contracts_signed')}</div></div>
            <div class="stat bg-base-100 border border-base-300 rounded-box p-3"><div class="stat-title text-xs">Assignments secured</div><div class="stat-value text-xl">{metricNumber(data.aggregate.metrics.results, 'assignments_secured')}</div></div>
            <div class="stat bg-base-100 border border-base-300 rounded-box p-3"><div class="stat-title text-xs">Closed deals</div><div class="stat-value text-xl">{metricNumber(data.aggregate.metrics.results, 'deals_closed')}</div></div>
          </div>
          <AggregateSections metrics={data.aggregate.metrics} onDrilldown={handleDrilldown} />
        </div>
      )}

      {data && props.tab === 'acquisition' && (isManager || isAdmin) && aggregateMetrics && (
        <AcquisitionFunnel metrics={aggregateMetrics} onDrilldown={handleDrilldown} />
      )}

      {data && props.tab === 'dispositions' && (isManager || isAdmin) && aggregateMetrics && (
        <DispositionsView metrics={aggregateMetrics} onDrilldown={handleDrilldown} />
      )}

      {data && props.tab === 'relationships' && (isManager || isAdmin) && (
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

      {data && props.tab === 'workload' && <WorkloadView data={data} />}

      {data && props.tab === 'data_quality' && (isManager || isAdmin) && (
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
