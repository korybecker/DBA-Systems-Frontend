/**
 * frontend/src/components/containers/WorkloadContainer.tsx
 *
 * Workload — team assignment distribution, drill-down, reassignment and
 * inactive-owner cleanup for managers and administrators.
 */

import { useEffect, useMemo, useState } from 'preact/hooks';
import { useLocation } from 'wouter-preact';
import {
  apiGetInventoryAttention,
  apiGetInventoryAttribution,
  apiGetInventoryWorkload,
  apiGetInventoryWorkloadContacts,
  apiListInventoryRepresentatives,
  apiReassignInventory,
  apiReturnUntouched,
  apiGetWorkloadHealth,
  type InventoryAttribution,
  type InventoryContactRow,
  type InventoryDomain,
  type InventoryRepresentative,
  type WorkItem,
  type WorkloadRow,
} from '../../api/client';
import { usePhase3Config } from '../../hooks/usePhase3Config';
import { usePhase4Config } from '../../hooks/usePhase4Config';
import { authState, canAccessAgents, canAccessBuyers, canAccessProspects, isAdmin } from '../../lib/auth';
import { encodeWorkQueueKey, formatOutcomeLabel, formatSourceLabel } from '../../lib/workQueues';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  EmptyState,
  FormField,
  LoadingBlock,
  Modal,
  PageHeader,
  SelectInput,
  TextInput,
} from '../ui';

const DOMAIN_META: Record<InventoryDomain, { label: string; dialerType: string }> = {
  agent: { label: 'Agents', dialerType: 'agent' },
  buyer: { label: 'Buyers', dialerType: 'buyer' },
  lead: { label: 'Seller Prospects', dialerType: 'prospect' },
};

const BUCKETS: { key: string; label: string }[] = [
  { key: 'work_queue', label: 'Ready' },
  { key: 'blocked', label: 'Blocked' },
  { key: 'assigned_worked', label: 'Worked' },
  { key: 'established_relationships', label: 'Relationships' },
  { key: 'disqualified', label: 'Disqualified' },
  { key: 'restricted', label: 'Restricted / DNC' },
];

function daysAgoLabel(date: string | null | undefined): string {
  if (!date) return '—';
  const then = new Date(date).getTime();
  if (!Number.isFinite(then)) return '—';
  const days = Math.max(0, Math.floor((Date.now() - then) / 86400000));
  return days === 0 ? 'Today' : `${days}d ago`;
}

