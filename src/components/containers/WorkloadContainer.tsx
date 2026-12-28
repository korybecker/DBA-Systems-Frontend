/**
 * frontend/src/components/containers/WorkloadContainer.tsx
 *
 * Phase 3D manager/admin workload and inactive-owner reassignment view
 * (/workload). Shows ownership distribution by representative from the shared
 * inventory state and lets managers reassign inactive-owner records with an
 * audited commitment transfer option.
 */

import { useEffect, useMemo, useState } from 'preact/hooks';
import { useLocation } from 'wouter-preact';
import {
  apiGetInventoryAttention,
  apiGetInventoryAttribution,
  apiGetInventoryWorkload,
  apiListInventoryRepresentatives,
  apiReassignInventory,
  type InventoryAttribution,
  type InventoryContactRow,
  type InventoryDomain,
  type InventoryRepresentative,
  type WorkloadRow,
} from '../../api/client';
import { usePhase3Config } from '../../hooks/usePhase3Config';
import { authState, canAccessAgents, canAccessBuyers, canAccessProspects, isAdmin } from '../../lib/auth';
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
  PageHeader,
  SelectInput,
  TextInput,
} from '../ui';

const DOMAIN_META: Record<InventoryDomain, { label: string }> = {
  agent: { label: 'Agents' },
  buyer: { label: 'Buyers' },
  lead: { label: 'Seller Prospects' },
};

