/**
 * frontend/src/components/containers/WorkContainer.tsx
 *
 * Phase 3 My Work workspace: domain tabs, dynamic personal queue sidebar,
 * item list and queue-specific actions. Power Dialer launches into synthetic
 * work queue keys handled by the dialer backend; shared inventory allocation
 * lives on /inventory.
 */

import { useEffect, useMemo, useState } from 'preact/hooks';
import { useLocation } from 'wouter-preact';
import {
  apiGetWorkItems,
  apiGetWorkSummary,
  apiListInventoryCampaigns,
  apiMarkWorkCallAgain,
  apiParkWorkContact,
  apiUnparkWorkContact,
  type InventoryCampaign,
  type InventoryDomain,
  type WorkItem,
  type WorkListResponse,
  type WorkSummary,
} from '../../api/client';
import { usePhase3Config } from '../../hooks/usePhase3Config';
import { canAccessAgents, canAccessBuyers, canAccessProspects } from '../../lib/auth';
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
  Modal,
  PageHeader,
  Pagination,
  TextInput,
} from '../ui';

const DOMAIN_META: Record<InventoryDomain, { label: string; dialerType: string }> = {
  agent: { label: 'Agents', dialerType: 'agent' },
  buyer: { label: 'Buyers', dialerType: 'buyer' },
  lead: { label: 'Seller Prospects', dialerType: 'prospect' },
};

const OUTCOME_LABELS: Record<string, string> = {
  no_answer: 'No Answer',
  voicemail: 'Voicemail',
  busy: 'Busy',
  wrong_number: 'Wrong Number',
  brief_contact: 'Brief Contact',
  productive_conversation: 'Productive Conversation',
  requested_callback: 'Requested Callback',
  not_interested: 'Not Interested',
  do_not_contact: 'Do Not Contact',
  inbound_engagement: 'Inbound Engagement',
  sms_outreach: 'Individual Text Sent',
  legacy_worked: 'Legacy Worked',
};

interface QueueDef {
  key: string;
  label: string;
  countKey: string;
  description: string;
  empty: string;
}

function queueGroups(domain: InventoryDomain): { title: string; queues: QueueDef[] }[] {
  const workspace: QueueDef[] = [
    { key: 'work_queue', label: 'My Work Queue', countKey: 'work_queue', description: 'Assigned to you, ready for first outreach.', empty: 'No ready contacts. Pull more from Shared Inventory when needed.' },
    { key: 'blocked', label: 'Blocked / Waiting', countKey: 'blocked', description: 'Assigned and unworked, temporarily unavailable (hold, commitment, buyer pause or missing phone).', empty: 'No blocked contacts.' },
    { key: 'no_answer', label: 'No Answer', countKey: 'no_answer', description: 'Completed No Answer, Voicemail or Busy attempts below the two-attempt cap; retry window enforced.', empty: 'No contacts waiting for a retry.' },
    { key: 'call_again', label: 'Call Again', countKey: 'call_again', description: 'Manually marked for a retry; retry-window exempt, safety checks still apply.', empty: 'No Call Again contacts.' },
    { key: 'needs_followup', label: 'Needs Follow-up / Decision', countKey: 'needs_followup', description: 'Reached the attempt cap or legacy worked state - choose Call Again, Park, Disqualify or relationship action.', empty: 'No contacts need a decision.' },
    { key: 'followups_due', label: 'Follow-ups Due', countKey: 'followups_due', description: 'Upcoming scheduled follow-ups, callbacks and due commitments.', empty: 'No follow-ups due in the next 7 days.' },
    { key: 'overdue', label: 'Overdue Work', countKey: 'overdue', description: 'Overdue follow-ups, callbacks and unanswered response obligations.', empty: 'Nothing overdue.' },
    { key: 'parked', label: 'Parked', countKey: 'parked', description: 'Manually parked with optional follow-up date (replaces seller Nurture list).', empty: 'No parked contacts.' },
  ];
  const groups = [{ title: 'My Workspace', queues: workspace }];
  if (domain !== 'lead') {
    groups.push({
      title: 'My Relationships',
      queues: [
        { key: 'relationship_nurture', label: 'Nurture', countKey: `relationships.nurture`, description: 'Established Nurture relationships you own.', empty: 'No Nurture relationships.' },
        { key: 'relationship_active', label: 'Active Relationships', countKey: 'relationships.active', description: 'Established Active relationships you own.', empty: 'No Active relationships.' },
        { key: 'relationship_dormant', label: 'Dormant', countKey: 'relationships.dormant', description: 'Established Dormant relationships you own.', empty: 'No Dormant relationships.' },
        { key: 'check_in_due', label: 'Check-in Due', countKey: 'check_in_due', description: 'Relationships with a check-in date due or overdue.', empty: 'No check-ins due.' },
      ],
    });
  }
  groups.push({
    title: 'Other Views',
    queues: [
      { key: 'not_interested', label: 'Not Interested', countKey: 'not_interested', description: 'Latest completed outcome was Not Interested. No automatic disqualification or redial.', empty: 'No Not Interested contacts.' },
    ],
  });
  return groups;
}

