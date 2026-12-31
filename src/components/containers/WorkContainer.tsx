/**
 * frontend/src/components/containers/WorkContainer.tsx
 *
 * My Work — assigned contacts, retries, commitments and relationships.
 * Filters are applied server-side and encoded into Power Dialer queue scope.
 */

import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useLocation } from 'wouter-preact';
import {
  apiClearWorkCallAgain,
  apiGetWorkItems,
  apiGetWorkSummary,
  apiListInventoryCampaigns,
  apiListInventoryRepresentatives,
  apiMarkWorkCallAgain,
  apiParkWorkContact,
  apiReassignInventory,
  apiReturnUntouched,
  apiUnparkWorkContact,
  type InventoryCampaign,
  type InventoryDomain,
  type InventoryRepresentative,
  type WorkItem,
  type WorkListResponse,
  type WorkSummary,
} from '../../api/client';
import { usePhase3Config } from '../../hooks/usePhase3Config';
import { HandoffInbox } from './HandoffInbox';
import { DealHandoffInbox } from '../presenters/DealHandoffInbox';
import { authState, canAccessAgents, canAccessBuyers, canAccessProspects, isAdmin } from '../../lib/auth';
import {
  continuousPreferenceKeys,
  encodeWorkQueueKey,
  formatOutcomeLabel,
  formatRetryWindow,
  formatSourceLabel,
} from '../../lib/workQueues';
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
  Pagination,
  SelectInput,
  TextInput,
} from '../ui';

const DOMAIN_META: Record<InventoryDomain, { label: string; dialerType: string }> = {
  agent: { label: 'Agents', dialerType: 'agent' },
  buyer: { label: 'Buyers', dialerType: 'buyer' },
  lead: { label: 'Seller Prospects', dialerType: 'prospect' },
};

interface QueueDef {
  key: string;
  label: string;
  countKey: string;
  empty: string;
}

function queueGroups(domain: InventoryDomain): { title: string; queues: QueueDef[] }[] {
  const workspace: QueueDef[] = [
    { key: 'work_queue', label: 'My Work Queue', countKey: 'work_queue', empty: 'No ready contacts. Pull more from Shared Inventory when needed.' },
    { key: 'blocked', label: 'Blocked / Waiting', countKey: 'blocked', empty: 'No blocked contacts.' },
    { key: 'no_answer', label: 'No Answer', countKey: 'no_answer', empty: 'No contacts waiting for a retry.' },
    { key: 'call_again', label: 'Call Again', countKey: 'call_again', empty: 'No Call Again contacts.' },
    { key: 'needs_followup', label: 'Needs Follow-up', countKey: 'needs_followup', empty: 'No contacts need a decision.' },
    { key: 'followups_due', label: 'Follow-ups Due', countKey: 'followups_due', empty: 'No follow-ups due in the next 7 days.' },
    { key: 'overdue', label: 'Overdue', countKey: 'overdue', empty: 'Nothing overdue.' },
    { key: 'parked', label: 'Parked', countKey: 'parked', empty: 'No parked contacts.' },
  ];
  const groups = [{ title: 'Workspace', queues: workspace }];
  if (domain !== 'lead') {
    groups.push({
      title: 'Relationships',
      queues: [
        { key: 'relationship_nurture', label: 'Nurture', countKey: 'relationships.nurture', empty: 'No Nurture relationships.' },
        { key: 'relationship_active', label: 'Active', countKey: 'relationships.active', empty: 'No Active relationships.' },
        { key: 'relationship_dormant', label: 'Dormant', countKey: 'relationships.dormant', empty: 'No Dormant relationships.' },
        { key: 'check_in_due', label: 'Check-in Due', countKey: 'check_in_due', empty: 'No check-ins due.' },
      ],
    });
  }
  groups.push({
    title: 'Other',
    queues: [
      { key: 'not_interested', label: 'Not Interested', countKey: 'not_interested', empty: 'No Not Interested contacts.' },
    ],
  });
  return groups;
}

const QUEUE_DESCRIPTIONS: Record<string, string> = {
  work_queue: 'Contacts assigned to you and ready for first outreach.',
  blocked: 'Assigned and not yet reached, waiting on a hold, commitment or buyer status.',
  no_answer: 'No Answer, Voicemail or Busy attempts below the two-attempt cap.',
  call_again: 'Manually marked for another call. Retry window does not block Call Again.',
  needs_followup: 'Worked contacts that need a decision: Call Again, Park, Disqualify or schedule follow-up.',
  followups_due: 'Upcoming scheduled follow-ups, callbacks and text obligations assigned to you.',
  overdue: 'Past-due follow-ups, callbacks and text obligations assigned to you.',
  parked: 'Contacts you parked for later.',
  relationship_nurture: 'Established Nurture relationships you own.',
  relationship_active: 'Established Active relationships you own.',
  relationship_dormant: 'Established Dormant relationships you own.',
  check_in_due: 'Relationships with a check-in date due or overdue.',
  not_interested: 'Latest completed outcome was Not Interested.',
};

function getCount(summary: WorkSummary | null, countKey: string): number {
  if (!summary) return 0;
  if (!countKey.includes('.')) return Number((summary.counts as unknown as Record<string, unknown>)[countKey] ?? 0);
  const [a, b] = countKey.split('.');
  const rel = (summary.counts as unknown as Record<string, Record<string, number>>)[a];
  return Number(rel?.[b] ?? 0);
}