export function WorkloadContainer() {
  const [, navigate] = useLocation();
  const { isLoading, error: configError, allocationEnabled } = usePhase3Config();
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

  useEffect(() => {
    if (availableDomains.length > 0 && !availableDomains.includes(domain)) setDomain(availableDomains[0]);
  }, [availableDomains, domain]);

  useEffect(() => {
    if (!allocationEnabled || !canManage) return;
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [domain, allocationEnabled, canManage]);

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
    } finally {
      setLoading(false);
    }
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
        domain,
        entity_ids: selected,
        target_operator_id: target,
        transfer_commitments: transfer,
        reason: reason.trim() || 'Inactive-owner workload reassignment',
      });
      setNotice(
        `Reassigned ${res.reassigned_count} contact(s). Transferred ${res.transferred.events} event(s), ${res.transferred.callbacks} callback(s), ${res.transferred.conversations} conversation(s).`,
      );
      if (res.skipped?.length) {
        setActionError(`${res.skipped.length} skipped: ${res.skipped.map((s) => s.reason.replace(/_/g, ' ')).join(', ')}`);
      }
      setSelected([]);
      setReason('');
      await load();
    } catch (err) {
      setActionError((err as Error).message || 'Could not reassign contacts.');
    } finally {
      setBusy(false);
    }
  }

  if (isLoading) return <LoadingBlock message="Loading workload..." />;
  if (configError) return <div class="p-4"><Alert variant="error">{configError}</Alert></div>;
  if (!allocationEnabled || !canManage) {
    return (
      <div class="p-4">
        <EmptyState>
          <div class="font-medium text-base-content/70">Workload is not available</div>
          <div class="text-sm mt-1">Manager or administrator access and the Phase 3 shared inventory flag are required.</div>
        </EmptyState>
      </div>
    );
  }

  return (
    <div class="p-4 space-y-4" data-testid="workload-page">
      <PageHeader
        title="Workload"
        subtitle="Current ownership and work distribution by representative. Reassign inactive-owner records without rebuilding ownership history."
        actions={
          <div class="flex flex-wrap gap-2">
            <Button variant="ghost" size="sm" onClick={() => void load()} loading={loading}>Refresh</Button>
            <Button variant="ghost" size="sm" outline onClick={() => navigate('/inventory')}>Open Shared Inventory</Button>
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

      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <Card><CardBody class="p-3"><div class="text-xs text-base-content/60">Active Work Queue</div><div class="text-2xl font-semibold">{totals.work_queue ?? 0}</div></CardBody></Card>
        <Card><CardBody class="p-3"><div class="text-xs text-base-content/60">Blocked / Waiting</div><div class="text-2xl font-semibold">{totals.blocked ?? 0}</div></CardBody></Card>
        <Card><CardBody class="p-3"><div class="text-xs text-base-content/60">Worked (assigned)</div><div class="text-2xl font-semibold">{totals.assigned_worked ?? 0}</div></CardBody></Card>
        <Card><CardBody class="p-3"><div class="text-xs text-base-content/60">Total Owned</div><div class="text-2xl font-semibold">{totals.total_owned ?? 0}</div></CardBody></Card>
      </div>

      {attribution ? (
        <Card>
          <CardBody>
            <CardTitle>Attribution Snapshot — {DOMAIN_META[domain].label}</CardTitle>
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-3 text-sm">
              <div><div class="text-xs text-base-content/60">Imported rows / unique</div><div class="font-semibold">{attribution.imports.rows_received} / {attribution.imports.unique_created}</div><div class="text-xs text-base-content/60">{attribution.imports.matched_existing} matched existing · {attribution.imports.duplicates} duplicate</div></div>
              <div><div class="text-xs text-base-content/60">Allocations</div><div class="font-semibold">{Object.values(attribution.allocations).reduce((a, b) => a + b, 0)}</div><div class="text-xs text-base-content/60">{attribution.allocations.active ?? 0} active</div></div>
              <div><div class="text-xs text-base-content/60">Outreach completed</div><div class="font-semibold">{attribution.outcomes.outreach_completed}</div><div class="text-xs text-base-content/60">Median allocation → first outreach: {attribution.outcomes.median_hours_allocation_to_first_outreach ?? '—'} h</div></div>
              <div><div class="text-xs text-base-content/60">Contact / meaningful</div><div class="font-semibold">{Math.round(attribution.outcomes.contact_rate * 100)}% / {attribution.outcomes.meaningful_interactions}</div><div class="text-xs text-base-content/60">{attribution.outcomes.attempts} attempts · {attribution.outcomes.contacts_attempted} contacts attempted</div></div>
            </div>
            {attribution.by_source.length > 0 ? (
              <div class="overflow-x-auto mt-3">
                <table class="table table-xs">
                  <thead><tr><th>Source</th><th class="text-right">Contacts</th><th class="text-right">Available</th><th class="text-right">Assigned</th><th class="text-right">Worked</th><th class="text-right">Relationships</th></tr></thead>
                  <tbody>
                    {attribution.by_source.slice(0, 8).map((s) => (
                      <tr key={s.source}>
                        <td>{s.source}</td><td class="text-right">{s.contacts}</td><td class="text-right">{s.available}</td>
                        <td class="text-right">{s.assigned}</td><td class="text-right">{s.worked}</td><td class="text-right">{s.relationships}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
            <div class="text-xs text-base-content/55 mt-2">
              Foundations only; comprehensive Analytics dashboard redesign remains deferred. Attribution separates importer, allocation recipient, caller, relationship establisher and current owner in the API.
            </div>
          </CardBody>
        </Card>
      ) : null}

      <Card>
        <CardBody>
          <CardTitle>Representative Workload</CardTitle>
          {loading ? <LoadingBlock message="Loading workload..." /> : rows.length === 0 ? (
            <EmptyState><div class="font-medium text-base-content/70">No ownership records</div></EmptyState>
          ) : (
            <div class="overflow-x-auto mt-3">
              <table class="table table-sm">
                <thead>
                  <tr>
                    <th>Representative</th>
                    <th>Role</th>
                    <th>Account</th>
                    <th class="text-right">Work Queue</th>
                    <th class="text-right">Blocked</th>
                    <th class="text-right">Worked</th>
                    <th class="text-right">Other owned</th>
                    <th class="text-right">Total Owned</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.operator_id} class={!row.is_active ? 'bg-warning/10' : ''}>
                      <td class="font-medium">{row.name}<div class="text-xs text-base-content/55">{row.username}</div></td>
                      <td>{row.role}</td>
                      <td>{row.is_active ? <Badge variant="success">Active</Badge> : <Badge variant="warning">Inactive</Badge>}</td>
                      <td class="text-right">{row.work_queue}</td>
                      <td class="text-right">{row.blocked}</td>
                      <td class="text-right">{row.assigned_worked}</td>
                      <td class="text-right">{row.assigned_other}</td>
                      <td class="text-right font-semibold">{row.total_owned}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardBody>
          <div class="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>Inactive-Owner Records ({attention.length})</CardTitle>
            <Badge variant={attention.length > 0 ? 'warning' : 'ghost'}>Requires deliberate reassignment</Badge>
          </div>
          <p class="text-sm text-base-content/70">
            These contacts stay associated with a deactivated representative until reassigned. Untouched allocations may instead be returned from Shared Inventory; worked and established records are never auto-released.
          </p>
          {attention.length === 0 ? (
            <EmptyState><div class="font-medium text-base-content/70">No inactive-owner records</div></EmptyState>
          ) : (
            <>
              <div class="mt-3 grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
                <FormField label="Reassign selected to">
                  <SelectInput value={target} onChange={(e) => setTarget((e.target as HTMLSelectElement).value)}>
                    <option value="">Choose representative...</option>
                    {reps
                      .filter((rep) => rep[`${domain === 'lead' ? 'lead' : domain}_access` as keyof InventoryRepresentative])
                      .map((rep) => <option key={rep.id} value={rep.id}>{rep.name} ({rep.username})</option>)}
                  </SelectInput>
                </FormField>
                <FormField label="Reason (optional)">
                  <TextInput value={reason} onInput={(e) => setReason((e.target as HTMLInputElement).value)} placeholder="Territory coverage" />
                </FormField>
                <div class="flex flex-col gap-2 pb-1">
                  <label class="flex items-center gap-2 text-sm">
                    <input type="checkbox" class="checkbox checkbox-sm" checked={transfer} onChange={(e) => setTransfer((e.target as HTMLInputElement).checked)} />
                    Transfer commitments
                  </label>
                  <Button variant="primary" size="sm" loading={busy} disabled={selected.length === 0 || !target} onClick={() => void submitReassign()} data-testid="workload-reassign">
                    Reassign Selected ({selected.length})
                  </Button>
                </div>
              </div>
              <div class="overflow-x-auto mt-3">
                <table class="table table-sm">
                  <thead>
                    <tr>
                      <th>
                        <input
                          type="checkbox"
                          class="checkbox checkbox-sm"
                          checked={attention.length > 0 && selected.length === attention.length}
                          onChange={(e) => setSelected((e.target as HTMLInputElement).checked ? attention.map((a) => a.id) : [])}
                        />
                      </th>
                      <th>Contact</th>
                      <th>Phone</th>
                      <th>Former representative</th>
                      <th>State</th>
                    </tr>
                  </thead>
                  <tbody>
                    {attention.map((row) => (
                      <tr key={row.id}>
                        <td>
                          <input
                            type="checkbox"
                            class="checkbox checkbox-sm"
                            checked={selected.includes(row.id)}
                            onChange={() => setSelected((prev) => prev.includes(row.id) ? prev.filter((x) => x !== row.id) : [...prev, row.id])}
                          />
                        </td>
                        <td class="font-medium">{row.name || 'Unnamed'}</td>
                        <td>{row.phone || '—'}</td>
                        <td>{row.owner_username || row.owner_name || '—'}</td>
                        <td><Badge variant="neutral">{row.inventory_state || row.status || '—'}</Badge></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