function getCount(summary: WorkSummary | null, countKey: string): number {
  if (!summary) return 0;
  if (!countKey.includes('.')) return Number((summary.counts as Record<string, unknown>)[countKey] ?? 0);
  const [a, b] = countKey.split('.');
  const rel = (summary.counts as unknown as Record<string, Record<string, number>>)[a];
  return Number(rel?.[b] ?? 0);
}

export function WorkContainer() {
  const [, navigate] = useLocation();
  const { isLoading, error: configError, workQueuesEnabled, phase3 } = usePhase3Config();
  const initialParams = new URLSearchParams(window.location.search);
  const availableDomains = useMemo<InventoryDomain[]>(() => {
    const domains: InventoryDomain[] = [];
    if (canAccessAgents.value) domains.push('agent');
    if (canAccessBuyers.value) domains.push('buyer');
    if (canAccessProspects.value) domains.push('lead');
    return domains;
  }, [canAccessAgents.value, canAccessBuyers.value, canAccessProspects.value]);

  const requestedDomain = initialParams.get('domain') as InventoryDomain | null;
  const [domain, setDomain] = useState<InventoryDomain>(
    requestedDomain && availableDomains.includes(requestedDomain) ? requestedDomain : (availableDomains[0] || 'agent'),
  );
  const [queue, setQueue] = useState<string>(initialParams.get('queue') || 'work_queue');
  const [summary, setSummary] = useState<WorkSummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [list, setList] = useState<WorkListResponse | null>(null);
  const [listLoading, setListLoading] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [parkTarget, setParkTarget] = useState<WorkItem | null>(null);
  const [parkNote, setParkNote] = useState('');
  const [parkFollowUp, setParkFollowUp] = useState('');
  const [parkBusy, setParkBusy] = useState(false);
  const [continuousCampaigns, setContinuousCampaigns] = useState<InventoryCampaign[]>([]);
  const [continuousCampaignId, setContinuousCampaignId] = useState('');
  const [continuousEnabled, setContinuousEnabled] = useState(false);

  const groups = useMemo(() => queueGroups(domain), [domain]);
  const allQueues = useMemo(() => groups.flatMap((g) => g.queues), [groups]);
  const currentQueue = allQueues.find((q) => q.key === queue) || allQueues[0];

  useEffect(() => {
    if (availableDomains.length > 0 && !availableDomains.includes(domain)) {
      setDomain(availableDomains[0]);
    }
  }, [availableDomains, domain]);

  useEffect(() => {
    if (!workQueuesEnabled) return;
    const params = new URLSearchParams(window.location.search);
    params.set('domain', domain);
    params.set('queue', queue);
    window.history.replaceState(null, '', `/work?${params.toString()}`);
    setPage(1);
    setList(null);
    setNotice(null);
    setActionError(null);
    setContinuousEnabled(window.localStorage.getItem(`phase3_continuous_enabled_${domain}`) === '1');
    setContinuousCampaignId(window.localStorage.getItem(`phase3_continuous_campaign_${domain}`) || '');
  }, [domain, queue, workQueuesEnabled]);

  useEffect(() => {
    if (!workQueuesEnabled || !phase3.config.continuous_allocation_enabled) {
      setContinuousCampaigns([]);
      return;
    }
    void apiListInventoryCampaigns(domain, false)
      .then((res) => setContinuousCampaigns((Array.isArray(res?.items) ? res.items : []).filter((c) => c.counts.available > 0)))
      .catch(() => setContinuousCampaigns([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [domain, workQueuesEnabled, phase3.config.continuous_allocation_enabled]);

  async function loadSummary() {
    if (!workQueuesEnabled) return;
    setSummaryLoading(true);
    setSummaryError(null);
    try {
      const next = await apiGetWorkSummary(domain);
      setSummary(next);
      const keys = queueGroups(domain).flatMap((g) => g.queues.map((q) => q.key));
      if (!keys.includes(queue)) setQueue(keys[0]);
    } catch (err) {
      setSummaryError((err as Error).message || 'Could not load work queue summary.');
    } finally {
      setSummaryLoading(false);
    }
  }

  async function loadList() {
    if (!workQueuesEnabled) return;
    setListLoading(true);
    setListError(null);
    try {
      const res = await apiGetWorkItems(domain, queue, { page, per_page: 25 });
      setList(res);
    } catch (err) {
      setListError((err as Error).message || 'Could not load this queue.');
      setList(null);
    } finally {
      setListLoading(false);
    }
  }

  useEffect(() => {
    void loadSummary();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [domain, workQueuesEnabled]);

  useEffect(() => {
    void loadList();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [domain, queue, page, workQueuesEnabled]);

  async function refreshAfterAction() {
    await loadSummary();
    await loadList();
  }

  async function handleCallAgain(item: WorkItem) {
    setBusy(`ca-${item.id}`);
    setActionError(null);
    try {
      await apiMarkWorkCallAgain(domain, item.id);
      setNotice(`${item.name || 'Contact'} moved to Call Again.`);
      await refreshAfterAction();
    } catch (err) {
      setActionError((err as Error).message || 'Could not move contact to Call Again.');
    } finally {
      setBusy(null);
    }
  }

  async function handleUnpark(item: WorkItem) {
    setBusy(`unpark-${item.id}`);
    setActionError(null);
    try {
      await apiUnparkWorkContact(domain, item.id);
      setNotice(`${item.name || 'Contact'} unparked.`);
      await refreshAfterAction();
    } catch (err) {
      setActionError((err as Error).message || 'Could not unpark contact.');
    } finally {
      setBusy(null);
    }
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
      await refreshAfterAction();
    } catch (err) {
      setActionError((err as Error).message || 'Could not park contact.');
    } finally {
      setParkBusy(false);
    }
  }

  function startDialing() {
    if (!list?.dialer_queue_key) return;
    navigate(`/dialer/${encodeURIComponent(list.dialer_queue_key)}?type=${DOMAIN_META[domain].dialerType}&mode=mine`);
  }

  if (isLoading) {
    return <LoadingBlock message="Loading work queue configuration..." />;
  }
  if (configError) {
    return <div class="p-4"><Alert variant="error">{configError}</Alert></div>;
  }
  if (!workQueuesEnabled) {
    return (
      <div class="p-4">
        <EmptyState>
          <div class="font-medium text-base-content/70">My Work is not enabled</div>
          <div class="text-sm mt-1">Phase 3 personal work queues are behind a feature flag and are disabled in this environment.</div>
        </EmptyState>
      </div>
    );
  }
  if (availableDomains.length === 0) {
    return (
      <div class="p-4">
        <EmptyState>
          <div class="font-medium text-base-content/70">No contact domains available</div>
          <div class="text-sm mt-1">Your account does not have access to Agents, Buyers or Seller Prospects.</div>
        </EmptyState>
      </div>
    );
  }

  const hasDialer = Boolean(list?.dialer_queue_key);

  return (
    <div class="p-4 space-y-4" data-testid="work-page">
      <PageHeader
        title="My Work"
        subtitle="Your persistent queues: initial outreach, retries, commitments and relationships. Contacts stay assigned across sessions; only dialer reservations expire."
        actions={
          <div class="flex flex-wrap gap-2">
            <Button variant="ghost" size="sm" onClick={() => void loadSummary()} loading={summaryLoading}>Refresh</Button>
            <Button variant="ghost" size="sm" outline onClick={() => navigate('/inventory')}>Open Shared Inventory</Button>
          </div>
        }
      />

      <div class="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" class="tabs tabs-boxed w-fit">
          {availableDomains.map((d) => (
            <button
              key={d}
              type="button"
              role="tab"
              class={`tab ${domain === d ? 'tab-active' : ''}`}
              onClick={() => { setDomain(d); setQueue('work_queue'); setPage(1); }}
              data-testid={`work-domain-${d}`}
            >
              {DOMAIN_META[d].label}
            </button>
          ))}
        </div>
        <div class="text-xs text-base-content/60">
          Retry window {phase3.config.retry_interval_minutes} min · Attempt cap {phase3.config.no_contact_attempt_cap}
        </div>
      </div>

      {notice ? <Alert variant="success" class="alert-soft">{notice}</Alert> : null}
      {actionError ? <Alert variant="error">{actionError}</Alert> : null}
      {summaryError ? <Alert variant="error">{summaryError}</Alert> : null}

      <div class="grid grid-cols-1 xl:grid-cols-[300px_minmax(0,1fr)] gap-4 items-start">
        <aside class="space-y-3">
          <Card>
            <CardBody class="p-3">
              <div class="text-xs uppercase tracking-wide text-base-content/60">Assigned — not started</div>
              <div class="text-2xl font-semibold" data-testid="assigned-unworked-total">
                {summary?.counts.unworked_assigned ?? 0}
              </div>
              <div class="text-xs text-base-content/60 mt-1">
                {summary?.counts.work_queue_ready ?? 0} ready · {summary?.counts.blocked ?? 0} blocked/waiting
              </div>
            </CardBody>
          </Card>
          {summaryLoading && !summary ? (
            <LoadingBlock message="Loading queues..." height="h-32" />
          ) : (
            <>
              {phase3.config.continuous_allocation_enabled ? (
                <Card>
                  <CardBody class="p-3 space-y-2">
                    <CardTitle class="text-sm">Continuous Allocation</CardTitle>
                    <label class="flex items-start gap-2 text-sm">
                      <input
                        type="checkbox"
                        class="checkbox checkbox-sm mt-0.5"
                        checked={continuousEnabled}
                        onChange={(e) => {
                          const checked = (e.target as HTMLInputElement).checked;
                          setContinuousEnabled(checked);
                          window.localStorage.setItem(`phase3_continuous_enabled_${domain}`, checked ? '1' : '0');
                        }}
                        data-testid="continuous-allocation-enabled"
                      />
                      <span>Auto-pull the next batch when my Work Queue is empty while dialing.</span>
                    </label>
                    <FormField label="Pull from campaign">
                      <select
                        class="select select-bordered select-sm w-full"
                        value={continuousCampaignId}
                        onChange={(e) => {
                          const val = (e.target as HTMLSelectElement).value;
                          setContinuousCampaignId(val);
                          window.localStorage.setItem(`phase3_continuous_campaign_${domain}`, val);
                        }}
                        data-testid="continuous-allocation-campaign"
                      >
                        <option value="">Choose campaign...</option>
                        {continuousCampaigns.map((c) => (
                          <option key={c.id} value={c.id}>{c.name} ({c.counts.available} available)</option>
                        ))}
                      </select>
                    </FormField>
                    <div class="text-xs text-base-content/60">
                      Off by default. Bounded to {phase3.config.continuous_allocation_batch_size} contacts per pull and capped by active unworked allocations; allocation stays persistent after logout.
                    </div>
                  </CardBody>
                </Card>
              ) : null}
              {groups.map((group) => (
              <Card key={group.title}>
                <CardBody class="p-3">
                  <CardTitle class="text-sm">{group.title}</CardTitle>
                  <nav class="mt-2 space-y-1">
                    {group.queues.map((q) => {
                      const count = getCount(summary, q.countKey);
                      const active = queue === q.key;
                      return (
                        <button
                          key={q.key}
                          type="button"
                          class={`flex w-full items-center justify-between rounded-box px-2 py-1.5 text-left text-sm ${
                            active ? 'bg-primary/10 text-primary font-semibold' : 'hover:bg-base-200'
                          }`}
                          onClick={() => { setQueue(q.key); setPage(1); }}
                          data-testid={`work-queue-${q.key}`}
                        >
                          <span>{q.label}</span>
                          <Badge variant={count > 0 ? (q.key === 'overdue' ? 'error' : 'neutral') : 'ghost'} size="sm">
                            {count}
                          </Badge>
                        </button>
                      );
                    })}
                  </nav>
                </CardBody>
              </Card>
              ))}
            </>
          )}
        </aside>

        <section class="min-w-0 space-y-3">
          <Card>
            <CardBody>
              <div class="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 class="text-lg font-semibold">{currentQueue?.label}</h2>
                  <p class="text-sm text-base-content/65 max-w-3xl">{currentQueue?.description}</p>
                </div>
                <div class="flex flex-wrap gap-2">
                  {hasDialer && (list?.total ?? 0) > 0 ? (
                    <Button variant="primary" size="sm" onClick={startDialing} data-testid="start-queue-dialing">
                      Start Power Dialing
                    </Button>
                  ) : null}
                </div>
              </div>
              {currentQueue?.key === 'followups_due' || currentQueue?.key === 'overdue' ? (
                <div class="text-xs text-base-content/60 mt-2">
                  Scheduled callbacks and text-response obligations are completed in Calls and Messages; this view keeps every commitment visible in one place.
                </div>
              ) : null}
            </CardBody>
          </Card>

          {listError ? <Alert variant="error">{listError}</Alert> : null}
          {listLoading ? (
            <LoadingBlock message="Loading contacts..." />
          ) : !list || list.items.length === 0 ? (
            <EmptyState>
              <div class="font-medium text-base-content/70">Nothing here right now</div>
              <div class="text-sm mt-1 max-w-xl mx-auto">{currentQueue?.empty}</div>
            </EmptyState>
          ) : (
            <>
              <div class="overflow-x-auto rounded-box border border-base-300 bg-base-100">
                <table class="table table-sm">
                  <thead>
                    <tr>
                      <th>Contact</th>
                      <th>Phone</th>
                      <th>Market</th>
                      <th>Status / Outcome</th>
                      <th>Attempts / State</th>
                      <th class="text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.items.map((item) => (
                      <tr key={item.id} data-testid={`work-item-${item.id}`}>
                        <td>
                          <div class="font-medium">
                            {domain === 'lead' ? (
                              <a class="link link-hover" href={`/leads/${item.id}`}>{item.name || 'Unnamed'}</a>
                            ) : (item.name || 'Unnamed')}
                          </div>
                          <div class="text-xs text-base-content/55">{item.acquisition_source || 'No source'}</div>
                        </td>
                        <td>{item.phone || '—'}</td>
                        <td>{[item.city, item.state].filter(Boolean).join(', ') || '—'}</td>
                        <td>
                          <Badge variant={item.last_completed_outcome === 'not_interested' ? 'warning' : 'neutral'}>
                            {item.last_completed_outcome
                              ? OUTCOME_LABELS[item.last_completed_outcome] || item.last_completed_outcome
                              : item.status || 'Cold'}
                          </Badge>
                          {item.exclusion_reason ? (
                            <div class="text-xs text-warning mt-1">{item.exclusion_reason}</div>
                          ) : null}
                        </td>
                        <td class="text-xs">
                          {item.no_contact_attempt_count} / {phase3.config.no_contact_attempt_cap} no-contact
                          <div class="text-base-content/55 mt-0.5">
                            {item.first_outreach_completed_at ? 'Initial outreach complete' : 'Not yet reached'}
                          </div>
                        </td>
                        <td class="text-right">
                          <div class="flex flex-wrap justify-end gap-1">
                            {queue !== 'call_again' && queue !== 'parked' && queue !== 'not_interested' ? (
                              <Button
                                variant="ghost"
                                size="xs"
                                loading={busy === `ca-${item.id}`}
                                onClick={() => void handleCallAgain(item)}
                              >
                                Call Again
                              </Button>
                            ) : null}
                            {queue === 'parked' ? (
                              <Button
                                variant="ghost"
                                outline
                                size="xs"
                                loading={busy === `unpark-${item.id}`}
                                onClick={() => void handleUnpark(item)}
                              >
                                Unpark
                              </Button>
                            ) : queue !== 'not_interested' ? (
                              <Button
                                variant="ghost"
                                size="xs"
                                onClick={() => {
                                  setParkTarget(item);
                                  setParkNote('');
                                  setParkFollowUp('');
                                }}
                              >
                                Park
                              </Button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {list.total > 0 ? (
                <Pagination
                  page={list.page}
                  totalPages={list.pages}
                  onPageChange={(next) => setPage(next)}
                />
              ) : null}
            </>
          )}
        </section>
      </div>

      <Modal open={Boolean(parkTarget)} onClose={() => { if (!parkBusy) setParkTarget(null); }} title={`Park ${parkTarget?.name || 'contact'}`}>
        <div class="space-y-3" data-testid="park-contact-modal">
          <p class="text-sm text-base-content/70">
            Parking removes the contact from active outreach queues until unparked. For seller prospects this replaces the legacy Nurture list; no artificial relationship status is applied.
          </p>
          <FormField label="Parking note (optional)">
            <TextInput value={parkNote} onInput={(e) => setParkNote((e.target as HTMLInputElement).value)} placeholder="Why are you parking this contact?" />
          </FormField>
          <FormField label="Optional follow-up date">
            <TextInput type="datetime-local" value={parkFollowUp} onInput={(e) => setParkFollowUp((e.target as HTMLInputElement).value)} />
          </FormField>
          {actionError ? <Alert variant="error">{actionError}</Alert> : null}
          <div class="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setParkTarget(null)} disabled={parkBusy}>Cancel</Button>
            <Button variant="primary" loading={parkBusy} onClick={() => void submitPark()} data-testid="confirm-park-contact">Park Contact</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