function detailHref(domain: InventoryDomain, id: string): string {
  if (domain === 'agent') return `/agents?agent=${encodeURIComponent(id)}`;
  if (domain === 'buyer') return `/buyers?buyer=${encodeURIComponent(id)}`;
  return `/leads/${encodeURIComponent(id)}`;
}

function isUntouchedItem(item: WorkItem): boolean {
  return (
    !item.first_outreach_completed_at &&
    !item.last_completed_outcome &&
    !item.no_contact_attempt_count &&
    !item.manual_call_again_at &&
    !item.parked_at
  );
}

export function WorkContainer({
  moduleMode = false,
  fixedDomain,
  refreshSignal,
}: {
  moduleMode?: boolean;
  fixedDomain?: InventoryDomain;
  refreshSignal?: number;
} = {}) {
  const [, navigate] = useLocation();
  const { isLoading, error: configError, workQueuesEnabled, phase3, refetch: refetchConfig } = usePhase3Config();
  const profile = authState.value.profile;
  const isManager = isAdmin.value || profile?.role === 'manager';
  const initialParams = new URLSearchParams(window.location.search);
  const availableDomains = useMemo<InventoryDomain[]>(() => {
    if (moduleMode && fixedDomain) return [fixedDomain];
    const domains: InventoryDomain[] = [];
    if (canAccessAgents.value) domains.push('agent');
    if (canAccessBuyers.value) domains.push('buyer');
    if (canAccessProspects.value) domains.push('lead');
    return domains;
  }, [moduleMode, fixedDomain, canAccessAgents.value, canAccessBuyers.value, canAccessProspects.value]);

  const requestedDomain = initialParams.get('domain') as InventoryDomain | null;
  const [domain, setDomain] = useState<InventoryDomain>(
    moduleMode && fixedDomain
      ? fixedDomain
      : requestedDomain && availableDomains.includes(requestedDomain)
        ? requestedDomain
        : (availableDomains[0] || 'agent'),
  );
  const [queue, setQueue] = useState<string>(initialParams.get('queue') || 'work_queue');
  const [search, setSearch] = useState(initialParams.get('search') || '');
  const [market, setMarket] = useState(initialParams.get('market') || '');
  const [campaignId, setCampaignId] = useState(initialParams.get('campaign_id') || '');
  const [source, setSource] = useState(initialParams.get('source') || '');
  const [method, setMethod] = useState(initialParams.get('method') || '');
  const [status, setStatus] = useState(initialParams.get('status') || '');
  const [outcome, setOutcome] = useState(initialParams.get('outcome') || '');
  const [sort, setSort] = useState(initialParams.get('sort') || '');
  const [direction, setDirection] = useState(initialParams.get('direction') || 'asc');
  const [summary, setSummary] = useState<WorkSummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [list, setList] = useState<WorkListResponse | null>(null);
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [parkTarget, setParkTarget] = useState<WorkItem | null>(null);
  const [parkNote, setParkNote] = useState('');
  const [parkFollowUp, setParkFollowUp] = useState('');
  const [parkBusy, setParkBusy] = useState(false);
  const [campaigns, setCampaigns] = useState<InventoryCampaign[]>([]);
  const [reps, setReps] = useState<InventoryRepresentative[]>([]);
  const [reassignOpen, setReassignOpen] = useState(false);
  const [reassignTarget, setReassignTarget] = useState('');
  const [reassignTransfer, setReassignTransfer] = useState(true);
  const [reassignReason, setReassignReason] = useState('');
  const [continuousCampaigns, setContinuousCampaigns] = useState<InventoryCampaign[]>([]);
  const [continuousCampaignId, setContinuousCampaignId] = useState('');
  const [continuousEnabled, setContinuousEnabled] = useState(false);
  const prefKeys = continuousPreferenceKeys(domain, profile?.organization?.id, profile?.id);

  const groups = useMemo(() => queueGroups(domain), [domain]);
  const allQueues = useMemo(() => groups.flatMap((g) => g.queues), [groups]);
  const currentQueue = allQueues.find((q) => q.key === queue) || allQueues[0];
  const hasActiveFilters = Boolean(search || market || campaignId || source || method || status || outcome);

  useEffect(() => {
    if (availableDomains.length > 0 && !availableDomains.includes(domain)) setDomain(availableDomains[0]);
  }, [availableDomains, domain]);

  useEffect(() => {
    if (!workQueuesEnabled) return;
    const params = new URLSearchParams();
    params.set('domain', domain);
    params.set('queue', queue);
    if (search.trim()) params.set('search', search.trim());
    if (market.trim()) params.set('market', market.trim());
    if (campaignId) params.set('campaign_id', campaignId);
    if (source) params.set('source', source);
    if (method) params.set('method', method);
    if (status) params.set('status', status);
    if (outcome) params.set('outcome', outcome);
    if (sort) params.set('sort', sort);
    if (direction && direction !== 'asc') params.set('direction', direction);
    window.history.replaceState(null, '', `/work?${params.toString()}`);
    setPage(1);
    setSelectedIds([]);
    setNotice(null);
    setActionError(null);
  }, [domain, queue, search, market, campaignId, source, method, status, outcome, sort, direction, workQueuesEnabled]);

  useEffect(() => {
    if (!workQueuesEnabled) return;
    setSelectedIds([]);
    setPage(1);
  }, [queue, domain]);

  useEffect(() => {
    if (!workQueuesEnabled) return;
    setContinuousEnabled(window.localStorage.getItem(prefKeys.enabled) === '1');
    setContinuousCampaignId(window.localStorage.getItem(prefKeys.campaign) || '');
    void apiListInventoryCampaigns(domain, true)
      .then((res) => setCampaigns(Array.isArray(res?.items) ? res.items : []))
      .catch(() => setCampaigns([]));
    if (phase3.config.continuous_allocation_enabled) {
      void apiListInventoryCampaigns(domain, false)
        .then((res) => setContinuousCampaigns((Array.isArray(res?.items) ? res.items : []).filter((c) => c.counts.available > 0)))
        .catch(() => setContinuousCampaigns([]));
    } else {
      setContinuousCampaigns([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [domain, workQueuesEnabled, phase3.config.continuous_allocation_enabled, prefKeys.enabled, prefKeys.campaign]);

  useEffect(() => {
    if (!isManager || !workQueuesEnabled) return;
    void apiListInventoryRepresentatives()
      .then((res) => setReps(Array.isArray(res?.items) ? res.items : []))
      .catch(() => setReps([]));
  }, [isManager, workQueuesEnabled]);

  const summaryReqRef = useRef(0);
  const listReqRef = useRef(0);

  async function loadSummary() {
    if (!workQueuesEnabled) return;
    const seq = ++summaryReqRef.current;
    setSummaryLoading(true);
    setSummaryError(null);
    try {
      const next = await apiGetWorkSummary(domain);
      if (summaryReqRef.current !== seq) return;
      setSummary(next);
      const keys = queueGroups(domain).flatMap((g) => g.queues.map((q) => q.key));
      if (!keys.includes(queue)) setQueue(keys[0]);
    } catch (err) {
      if (summaryReqRef.current !== seq) return;
      setSummaryError((err as Error).message || 'Could not load queue counts.');
    } finally {
      if (summaryReqRef.current === seq) {
        setSummaryLoading(false);
      }
    }
  }

  async function loadList() {
    if (!workQueuesEnabled) return;
    const seq = ++listReqRef.current;
    setListLoading(true);
    setListError(null);
    try {
      const res = await apiGetWorkItems(domain, queue, {
        page, per_page: 25, search: search.trim() || undefined, market: market.trim() || undefined,
        campaign_id: campaignId || undefined, source: source || undefined, method: method || undefined,
        status: status || undefined, outcome: outcome || undefined, sort: sort || undefined,
        direction: sort ? direction : undefined,
      });
      if (listReqRef.current !== seq) return;
      setList(res);
    } catch (err) {
      if (listReqRef.current !== seq) return;
      setListError((err as Error).message || 'Could not load this queue.');
      setList(null);
    } finally {
      if (listReqRef.current === seq) {
        setListLoading(false);
      }
    }
  }

  useEffect(() => {
    void loadSummary();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [domain, workQueuesEnabled]);

  useEffect(() => {
    void loadList();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [domain, queue, page, search, market, campaignId, source, method, status, outcome, sort, direction, workQueuesEnabled]);

  const lastRefreshSignalRef = useRef(refreshSignal);
  useEffect(() => {
    if (refreshSignal === undefined) return;
    if (lastRefreshSignalRef.current === refreshSignal) return;
    lastRefreshSignalRef.current = refreshSignal;
    void refreshAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshSignal]);

  async function refreshAll() {
    await loadSummary();
    await loadList();
  }

  function clearFilters() {
    setSearch(''); setMarket(''); setCampaignId(''); setSource(''); setMethod('');
    setStatus(''); setOutcome(''); setSort(''); setDirection('asc');
  }

  function toggleAll(checked: boolean) {
    setSelectedIds(checked && list ? list.items.map((i) => i.id) : []);
  }

  function toggleOne(id: string) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function dialScope(selectedOnly: boolean) {
    if (!list?.dialer_queue_key) return;
    const filters: Record<string, unknown> = {};
    if (search.trim()) filters.search = search.trim();
    if (market.trim()) filters.market = market.trim();
    if (campaignId) filters.campaign_id = campaignId;
    if (source) filters.source = source;
    if (method) filters.method = method;
    if (status) filters.status = status;
    if (outcome) filters.outcome = outcome;
    if (selectedOnly && selectedIds.length > 0) filters.entity_ids = selectedIds;
    const encoded = encodeWorkQueueKey(list.dialer_queue_key, filters);
    navigate(`/dialer/${encodeURIComponent(encoded)}?type=${DOMAIN_META[domain].dialerType}&mode=mine`);
  }

  async function handleCallAgain(item: WorkItem) {
    setBusy(`ca-${item.id}`);
    setActionError(null);
    try {
      await apiMarkWorkCallAgain(domain, item.id);
      setNotice(`${item.name || 'Contact'} moved to Call Again.`);
      await refreshAll();
    } catch (err) {
      setActionError((err as Error).message || 'Could not move contact to Call Again.');
    } finally { setBusy(null); }
  }

  async function handleClearCallAgain(item: WorkItem) {
    setBusy(`clear-ca-${item.id}`);
    setActionError(null);
    try {
      await apiClearWorkCallAgain(domain, item.id);
      setNotice(`${item.name || 'Contact'} returned to its normal queue.`);
      await refreshAll();
    } catch (err) {
      setActionError((err as Error).message || 'Could not clear Call Again.');
    } finally { setBusy(null); }
  }

  async function handleUnpark(item: WorkItem) {
    setBusy(`unpark-${item.id}`);
    setActionError(null);
    try {
      await apiUnparkWorkContact(domain, item.id);
      setNotice(`${item.name || 'Contact'} moved back to active work.`);
      await refreshAll();
    } catch (err) {
      setActionError((err as Error).message || 'Could not unpark contact.');
    } finally { setBusy(null); }
  }

  async function submitPark() {
    if (!parkTarget) return;
    setParkBusy(true);
    setActionError(null);
    try {
      await apiParkWorkContact(domain, parkTarget.id, {
        note: parkNote.trim() || undefined,
        follow_up_at: parkFollowUp.trim() ? new Date(parkFollowUp).toISOString() : undefined,
      });
      setNotice(`${parkTarget.name || 'Contact'} parked.`);
      setParkTarget(null);
      await refreshAll();
    } catch (err) {
      setActionError((err as Error).message || 'Could not park contact.');
    } finally { setParkBusy(false); }
  }

  async function handleReturnSelected() {
    if (selectedIds.length === 0) return;
    setBusy('return');
    setActionError(null);
    try {
      const res = await apiReturnUntouched({ domain, entity_ids: selectedIds, reason: 'Returned untouched from My Work' });
      setNotice(`Returned ${res.returned_count} untouched contact(s) to Shared Inventory.`);
      if (res.skipped?.length) {
        setActionError(`${res.skipped.length} skipped: ${res.skipped.map((s) => s.reason.replace(/_/g, ' ')).join(', ')}`);
      }
      setSelectedIds([]);
      await refreshAll();
    } catch (err) {
      setActionError((err as Error).message || 'Could not return contacts.');
    } finally { setBusy(null); }
  }

  async function submitReassign() {
    if (!reassignTarget || selectedIds.length === 0) return;
    setBusy('reassign');
    setActionError(null);
    try {
      const res = await apiReassignInventory({
        domain, entity_ids: selectedIds, target_operator_id: reassignTarget,
        transfer_commitments: reassignTransfer, reason: reassignReason.trim() || undefined,
      });
      setNotice(`Reassigned ${res.reassigned_count} contact(s).`);
      if (res.skipped?.length) {
        setActionError(`${res.skipped.length} skipped: ${res.skipped.map((s) => s.reason.replace(/_/g, ' ')).join(', ')}`);
      }
      setReassignOpen(false);
      setSelectedIds([]);
      await refreshAll();
    } catch (err) {
      setActionError((err as Error).message || 'Could not reassign contacts.');
    } finally { setBusy(null); }
  }

  if (isLoading) return <LoadingBlock message="Loading My Work..." />;
  if (configError) {
    return (
      <div class={moduleMode ? 'space-y-2' : 'p-4 space-y-2'}>
        <Alert variant="error">{configError}</Alert>
        <Button size="xs" variant="ghost" outline onClick={() => void refetchConfig()} data-testid="work-config-retry">
          Retry
        </Button>
      </div>
    );
  }
  if (!workQueuesEnabled) {
    return (
      <div class="p-4">
        <EmptyState>
          <div class="font-medium text-base-content/70">My Work is not available</div>
          <div class="text-sm mt-1">Personal work queues are disabled in this environment.</div>
        </EmptyState>
      </div>
    );
  }
  if (availableDomains.length === 0) {
    return (
      <div class="p-4">
        <EmptyState>
          <div class="font-medium text-base-content/70">No contact domains available</div>
        </EmptyState>
      </div>
    );
  }

  const selectedItems = (list?.items || []).filter((i) => selectedIds.includes(i.id));
  const untouchedSelected = selectedItems.filter(isUntouchedItem);
  const canDial = Boolean(list?.dialer_queue_key) && (list?.total ?? 0) > 0;
  const continuousConfigured = Boolean(continuousEnabled && continuousCampaignId);
  const currentReadyCount = queue === 'work_queue'
    ? (summary?.counts.work_queue_ready ?? 0)
    : queue === 'no_answer'
      ? (summary?.counts.no_answer_ready ?? 0)
      : queue === 'call_again'
        ? (summary?.counts.call_again_ready ?? 0)
        : (summary?.counts.work_queue_ready ?? 0);

  return (
    <div class={moduleMode ? 'space-y-4' : 'p-4 space-y-4 max-w-[1800px] mx-auto'} data-testid="work-page">
      {!moduleMode && (
        <PageHeader
          title="My Work"
          subtitle="Manage your assigned contacts, retries and follow-ups."
          actions={
            <div class="flex flex-wrap items-center gap-2">
              {workQueuesEnabled ? (
                <Button outline size="sm" onClick={() => navigate('/inventory')}>Shared Inventory</Button>
              ) : null}
              <Button variant="ghost" size="sm" onClick={() => void refreshAll()} loading={summaryLoading}>Refresh</Button>
            </div>
          }
        />
      )}

      {!moduleMode && canAccessProspects.value && <HandoffInbox />}

      {!moduleMode && <DealHandoffInbox />}

      <div class="flex flex-wrap items-center justify-between gap-3">
        {!moduleMode && (
          <div role="tablist" class="tabs tabs-boxed w-fit">
            {availableDomains.map((d) => (
              <button
                key={d}
                type="button"
                role="tab"
                class={`tab ${domain === d ? 'tab-active' : ''}`}
                onClick={() => { setDomain(d); setQueue('work_queue'); clearFilters(); }}
                data-testid={`work-domain-${d}`}
              >
                {DOMAIN_META[d].label}
              </button>
            ))}
          </div>
        )}
        <div class="text-xs text-base-content/60">
          Retries unlock after {formatRetryWindow(phase3.config.retry_interval_minutes)} Â· {phase3.config.no_contact_attempt_cap} attempts before follow-up review
        </div>
        {moduleMode && (
          <Button variant="ghost" size="xs" onClick={() => void refreshAll()} loading={summaryLoading}>
            Refresh
          </Button>
        )}
      </div>

      {notice ? <Alert variant="success" class="alert-soft">{notice}</Alert> : null}
      {actionError ? <Alert variant="error">{actionError}</Alert> : null}
      {summaryError ? (
        <div class="flex items-center justify-between gap-2">
          <Alert variant="error">{summaryError}</Alert>
          <Button size="xs" variant="ghost" outline onClick={() => void refreshAll()}>Retry</Button>
        </div>
      ) : null}

      <details class="collapse collapse-arrow border border-base-300 bg-base-100 rounded-box" open={continuousConfigured}>
        <summary class="collapse-title text-sm font-medium py-2 min-h-0">
          Auto-pull settings {continuousConfigured ? <Badge variant="success" size="sm">On</Badge> : <Badge variant="ghost" size="sm">Off</Badge>}
        </summary>
        <div class="collapse-content text-sm">
          {phase3.config.continuous_allocation_enabled ? (
            <div class="flex flex-wrap items-end gap-4">
              <label class="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  class="checkbox checkbox-sm"
                  checked={continuousEnabled}
                  onChange={(e) => {
                    const checked = (e.target as HTMLInputElement).checked;
                    setContinuousEnabled(checked);
                    window.localStorage.setItem(prefKeys.enabled, checked ? '1' : '0');
                  }}
                  data-testid="continuous-allocation-enabled"
                />
                <span>When my Work Queue is empty while dialing, pull the next batch automatically</span>
              </label>
              <label class="flex items-center gap-2">
                <span class="text-base-content/70">Pull from</span>
                <select
                  class="select select-bordered select-sm"
                  value={continuousCampaignId}
                  onChange={(e) => {
                    const val = (e.target as HTMLSelectElement).value;
                    setContinuousCampaignId(val);
                    window.localStorage.setItem(prefKeys.campaign, val);
                  }}
                  data-testid="continuous-allocation-campaign"
                >
                  <option value="">Choose campaign...</option>
                  {continuousCampaigns.map((c) => (
                    <option key={c.id} value={c.id}>{c.name} ({c.counts.available} available)</option>
                  ))}
                </select>
              </label>
              <span class="text-xs text-base-content/60 pb-2">
                Up to {phase3.config.continuous_allocation_batch_size} contacts per pull, within your {phase3.config.allocation_cap}-contact limit. Allocations stay assigned if you sign out.
              </span>
            </div>
          ) : (
            <div class="text-base-content/60">Auto-pull is not enabled for this organization.</div>
          )}
        </div>
      </details>

      <div class="grid grid-cols-1 xl:grid-cols-[290px_minmax(0,1fr)] gap-4 items-start">
        <aside class="space-y-3 xl:sticky xl:top-4">
          <Card>
            <CardBody class="p-3">
              <div class="text-xs uppercase tracking-wide text-base-content/60">Assigned — not started</div>
              <div class="text-2xl font-semibold" data-testid="assigned-unworked-total">{summary?.counts.unworked_assigned ?? 0}</div>
              <div class="text-xs text-base-content/60 mt-1">
                {summary?.counts.work_queue_ready ?? 0} ready · {summary?.counts.blocked ?? 0} blocked/waiting
              </div>
            </CardBody>
          </Card>
          {summaryLoading && !summary ? (
            <LoadingBlock message="Loading queues..." />
          ) : (
            groups.map((group) => (
              <Card key={group.title}>
                <CardBody class="p-3">
                  <div class="text-xs font-semibold uppercase tracking-wide text-base-content/60 mb-1.5">{group.title}</div>
                  <nav class="space-y-1">
                    {group.queues.map((q) => {
                      const count = getCount(summary, q.countKey);
                      const active = queue === q.key;
                      return (
                        <button
                          key={q.key}
                          type="button"
                          class={`flex w-full items-center justify-between rounded-box px-2 py-1.5 text-left text-sm ${active ? 'bg-primary/10 text-primary font-semibold' : 'hover:bg-base-200'}`}
                          onClick={() => setQueue(q.key)}
                          data-testid={`work-queue-${q.key}`}
                        >
                          <span>{q.label}</span>
                          <Badge variant={count > 0 ? (q.key === 'overdue' ? 'error' : 'neutral') : 'ghost'} size="sm">{count}</Badge>
                        </button>
                      );
                    })}
                  </nav>
                </CardBody>
              </Card>
            ))
          )}
        </aside>

        <section class="min-w-0 space-y-3">
          <Card>
            <CardBody class="p-4">
              <div class="flex flex-wrap items-start justify-between gap-3">
                <div class="min-w-0">
                  <h2 class="text-lg font-semibold">{currentQueue?.label}</h2>
                  <p class="text-sm text-base-content/65">{QUEUE_DESCRIPTIONS[currentQueue?.key || ''] || ''}</p>
                </div>
                <div class="flex flex-wrap gap-2">
                  {selectedIds.length > 0 && list?.dialer_queue_key ? (
                    <Button variant="primary" size="sm" onClick={() => dialScope(true)} data-testid="dial-selected">
                      Dial Selected ({selectedIds.length})
                    </Button>
                  ) : null}
                  {canDial ? (
                    <Button variant="primary" size="sm" outline={selectedIds.length > 0} onClick={() => dialScope(false)} data-testid="start-queue-dialing">
                      {hasActiveFilters ? 'Dial Filtered Results' : 'Start Power Dialing'}
                    </Button>
                  ) : null}
                </div>
              </div>
              {hasActiveFilters ? (
                <div class="flex flex-wrap gap-2 mt-3 text-xs">
                  {search.trim() ? <Badge variant="info">Search: {search.trim()}</Badge> : null}
                  {market.trim() ? <Badge variant="info">Market: {market.trim()}</Badge> : null}
                  {campaignId ? <Badge variant="info">Campaign: {campaigns.find((c) => c.id === campaignId)?.name || 'Selected'}</Badge> : null}
                  {source ? <Badge variant="info">Source: {formatSourceLabel(source)}</Badge> : null}
                  {method ? <Badge variant="info">Method: {method}</Badge> : null}
                  {status ? <Badge variant="info">Status: {status}</Badge> : null}
                  {outcome ? <Badge variant="info">Outcome: {outcome === 'none' ? 'Not reached' : formatOutcomeLabel(outcome)}</Badge> : null}
                  <Button variant="ghost" size="xs" onClick={clearFilters}>Clear filters</Button>
                </div>
              ) : null}
              {queue === 'followups_due' || queue === 'overdue' ? (
                <div class="text-xs text-base-content/60 mt-2">
                  Callbacks and texts are completed in Calls and Messages. Only commitments assigned to you appear here.
                </div>
              ) : null}
            </CardBody>
          </Card>

          <Card>
            <CardBody class="p-3 space-y-3">
              <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                <FormField label="Search">
                  <TextInput value={search} onInput={(e) => setSearch((e.target as HTMLInputElement).value)} placeholder="Name, phone or email" data-testid="work-search" />
                </FormField>
                <FormField label="Market">
                  <TextInput value={market} onInput={(e) => setMarket((e.target as HTMLInputElement).value)} placeholder="City or state" data-testid="work-market-filter" />
                </FormField>
                <FormField label="Original campaign">
                  <SelectInput value={campaignId} onChange={(e) => setCampaignId((e.target as HTMLSelectElement).value)} data-testid="work-campaign-filter">
                    <option value="">All campaigns</option>
                    {campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </SelectInput>
                </FormField>
                <FormField label="Acquisition source">
                  <SelectInput value={source} onChange={(e) => setSource((e.target as HTMLSelectElement).value)}>
                    <option value="">All sources</option>
                    {Array.from(new Set(campaigns.map((c) => c.source_channel).filter(Boolean) as string[])).map((s) => (
                      <option key={s} value={s.toLowerCase()}>{formatSourceLabel(s)}</option>
                    ))}
                    <option value="zillow">Zillow</option>
                    <option value="homes.com">Homes.com</option>
                    <option value="propwire">PropWire</option>
                    <option value="manual">Manual</option>
                  </SelectInput>
                </FormField>
                <FormField label="Acquisition method">
                  <SelectInput value={method} onChange={(e) => setMethod((e.target as HTMLSelectElement).value)}>
                    <option value="">All methods</option>
                    <option value="listing_scrape">Listing scrape</option>
                    <option value="directory_scrape">Directory scrape</option>
                    <option value="csv_import">CSV import</option>
                    <option value="manual">Manual</option>
                    <option value="website_registration">Website registration</option>
                  </SelectInput>
                </FormField>
                <FormField label="Status">
                  <SelectInput value={status} onChange={(e) => setStatus((e.target as HTMLSelectElement).value)}>
                    <option value="">All statuses</option>
                    {domain === 'lead' ? (
                      <>
                        <option value="Prospect">Prospect</option>
                        <option value="Ingested">Ingested</option>
                        <option value="Offer Submitted">Offer Submitted</option>
                        <option value="Under Contract">Under Contract</option>
                      </>
                    ) : (
                      <>
                        <option value="Cold">Cold</option>
                        <option value="Nurture">Nurture</option>
                        <option value="Active">Active</option>
                        <option value="Dormant">Dormant</option>
                        <option value="Disqualified">Disqualified</option>
                      </>
                    )}
                  </SelectInput>
                </FormField>
                <FormField label="Outcome">
                  <SelectInput value={outcome} onChange={(e) => setOutcome((e.target as HTMLSelectElement).value)}>
                    <option value="">Any outcome</option>
                    <option value="none">Not reached</option>
                    <option value="no_answer">No Answer</option>
                    <option value="voicemail">Voicemail</option>
                    <option value="busy">Busy</option>
                    <option value="brief_contact">Brief Contact</option>
                    <option value="productive_conversation">Productive Conversation</option>
                    <option value="requested_callback">Requested Callback</option>
                    <option value="not_interested">Not Interested</option>
                    <option value="wrong_number">Wrong Number</option>
                    <option value="inbound_engagement">Inbound Engagement</option>
                  </SelectInput>
                </FormField>
                <FormField label="Sort by">
                  <SelectInput value={sort} onChange={(e) => setSort((e.target as HTMLSelectElement).value)}>
                    <option value="">Queue order</option>
                    <option value="allocation_date">Allocation date</option>
                    <option value="last_attempt">Last attempt</option>
                    <option value="readiness">Readiness</option>
                    <option value="due">Commitment due</option>
                    <option value="name">Name</option>
                  </SelectInput>
                </FormField>
              </div>
              {sort ? (
                <div class="flex items-center gap-2 text-sm">
                  <span class="text-base-content/60">Direction</span>
                  <Button variant="ghost" size="xs" outline={direction === 'asc'} onClick={() => setDirection('asc')}>Oldest / A–Z first</Button>
                  <Button variant="ghost" size="xs" outline={direction === 'desc'} onClick={() => setDirection('desc')}>Newest / Z–A first</Button>
                </div>
              ) : null}

              {selectedIds.length > 0 ? (
                <div class="flex flex-wrap items-center gap-2 rounded-box border border-base-300 bg-base-200/50 p-2 text-sm">
                  <span class="font-medium">{selectedIds.length} selected</span>
                  {untouchedSelected.length > 0 ? (
                    <Button variant="ghost" size="sm" loading={busy === 'return'} onClick={() => void handleReturnSelected()}>
                      Return Untouched ({untouchedSelected.length})
                    </Button>
                  ) : null}
                  {isManager ? (
                    <Button variant="primary" size="sm" onClick={() => { setReassignTarget(''); setReassignTransfer(true); setReassignReason(''); setReassignOpen(true); }}>
                      Reassign Selected
                    </Button>
                  ) : null}
                  <Button variant="ghost" size="sm" onClick={() => setSelectedIds([])}>Clear</Button>
                </div>
              ) : null}

              {listError ? (
                <div class="flex items-center justify-between gap-2">
                  <Alert variant="error">{listError}</Alert>
                  <Button size="xs" variant="ghost" outline onClick={() => void refreshAll()}>Retry</Button>
                </div>
              ) : null}
              {listLoading ? (
                <LoadingBlock message="Loading contacts..." />
              ) : !list || list.items.length === 0 ? (
                <EmptyState>
                  <div class="font-medium text-base-content/70">{hasActiveFilters ? 'No contacts match these filters' : 'Nothing here right now'}</div>
                  <div class="text-sm mt-1 max-w-xl mx-auto">{hasActiveFilters ? 'Adjust or clear filters to see more of this queue.' : currentQueue?.empty}</div>
                </EmptyState>
              ) : (
                <>
                  <div class="overflow-x-auto rounded-box border border-base-300">
                    <table class="table table-sm min-w-[830px]">
                      <thead>
                        <tr>
                          <th class="w-10">
                            <input
                              type="checkbox"
                              class="checkbox checkbox-sm"
                              checked={list.items.length > 0 && selectedIds.length === list.items.length}
                              onChange={(e) => toggleAll((e.target as HTMLInputElement).checked)}
                              aria-label="Select all rows"
                            />
                          </th>
                          <th class="min-w-[180px]">Contact</th>
                          <th class="min-w-[110px]">Phone</th>
                          <th>Status / Outcome</th>
                          <th>Readiness</th>
                          <th class="min-w-[150px]">Assigned / Last attempt</th>
                          <th class="text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {list.items.map((item) => (
                          <tr key={item.id} data-testid={`work-item-${item.id}`}>
                            <td>
                              <input type="checkbox" class="checkbox checkbox-sm" checked={selectedIds.includes(item.id)} onChange={() => toggleOne(item.id)} aria-label={`Select ${item.name || 'contact'}`} />
                            </td>
                            <td>
                              <a class="link link-hover font-medium" href={detailHref(domain, item.id)}>{item.name || 'Unnamed'}</a>
                              <div class="text-xs text-base-content/55">
                                {[item.city, item.state].filter(Boolean).join(', ') || '—'} · {formatSourceLabel(item.acquisition_source)}
                              </div>
                            </td>
                            <td>{item.phone || '—'}</td>
                            <td>
                              <Badge variant={item.last_completed_outcome === 'not_interested' ? 'warning' : 'neutral'} size="sm">
                                {item.last_completed_outcome ? formatOutcomeLabel(item.last_completed_outcome) : item.status || 'Cold'}
                              </Badge>
                              {item.commitment_label ? (
                                <div class="text-xs text-base-content/65 mt-1">
                                  {item.commitment_label}
                                  {item.commitment_due_at ? ` · ${new Date(item.commitment_due_at).toLocaleString()}` : ''}
                                </div>
                              ) : null}
                            </td>
                            <td class="text-xs">
                              {item.exclusion_reason ? (
                                <span class="text-warning font-medium">{item.exclusion_reason}</span>
                              ) : (
                                <span class="text-success">Ready</span>
                              )}
                            </td>
                            <td class="text-xs whitespace-nowrap">
                              <div>Assigned {item.allocated_at ? new Date(item.allocated_at).toLocaleDateString() : '—'}</div>
                              <div class="text-base-content/55">Attempt {item.last_attempt_at ? new Date(item.last_attempt_at).toLocaleDateString() : '—'}</div>
                            </td>
                            <td class="text-right">
                              <div class="flex flex-wrap justify-end gap-1">
                                {item.commitment_action_url ? (
                                  <a class="btn btn-ghost btn-xs" href={item.commitment_action_url}>Open</a>
                                ) : null}
                                {queue === 'call_again' ? (
                                  <Button variant="ghost" size="xs" outline loading={busy === `clear-ca-${item.id}`} onClick={() => void handleClearCallAgain(item)}>Clear Call Again</Button>
                                ) : queue !== 'parked' && queue !== 'not_interested' ? (
                                  <Button variant="ghost" size="xs" loading={busy === `ca-${item.id}`} onClick={() => void handleCallAgain(item)}>Call Again</Button>
                                ) : null}
                                {queue === 'parked' ? (
                                  <Button variant="ghost" size="xs" outline loading={busy === `unpark-${item.id}`} onClick={() => void handleUnpark(item)}>Unpark</Button>
                                ) : queue !== 'not_interested' ? (
                                  <Button variant="ghost" size="xs" onClick={() => { setParkTarget(item); setParkNote(''); setParkFollowUp(''); }}>Park</Button>
                                ) : null}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-base-content/60">
                    <span>{list.total} contact{list.total === 1 ? '' : 's'} in this queue{hasActiveFilters ? ' with current filters' : ''}{queue === 'work_queue' ? '' : ` · ${currentReadyCount} ready to dial`}</span>
                    {list.total > 0 ? (
                      <Pagination page={list.page} totalPages={list.pages} onPageChange={(next) => setPage(next)} />
                    ) : null}
                  </div>
                </>
              )}
            </CardBody>
          </Card>
        </section>
      </div>

      <Modal open={Boolean(parkTarget)} onClose={() => { if (!parkBusy) setParkTarget(null); }} title={`Park ${parkTarget?.name || 'contact'}`}>
        <div class="space-y-3" data-testid="park-contact-modal">
          <p class="text-sm text-base-content/70">Parking removes this contact from active outreach until you unpark it.</p>
          <FormField label="Note (optional)">
            <TextInput value={parkNote} onInput={(e) => setParkNote((e.target as HTMLInputElement).value)} placeholder="Why are you parking this contact?" />
          </FormField>
          <FormField label="Follow-up date (optional)">
            <TextInput type="datetime-local" value={parkFollowUp} onInput={(e) => setParkFollowUp((e.target as HTMLInputElement).value)} />
          </FormField>
          {actionError ? <Alert variant="error">{actionError}</Alert> : null}
          <div class="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setParkTarget(null)} disabled={parkBusy}>Cancel</Button>
            <Button variant="primary" loading={parkBusy} onClick={() => void submitPark()} data-testid="confirm-park-contact">Park Contact</Button>
          </div>
        </div>
      </Modal>

      <Modal open={reassignOpen} onClose={() => { if (busy !== 'reassign') setReassignOpen(false); }} title={`Reassign ${selectedIds.length} contact(s)`}>
        <div class="space-y-3" data-testid="work-reassign-modal">
          <p class="text-sm text-base-content/70">Work state, history and outcomes stay intact. Worked contacts are not reset to initial work.</p>
          <FormField label="New representative">
            <SelectInput value={reassignTarget} onChange={(e) => setReassignTarget((e.target as HTMLSelectElement).value)}>
              <option value="">Choose representative...</option>
              {reps
                .filter((r) => r[`${domain === 'lead' ? 'lead' : domain}_access` as keyof InventoryRepresentative])
                .map((r) => <option key={r.id} value={r.id}>{r.name} ({r.username})</option>)}
            </SelectInput>
          </FormField>
          <label class="flex items-start gap-2 text-sm">
            <input type="checkbox" class="checkbox checkbox-sm mt-0.5" checked={reassignTransfer} onChange={(e) => setReassignTransfer((e.target as HTMLInputElement).checked)} />
            <span>Transfer open follow-ups, callbacks and text assignments</span>
          </label>
          <FormField label="Reason (optional)">
            <TextInput value={reassignReason} onInput={(e) => setReassignReason((e.target as HTMLInputElement).value)} placeholder="Territory coverage or workload balance" />
          </FormField>
          {actionError ? <Alert variant="error">{actionError}</Alert> : null}
          <div class="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setReassignOpen(false)} disabled={busy === 'reassign'}>Cancel</Button>
            <Button variant="primary" loading={busy === 'reassign'} disabled={!reassignTarget} onClick={() => void submitReassign()} data-testid="confirm-work-reassign">Reassign Contacts</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