export function WorkloadContainer() {
  const [, navigate] = useLocation();
  const { isLoading, error: configError, allocationEnabled } = usePhase3Config();
  const phase4 = usePhase4Config();
  const canManage = isAdmin.value || authState.value.profile?.role === 'manager';
  const availableDomains = useMemo<InventoryDomain[]>(() => {
    const domains: InventoryDomain[] = [];
    if (canAccessAgents.value) domains.push('agent');
    if (canAccessBuyers.value) domains.push('buyer');
    if (canAccessProspects.value) domains.push('lead');
    return domains;
  }, [canAccessAgents.value, canAccessBuyers.value, canAccessProspects.value]);
  const [domain, setDomain] = useState<InventoryDomain>(availableDomains[0] || 'agent');
  const [rows, setRows] = useState<WorkloadRow[]>([]);
  const [totals, setTotals] = useState<Record<string, number>>({});
  const [attention, setAttention] = useState<InventoryContactRow[]>([]);
  const [attribution, setAttribution] = useState<InventoryAttribution | null>(null);
  const [reps, setReps] = useState<InventoryRepresentative[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [target, setTarget] = useState('');
  const [transfer, setTransfer] = useState(true);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const [drillRep, setDrillRep] = useState<WorkloadRow | null>(null);
  const [drillBucket, setDrillBucket] = useState('total_owned');
  const [drillItems, setDrillItems] = useState<WorkItem[]>([]);
  const [drillLoading, setDrillLoading] = useState(false);
  const [drillError, setDrillError] = useState<string | null>(null);
  const [drillSelected, setDrillSelected] = useState<string[]>([]);
  const [drillTarget, setDrillTarget] = useState('');
  const [drillTransfer, setDrillTransfer] = useState(true);
  const [drillReason, setDrillReason] = useState('');
  const [drillSearch, setDrillSearch] = useState('');
  const [drillBusy, setDrillBusy] = useState<string | null>(null);
  const [health, setHealth] = useState<Awaited<ReturnType<typeof apiGetWorkloadHealth>> | null>(null);

  useEffect(() => {
    if (availableDomains.length > 0 && !availableDomains.includes(domain)) setDomain(availableDomains[0]);
  }, [availableDomains, domain]);

  useEffect(() => {
    if (!allocationEnabled || !canManage) return;
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [domain, allocationEnabled, canManage]);

  // Phase 4 canonical workload health (only when Phase 4 is enabled).
  useEffect(() => {
    if (!canManage || !phase4.enabled) {
      setHealth(null);
      return;
    }
    let cancelled = false;
    apiGetWorkloadHealth('this_month')
      .then((res) => { if (!cancelled) setHealth(res); })
      .catch(() => { if (!cancelled) setHealth(null); });
    return () => { cancelled = true; };
  }, [canManage, phase4.enabled]);

  useEffect(() => {
    if (!allocationEnabled || !canManage) return;
    void apiListInventoryRepresentatives()
      .then((res) => setReps(Array.isArray(res?.items) ? res.items : []))
      .catch(() => setReps([]));
  }, [allocationEnabled, canManage]);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const [work, att, attrib] = await Promise.all([
        apiGetInventoryWorkload(domain, true),
        apiGetInventoryAttention(domain),
        apiGetInventoryAttribution(domain),
      ]);
      setRows(Array.isArray(work.items) ? work.items : []);
      setTotals(work.totals || {});
      setAttention(Array.isArray(att.items) ? att.items : []);
      setAttribution(attrib);
      setSelected([]);
    } catch (err) {
      setError((err as Error).message || 'Could not load workload.');
    } finally { setLoading(false); }
  }

  async function submitReassign() {
    if (!target || selected.length === 0) {
      setActionError('Select records and a representative.');
      return;
    }
    setBusy(true);
    setActionError(null);
    try {
      const res = await apiReassignInventory({
        domain, entity_ids: selected, target_operator_id: target,
        transfer_commitments: transfer, reason: reason.trim() || 'Workload reassignment',
      });
      setNotice(`Reassigned ${res.reassigned_count} contact(s).`);
      if (res.skipped?.length) {
        setActionError(`${res.skipped.length} skipped: ${res.skipped.map((s) => s.reason.replace(/_/g, ' ')).join(', ')}`);
      }
      setSelected([]);
      setReason('');
      await load();
    } catch (err) {
      setActionError((err as Error).message || 'Could not reassign contacts.');
    } finally { setBusy(false); }
  }

  async function openDrill(rep: WorkloadRow, bucket: string) {
    setDrillRep(rep);
    setDrillBucket(bucket);
    setDrillSelectionReset();
    setDrillError(null);
    setDrillLoading(true);
    try {
      const res = await apiGetInventoryWorkloadContacts(domain, rep.operator_id, bucket);
      setDrillItems(Array.isArray(res.items) ? res.items : []);
    } catch (err) {
      setDrillError((err as Error).message || 'Could not load contacts.');
      setDrillItems([]);
    } finally { setDrillLoading(false); }
  }

  function setDrillSelectionReset() {
    setDrillSelected([]);
    setDrillTarget('');
    setDrillTransfer(true);
    setDrillReason('');
    setDrillSearch('');
  }

  async function reloadDrill() {
    if (!drillRep) return;
    setDrillLoading(true);
    setDrillError(null);
    try {
      const res = await apiGetInventoryWorkloadContacts(domain, drillRep.operator_id, drillBucket, drillSearch.trim() || undefined);
      setDrillItems(Array.isArray(res.items) ? res.items : []);
      setDrillSelected([]);
    } catch (err) {
      setDrillError((err as Error).message || 'Could not load contacts.');
    } finally { setDrillLoading(false); }
  }

  async function reassignDrill() {
    if (!drillTarget || drillSelected.length === 0) {
      setDrillError('Select contacts and a new representative.');
      return;
    }
    setDrillBusy('reassign');
    setDrillError(null);
    try {
      const res = await apiReassignInventory({
        domain, entity_ids: drillSelected, target_operator_id: drillTarget,
        transfer_commitments: drillTransfer, reason: drillReason.trim() || 'Workload reassignment',
      });
      setNotice(`Reassigned ${res.reassigned_count} contact(s).`);
      if (res.skipped?.length) {
        setDrillError(`${res.skipped.length} skipped: ${res.skipped.map((s) => s.reason.replace(/_/g, ' ')).join(', ')}`);
      }
      await reloadDrill();
      await load();
    } catch (err) {
      setDrillError((err as Error).message || 'Could not reassign contacts.');
    } finally { setDrillBusy(null); }
  }

  async function returnDrillUntouched() {
    if (drillSelected.length === 0) return;
    setDrillBusy('return');
    setDrillError(null);
    try {
      const res = await apiReturnUntouched({ domain, entity_ids: drillSelected, reason: 'Returned untouched by manager' });
      setNotice(`Returned ${res.returned_count} untouched contact(s) to available inventory.`);
      setDrillError(res.skipped?.length ? `${res.skipped.length} skipped: ${res.skipped.map((s) => s.reason.replace(/_/g, ' ')).join(', ')}` : null);
      await reloadDrill();
      await load();
    } catch (err) {
      setDrillError((err as Error).message || 'Could not return contacts.');
    } finally { setDrillBusy(null); }
  }

  function toggleAllAttention(checked: boolean) {
    setSelected(checked ? attention.map((a) => a.id) : []);
  }

  if (isLoading) return <LoadingBlock message="Loading workload..." />;
  if (configError) return <div class="p-4"><Alert variant="error">{configError}</Alert></div>;
  if (!allocationEnabled || !canManage) {
    return (
      <div class="p-4">
        <EmptyState>
          <div class="font-medium text-base-content/70">Workload is not available</div>
          <div class="text-sm mt-1">Manager or administrator access is required.</div>
        </EmptyState>
      </div>
    );
  }

  const outcome = attribution?.outcomes;

  return (
    <div class="p-4 space-y-4 max-w-[1800px] mx-auto" data-testid="workload-page">
      <PageHeader
        title="Workload"
        subtitle="Review team assignments and redistribute work."
        actions={
          <div class="flex flex-wrap gap-2">
            <Button variant="ghost" size="sm" onClick={() => void load()} loading={loading}>Refresh</Button>
            <Button variant="ghost" size="sm" outline onClick={() => navigate('/inventory')}>Shared Inventory</Button>
            <Button variant="ghost" size="sm" outline onClick={() => navigate('/work')}>My Work</Button>
          </div>
        }
      />
      <div role="tablist" class="tabs tabs-boxed w-fit">
        {availableDomains.map((d) => (
          <button key={d} type="button" role="tab" class={`tab ${domain === d ? 'tab-active' : ''}`} onClick={() => setDomain(d)}>
            {DOMAIN_META[d].label}
          </button>
        ))}
      </div>
      {notice ? <Alert variant="success" class="alert-soft">{notice}</Alert> : null}
      {error ? <Alert variant="error">{error}</Alert> : null}
      {actionError ? <Alert variant="error">{actionError}</Alert> : null}

      {health && health.people.length > 0 && (
        <Card>
          <CardBody class="p-4">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 class="font-semibold text-lg">Workload health</h2>
                <p class="text-xs text-base-content/60">Canonical indicators shared with Performance & Analytics · {health.period.start_date} – {health.period.end_date}</p>
              </div>
              <Button size="xs" variant="ghost" onClick={() => navigate('/analytics')}>Open Performance</Button>
            </div>
            <div class="overflow-x-auto mt-3 rounded-box border border-base-300">
              <table class="table table-sm">
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th class="text-right">Unworked past threshold</th>
                    <th class="text-right">Worked · needs decision</th>
                    <th class="text-right">Overdue commitments</th>
                    <th class="text-right">Overdue check-ins</th>
                    <th class="text-right">Parked follow-ups due</th>
                  </tr>
                </thead>
                <tbody>
                  {health.people.map((person) => {
                    const m = (key: string) => {
                      const metric = person.metrics[key];
                      if (!metric || !metric.available || metric.value === null || metric.value === undefined) return '—';
                      return Number(metric.value).toLocaleString('en-US');
                    };
                    return (
                      <tr key={person.operator_id}>
                        <td class="font-medium">{person.name}{!person.is_active && <span class="text-xs text-base-content/50"> (inactive)</span>}</td>
                        <td class="text-right">{m('unworked_overdue_count')}</td>
                        <td class="text-right">{m('worked_needs_decision_count')}</td>
                        <td class="text-right">{m('overdue_commitments_total')}</td>
                        <td class="text-right">{m('overdue_relationship_maintenance')}</td>
                        <td class="text-right">{m('parked_due_count')}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p class="text-xs text-base-content/60 mt-2">{health.notes.join(' ')}</p>
          </CardBody>
        </Card>
      )}

      <div class="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-8 gap-2">
        {[
          ['Ready', totals.work_queue],
          ['Blocked', totals.blocked],
          ['Worked', totals.assigned_worked],
          ['Relationships', totals.established_relationships],
          ['Disqualified', totals.disqualified],
          ['Restricted / DNC', totals.restricted],
          ['Other owned', totals.other_owned],
          ['Total owned', totals.total_owned],
        ].map(([label, value]) => (
          <Card key={String(label)}>
            <CardBody class="p-3">
              <div class="text-xs text-base-content/60 leading-tight">{label}</div>
              <div class="text-xl font-semibold">{Number(value || 0)}</div>
            </CardBody>
          </Card>
        ))}
      </div>
      <div class="text-xs text-base-content/60">Categories are mutually exclusive; Total owned equals their sum.</div>

      <Card>
        <CardBody class="p-4">
          <h2 class="font-semibold text-lg">Team Assignments</h2>
          {loading ? <LoadingBlock message="Loading workload..." /> : rows.length === 0 ? (
            <EmptyState><div class="font-medium text-base-content/70">No ownership records</div></EmptyState>
          ) : (
            <div class="overflow-x-auto mt-3 rounded-box border border-base-300">
              <table class="table table-sm min-w-[1120px]">
                <thead>
                  <tr>
                    <th class="min-w-[180px]">Representative</th>
                    <th>Account</th>
                    <th class="text-right">Ready</th>
                    <th class="text-right">Blocked</th>
                    <th class="text-right">Worked</th>
                    <th class="text-right">Relationships</th>
                    <th class="text-right">Disqualified</th>
                    <th class="text-right">Restricted</th>
                    <th class="text-right">Other</th>
                    <th class="text-right">Total</th>
                    <th>Oldest unworked</th>
                    <th>Last activity</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const disabled = !row.is_active;
                    return (
                      <tr key={row.operator_id} class={disabled ? 'bg-warning/10' : ''}>
                        <td>
                          <div class="font-medium">{row.name}</div>
                          <div class="text-xs text-base-content/55">{row.username} · {row.role}</div>
                        </td>
                        <td>{row.is_active ? <Badge variant="success" size="sm">Active</Badge> : <Badge variant="warning" size="sm">Inactive</Badge>}</td>
                        {(['work_queue', 'blocked', 'assigned_worked', 'established_relationships', 'disqualified', 'restricted', 'other_owned'] as const).map((bucket) => (
                          <td key={bucket} class="text-right">
                            {(row as unknown as Record<string, number>)[bucket] > 0 ? (
                              <button type="button" class="link link-hover font-medium" onClick={() => void openDrill(row, bucket)}>
                                {(row as unknown as Record<string, number>)[bucket]}
                              </button>
                            ) : (
                              <span class="text-base-content/40">0</span>
                            )}
                          </td>
                        ))}
                        <td class="text-right font-semibold">
                          <button type="button" class="link link-hover" onClick={() => void openDrill(row, 'total_owned')}>{row.total_owned}</button>
                        </td>
                        <td class="text-xs whitespace-nowrap">
                          {row.oldest_unworked_age_days != null ? `${row.oldest_unworked_age_days}d` : '—'}
                          {row.oldest_unworked_allocated_at ? <div class="text-base-content/50">{new Date(row.oldest_unworked_allocated_at).toLocaleDateString()}</div> : null}
                        </td>
                        <td class="text-xs whitespace-nowrap">
                          {row.last_activity_at ? daysAgoLabel(row.last_activity_at) : '—'}
                          {row.last_activity_at ? <div class="text-base-content/50">{new Date(row.last_activity_at).toLocaleDateString()}</div> : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardBody class="p-4">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h2 class="font-semibold text-lg">Inactive-Owner Records ({attention.length})</h2>
            <Badge variant={attention.length > 0 ? 'warning' : 'ghost'}>{attention.length > 0 ? 'Needs reassignment' : 'None'}</Badge>
          </div>
          <p class="text-sm text-base-content/70 mt-1">These contacts remain assigned to an inactive representative until reassigned. Untouched contacts can be returned to Shared Inventory from the drill-down or Shared Inventory.</p>
          {attention.length === 0 ? (
            <EmptyState><div class="font-medium text-base-content/70">No inactive-owner records</div></EmptyState>
          ) : (
            <>
              <div class="mt-3 grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
                <FormField label="Reassign selected to">
                  <SelectInput value={target} onChange={(e) => setTarget((e.target as HTMLSelectElement).value)}>
                    <option value="">Choose representative...</option>
                    {reps.filter((rep) => rep[`${domain === 'lead' ? 'lead' : domain}_access` as keyof InventoryRepresentative]).map((rep) => (
                      <option key={rep.id} value={rep.id}>{rep.name} ({rep.username})</option>
                    ))}
                  </SelectInput>
                </FormField>
                <FormField label="Reason (optional)">
                  <TextInput value={reason} onInput={(e) => setReason((e.target as HTMLInputElement).value)} placeholder="Territory coverage" />
                </FormField>
                <label class="flex items-center gap-2 text-sm pb-2">
                  <input type="checkbox" class="checkbox checkbox-sm" checked={transfer} onChange={(e) => setTransfer((e.target as HTMLInputElement).checked)} />
                  Transfer commitments
                </label>
                <div class="pb-1">
                  <Button variant="primary" size="sm" loading={busy} disabled={selected.length === 0 || !target} onClick={() => void submitReassign()} data-testid="workload-reassign">
                    Reassign Selected ({selected.length})
                  </Button>
                </div>
              </div>
              <div class="overflow-x-auto mt-3 rounded-box border border-base-300">
                <table class="table table-sm min-w-[720px]">
                  <thead>
                    <tr>
                      <th class="w-10"><input type="checkbox" class="checkbox checkbox-sm" checked={attention.length > 0 && selected.length === attention.length} onChange={(e) => toggleAllAttention((e.target as HTMLInputElement).checked)} /></th>
                      <th>Contact</th><th>Phone</th><th>Former representative</th><th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {attention.map((row) => (
                      <tr key={row.id}>
                        <td><input type="checkbox" class="checkbox checkbox-sm" checked={selected.includes(row.id)} onChange={() => setSelected((prev) => (prev.includes(row.id) ? prev.filter((x) => x !== row.id) : [...prev, row.id]))} /></td>
                        <td class="font-medium">{row.name || 'Unnamed'}</td>
                        <td>{row.phone || '—'}</td>
                        <td>{row.owner_username || row.owner_name || '—'}</td>
                        <td><Badge variant="neutral" size="sm">{formatOutcomeLabel(row.last_completed_outcome) !== 'Not reached' ? formatOutcomeLabel(row.last_completed_outcome) : (row.status || 'Cold')}</Badge></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardBody class="p-4">
          <h2 class="font-semibold text-lg">Results Snapshot</h2>
          {attribution ? (
            <>
              <div class="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 mt-3 text-sm">
                <div><div class="text-xs text-base-content/60">Imported rows</div><div class="font-semibold">{attribution.imports.rows_received}</div><div class="text-xs text-base-content/60">{attribution.imports.unique_created} new · {attribution.imports.matched_existing} existing</div></div>
                <div><div class="text-xs text-base-content/60">Allocations</div><div class="font-semibold">{Object.values(attribution.allocations).reduce((a, b) => a + b, 0)}</div><div class="text-xs text-base-content/60">{attribution.allocations.active ?? 0} active in queues</div></div>
                <div><div class="text-xs text-base-content/60">Outreach completed</div><div class="font-semibold">{attribution.outcomes.outreach_completed}</div><div class="text-xs text-base-content/60">Median time to first outreach: {attribution.outcomes.median_hours_allocation_to_first_outreach != null ? `${attribution.outcomes.median_hours_allocation_to_first_outreach} h` : '—'}</div></div>
                <div><div class="text-xs text-base-content/60">Total attempts</div><div class="font-semibold">{outcome?.attempts ?? 0}</div></div>
                <div><div class="text-xs text-base-content/60">Unique contacts attempted</div><div class="font-semibold">{outcome?.contacts_attempted ?? 0}</div></div>
                <div><div class="text-xs text-base-content/60">Contact rate</div><div class="font-semibold">{outcome ? Math.round(outcome.contact_rate * 100) : 0}%</div><div class="text-xs text-base-content/60">{outcome?.contacts_with_human_outcome ?? 0} contacts with a human outcome · {outcome?.meaningful_interactions ?? 0} meaningful conversations</div></div>
              </div>
              {attribution.by_source.length > 0 ? (
                <div class="overflow-x-auto mt-4 rounded-box border border-base-300">
                  <table class="table table-sm min-w-[640px]">
                    <thead><tr><th>Source</th><th class="text-right">Contacts</th><th class="text-right">Available</th><th class="text-right">Assigned</th><th class="text-right">Worked</th><th class="text-right">Relationships</th></tr></thead>
                    <tbody>
                      {attribution.by_source.map((s) => (
                        <tr key={s.source}>
                          <td>{formatSourceLabel(s.source)}</td><td class="text-right">{s.contacts}</td><td class="text-right">{s.available}</td>
                          <td class="text-right">{s.assigned}</td><td class="text-right">{s.worked}</td><td class="text-right">{s.relationships}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </>
          ) : <div class="text-sm text-base-content/60">No results data yet.</div>}
        </CardBody>
      </Card>

      <Modal open={Boolean(drillRep)} onClose={() => { if (!drillBusy) setDrillRep(null); }} title={`${drillRep?.name || ''} — ${BUCKETS.find((b) => b.key === drillBucket)?.label || 'All owned contacts'}`}>
        <div class="space-y-3" data-testid="workload-drill-modal">
          {drillError ? <Alert variant="error">{drillError}</Alert> : null}
          <div class="flex flex-wrap gap-2 items-end">
            <FormField label="Search contacts">
              <TextInput value={drillSearch} onInput={(e) => setDrillSearch((e.target as HTMLInputElement).value)} placeholder="Name, phone or email" />
            </FormField>
            <Button variant="ghost" size="sm" onClick={() => void reloadDrill()}>Search</Button>
            {drillRep?.is_active && ['work_queue', 'blocked', 'total_owned'].includes(drillBucket) ? (
              <Button
                variant="ghost"
                size="sm"
                outline
                onClick={() => {
                  const key = encodeWorkQueueKey('work_queue');
                  navigate(`/dialer/${encodeURIComponent(key)}?type=${DOMAIN_META[domain].dialerType}&mode=owner&owner=${encodeURIComponent(drillRep.operator_id)}`);
                }}
              >
                Dial Work Queue for {drillRep?.name}
              </Button>
            ) : null}
          </div>
          {drillLoading ? <LoadingBlock message="Loading contacts..." /> : drillItems.length === 0 ? (
            <EmptyState><div class="font-medium text-base-content/70">No contacts in this bucket</div></EmptyState>
          ) : (
            <>
              <div class="grid grid-cols-1 md:grid-cols-3 gap-2 items-end">
                <FormField label="Reassign selected to">
                  <SelectInput value={drillTarget} onChange={(e) => setDrillTarget((e.target as HTMLSelectElement).value)}>
                    <option value="">Choose representative...</option>
                    {reps.filter((r) => r.id !== drillRep?.operator_id && r[`${domain === 'lead' ? 'lead' : domain}_access` as keyof InventoryRepresentative]).map((r) => (
                      <option key={r.id} value={r.id}>{r.name} ({r.username})</option>
                    ))}
                  </SelectInput>
                </FormField>
                <FormField label="Reason (optional)">
                  <TextInput value={drillReason} onInput={(e) => setDrillReason((e.target as HTMLInputElement).value)} placeholder="Rebalancing workload" />
                </FormField>
                <div class="flex flex-wrap items-center gap-2 pb-1">
                  <label class="flex items-center gap-1 text-xs">
                    <input type="checkbox" class="checkbox checkbox-xs" checked={drillTransfer} onChange={(e) => setDrillTransfer((e.target as HTMLInputElement).checked)} />
                    Transfer commitments
                  </label>
                  <Button variant="primary" size="sm" loading={drillBusy === 'reassign'} disabled={drillSelected.length === 0 || !drillTarget} onClick={() => void reassignDrill()}>Reassign ({drillSelected.length})</Button>
                  <Button variant="ghost" size="sm" outline loading={drillBusy === 'return'} disabled={drillSelected.length === 0} onClick={() => void returnDrillUntouched()}>Return Untouched</Button>
                </div>
              </div>
              <div class="max-h-[420px] overflow-auto rounded-box border border-base-300">
                <table class="table table-sm min-w-[720px]">
                  <thead>
                    <tr>
                      <th class="w-10"><input type="checkbox" class="checkbox checkbox-sm" checked={drillItems.length > 0 && drillSelected.length === drillItems.length} onChange={(e) => setDrillSelected((e.target as HTMLInputElement).checked ? drillItems.map((i) => i.id) : [])} /></th>
                      <th>Contact</th><th>Phone</th><th>Status</th><th>Outcome</th><th>Allocated</th><th>Last attempt</th>
                    </tr>
                  </thead>
                  <tbody>
                    {drillItems.map((item) => (
                      <tr key={item.id}>
                        <td><input type="checkbox" class="checkbox checkbox-sm" checked={drillSelected.includes(item.id)} onChange={() => setDrillSelected((prev) => (prev.includes(item.id) ? prev.filter((x) => x !== item.id) : [...prev, item.id]))} /></td>
                        <td class="font-medium">{item.name || 'Unnamed'}<div class="text-xs text-base-content/55">{formatSourceLabel(item.acquisition_source)}</div></td>
                        <td>{item.phone || '—'}</td>
                        <td>{item.status || '—'}{item.exclusion_reason ? <div class="text-xs text-warning">{item.exclusion_reason}</div> : null}</td>
                        <td>{formatOutcomeLabel(item.last_completed_outcome)}</td>
                        <td class="text-xs whitespace-nowrap">{item.allocated_at ? new Date(item.allocated_at).toLocaleDateString() : '—'}</td>
                        <td class="text-xs whitespace-nowrap">{item.last_attempt_at ? new Date(item.last_attempt_at).toLocaleDateString() : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </Modal>
    </div>
  );
}
