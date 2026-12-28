/**
 * frontend/src/components/containers/SharedInventoryContainer.tsx
 *
 * Shared Inventory — campaign inventory counts, Pull & Dial, filtered/subset
 * allocation, archive/restore, Needs Review and reassignment.
 */

import { useEffect, useMemo, useState } from 'preact/hooks';
import { useLocation } from 'wouter-preact';
import {
  apiAllocateInventory,
  apiArchiveInventoryCampaign,
  apiGetInventoryCapacity,
  apiListInventoryCampaignContacts,
  apiListInventoryCampaigns,
  apiListInventoryRepresentatives,
  apiListInventoryReview,
  apiReassignInventory,
  apiResolveInventoryReview,
  apiRestoreInventoryCampaign,
  apiReturnUntouched,
  type AllocationResponse,
  type InventoryCampaign,
  type InventoryContactRow,
  type InventoryDomain,
  type InventoryRepresentative,
  type PersonalAllocationCapacity,
} from '../../api/client';
import { usePhase3Config } from '../../hooks/usePhase3Config';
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
  Pagination,
  SelectInput,
  TextInput,
} from '../ui';

const DOMAIN_META: Record<InventoryDomain, { label: string; singular: string; typeLabel: string; dialerType: string }> = {
  agent: { label: 'Agents', singular: 'Agent', typeLabel: 'Listing agents', dialerType: 'agent' },
  buyer: { label: 'Buyers', singular: 'Buyer', typeLabel: 'Buyers', dialerType: 'buyer' },
  lead: { label: 'Seller Prospects', singular: 'Prospect', typeLabel: 'Seller prospects', dialerType: 'prospect' },
};

const ROLE_HEADINGS: Record<string, string> = {
  import_inventory: 'Campaign Inventory',
  inbound_source: 'Inbound & Source',
  curated: 'Curated Campaigns',
};

const VIEW_TABS: { key: string; label: string }[] = [
  { key: 'available', label: 'Available' },
  { key: 'blocked', label: 'Temporarily Unavailable' },
  { key: 'assigned', label: 'Assigned' },
  { key: 'worked', label: 'Worked' },
  { key: 'relationships', label: 'Relationships' },
  { key: 'restricted', label: 'Restricted / DNC' },
  { key: 'history', label: 'History' },
];

const STATE_LABELS: Record<string, string> = {
  available: 'Available',
  unallocated_blocked: 'Temporarily unavailable',
  assigned_unworked_ready: 'Ready',
  assigned_unworked_blocked: 'Blocked',
  assigned_worked: 'Worked',
  worked_unowned: 'Needs review',
  relationships: 'Relationship',
  disqualified: 'Disqualified',
  restricted: 'Restricted / DNC',
};

function campaignTypeLabel(campaign: InventoryCampaign): string {
  if (campaign.domain === 'agent') return campaign.is_directory ? 'Directory agents' : 'Listing agents';
  if (campaign.domain === 'buyer') return 'Buyers';
  return 'Seller prospects';
}

function newKey(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function SharedInventoryContainer() {
  const [, navigate] = useLocation();
  const { isLoading: configLoading, error: configError, allocationEnabled } = usePhase3Config();
  const profile = authState.value.profile;
  const isManager = isAdmin.value || profile?.role === 'manager';

  const availableDomains = useMemo<InventoryDomain[]>(() => {
    const domains: InventoryDomain[] = [];
    if (canAccessAgents.value) domains.push('agent');
    if (canAccessBuyers.value) domains.push('buyer');
    if (canAccessProspects.value) domains.push('lead');
    return domains;
  }, [canAccessAgents.value, canAccessBuyers.value, canAccessProspects.value]);

  const initialParams = new URLSearchParams(window.location.search);
  const requestedDomain = initialParams.get('domain') as InventoryDomain | null;
  const [domain, setDomain] = useState<InventoryDomain>(
    requestedDomain && availableDomains.includes(requestedDomain) ? requestedDomain : (availableDomains[0] || 'agent'),
  );
  const [showArchived, setShowArchived] = useState(false);
  const [campaigns, setCampaigns] = useState<InventoryCampaign[]>([]);
  const [campaignsLoading, setCampaignsLoading] = useState(false);
  const [campaignsError, setCampaignsError] = useState<string | null>(null);
  const [campaignSearch, setCampaignSearch] = useState('');
  const [marketFilter, setMarketFilter] = useState('');
  const [sourceFilter, setSourceFilter] = useState('');
  const [availableOnly, setAvailableOnly] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(initialParams.get('campaign'));
  const [view, setView] = useState('available');
  const [page, setPage] = useState(1);
  const [contacts, setContacts] = useState<InventoryContactRow[]>([]);
  const [contactsTotal, setContactsTotal] = useState(0);
  const [contactsPages, setContactsPages] = useState(1);
  const [contactsLoading, setContactsLoading] = useState(false);
  const [contactsError, setContactsError] = useState<string | null>(null);
  const [selectedContactIds, setSelectedContactIds] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [noticeShowWork, setNoticeShowWork] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [capacity, setCapacity] = useState<PersonalAllocationCapacity | null>(null);

  const [allocateOpen, setAllocateOpen] = useState(false);
  const [pullMode, setPullMode] = useState<'batch' | 'one' | 'selected'>('batch');
  const [pullCount, setPullCount] = useState(25);
  const [customCount, setCustomCount] = useState('');
  const [pullSearch, setPullSearch] = useState('');
  const [pullMarket, setPullMarket] = useState('');
  const [pullSource, setPullSource] = useState('');
  const [pullMethod, setPullMethod] = useState('');
  const [targetOperatorId, setTargetOperatorId] = useState('');
  const [capOverride, setCapOverride] = useState('');
  const [overrideReason, setOverrideReason] = useState('');
  const [lastAllocation, setLastAllocation] = useState<AllocationResponse | null>(null);
  const [pullIdempotencyKey, setPullIdempotencyKey] = useState(() => newKey('pull'));
  const [selectedPullKey, setSelectedPullKey] = useState(() => newKey('pull-selected'));
  const [balancedMode, setBalancedMode] = useState(false);
  const [balancedRepIds, setBalancedRepIds] = useState<string[]>([]);

  const [reassignOpen, setReassignOpen] = useState(false);
  const [reassignTarget, setReassignTarget] = useState('');
  const [reassignTransfer, setReassignTransfer] = useState(true);
  const [reassignReason, setReassignReason] = useState('');

  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewItems, setReviewItems] = useState<InventoryContactRow[]>([]);
  const [reviewTotal, setReviewTotal] = useState(0);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewTarget, setReviewTarget] = useState('');
  const [reviewSelected, setReviewSelected] = useState<string[]>([]);
  const [reviewReason, setReviewReason] = useState('');
  const [representatives, setRepresentatives] = useState<InventoryRepresentative[]>([]);

  useEffect(() => {
    if (availableDomains.length > 0 && !availableDomains.includes(domain)) setDomain(availableDomains[0]);
  }, [availableDomains, domain]);

  const selectedCampaign = campaigns.find((c) => c.id === selectedId) ?? null;
  const domainCampaigns = useMemo(() => campaigns.filter((c) => c.domain === domain), [campaigns, domain]);
  const sourceOptions = useMemo(() => {
    const set = new Set<string>(domainCampaigns.map((c) => c.source_channel).filter(Boolean) as string[]);
    for (const canonical of ['Zillow', 'Homes.com', 'PropWire']) {
      if (!Array.from(set).some((s) => s.toLowerCase() === canonical.toLowerCase())) set.add(canonical);
    }
    return Array.from(set).sort();
  }, [domainCampaigns]);
  const filteredCampaigns = useMemo(() => {
    const q = campaignSearch.trim().toLowerCase();
    const market = marketFilter.trim().toLowerCase();
    const source = sourceFilter.trim().toLowerCase();
    return domainCampaigns.filter((c) => {
      if (availableOnly && c.counts.available <= 0) return false;
      if (q) {
        const hay = `${c.name} ${c.market_city || ''} ${c.market_state || ''} ${c.source_channel || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (market) {
        const combined = `${c.market_city || ''}, ${c.market_state || ''}`.toLowerCase();
        const city = (c.market_city || '').toLowerCase();
        const state = (c.market_state || '').toLowerCase();
        if (!combined.includes(market) && city !== market && state !== market) return false;
      }
      if (source && (c.source_channel || '').trim().toLowerCase() !== source) return false;
      return true;
    });
  }, [domainCampaigns, campaignSearch, marketFilter, sourceFilter, availableOnly]);
  const groupedCampaigns = useMemo(() => {
    const groups: Record<string, InventoryCampaign[]> = {};
    for (const campaign of filteredCampaigns) {
      (groups[campaign.campaign_role] ||= []).push(campaign);
    }
    return groups;
  }, [filteredCampaigns]);

  useEffect(() => {
    if (!allocationEnabled) return;
    void loadCampaigns(domain, showArchived);
    void loadCapacity();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [domain, showArchived, allocationEnabled]);

  useEffect(() => {
    if (!allocationEnabled || !isManager) return;
    void apiListInventoryRepresentatives()
      .then((res) => setRepresentatives(Array.isArray(res?.items) ? res.items : []))
      .catch(() => setRepresentatives([]));
  }, [allocationEnabled, isManager]);

  useEffect(() => {
    if (!selectedCampaign || selectedCampaign.domain !== domain) return;
    void loadContacts(selectedCampaign.id, domain, view, page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, domain, view, page, campaigns.length]);

  async function loadCapacity() {
    try {
      setCapacity(await apiGetInventoryCapacity(domain));
    } catch {
      setCapacity(null);
    }
  }

  async function loadCampaigns(domainArg: InventoryDomain = domain, archivedArg: boolean = showArchived) {
    setCampaignsLoading(true);
    setCampaignsError(null);
    try {
      const result = await apiListInventoryCampaigns(domainArg, archivedArg);
      const items = Array.isArray(result?.items) ? result.items : [];
      setCampaigns(items);
      if (selectedId && !items.some((c) => c.id === selectedId)) setSelectedId(null);
    } catch (err) {
      setCampaignsError((err as Error).message || 'Could not load campaigns.');
    } finally {
      setCampaignsLoading(false);
    }
  }

  async function loadContacts(campaignId: string, domainArg: InventoryDomain, viewArg: string, pageArg: number) {
    setContactsLoading(true);
    setContactsError(null);
    try {
      const res = await apiListInventoryCampaignContacts(campaignId, domainArg, viewArg, { page: pageArg, per_page: 25 });
      setContacts(Array.isArray(res.items) ? res.items : []);
      setContactsTotal(Number(res.total ?? 0));
      setContactsPages(Number(res.pages ?? 1));
      if (res.campaign) setCampaigns((prev) => prev.map((c) => (c.id === res.campaign.id ? res.campaign : c)));
    } catch (err) {
      setContactsError((err as Error).message || 'Could not load contacts.');
      setContacts([]);
    } finally {
      setContactsLoading(false);
    }
  }

  function selectCampaign(id: string) {
    setSelectedId(id);
    setView('available');
    setPage(1);
    setSelectedContactIds([]);
    setReviewOpen(false);
    setLastAllocation(null);
    setNotice(null);
    setNoticeShowWork(false);
    setActionError(null);
  }

  function changeView(next: string) {
    setView(next);
    setPage(1);
    setSelectedContactIds([]);
    setReviewOpen(false);
  }

  function openPull(mode: 'batch' | 'one' | 'selected' = 'batch') {
    setPullMode(mode);
    setPullCount(mode === 'selected' ? selectedContactIds.length : mode === 'one' ? 1 : 25);
    setCustomCount('');
    setPullSearch('');
    setPullMarket('');
    setPullSource('');
    setPullMethod('');
    setTargetOperatorId('');
    setCapOverride('');
    setOverrideReason('');
    setLastAllocation(null);
    setBalancedMode(false);
    setBalancedRepIds([]);
    setPullIdempotencyKey(newKey('pull'));
    setActionError(null);
    setAllocateOpen(true);
  }

  function changePullInputs() {
    // New intended operation -> new key; retries without edits reuse the key.
    setPullIdempotencyKey(newKey('pull'));
  }

  function effectivePullCount(): number {
    if (pullMode === 'selected') return selectedContactIds.length;
    if (pullMode === 'one') return 1;
    if (pullCount === -1) return Math.max(0, Number(customCount) || 0);
    return pullCount;
  }

  async function submitPull() {
    if (!selectedCampaign) return;
    const n = effectivePullCount();
    if (pullMode !== 'selected' && (!Number.isFinite(n) || n < 1)) {
      setActionError('Enter a valid number of contacts to pull.');
      return;
    }
    if (pullMode === 'selected' && selectedContactIds.length === 0) {
      setActionError('Select at least one contact.');
      return;
    }
    const filters: Record<string, unknown> = {};
    if (pullMode !== 'selected') {
      if (pullSearch.trim()) filters.search = pullSearch.trim();
      if (pullMarket.trim()) filters.market_city = pullMarket.trim();
      if (pullSource.trim()) filters.acquisition_source = pullSource.trim();
      if (pullMethod.trim()) filters.acquisition_method = pullMethod.trim();
    }
    const cap = Number(capOverride);
    if (capOverride.trim() && (!Number.isFinite(cap) || cap < 1)) {
      setActionError('Cap override must be a positive number.');
      return;
    }
    if (capOverride.trim() && !overrideReason.trim()) {
      setActionError('Enter a reason for the cap override.');
      return;
    }
    setBusy('pull');
    setActionError(null);
    try {
      const useBalanced = isManager && !pullMode.includes('one') && balancedMode && balancedRepIds.length > 0;
      const result = await apiAllocateInventory({
        domain,
        campaign_id: selectedCampaign.id,
        count: n,
        entity_ids: pullMode === 'selected' ? selectedContactIds : undefined,
        target_operator_id: !useBalanced && targetOperatorId ? targetOperatorId : undefined,
        target_operator_ids: useBalanced ? balancedRepIds : undefined,
        filters,
        idempotency_key: pullIdempotencyKey,
        cap_override: !useBalanced && capOverride.trim() ? cap : undefined,
        override_reason: !useBalanced && capOverride.trim() ? overrideReason.trim() : undefined,
      });
      if ('batches' in result) {
        setLastAllocation(null);
        setNotice(
          result.allocated_count > 0
            ? `Added ${result.allocated_count} contact(s) to work queues across ${result.targets.length} representative(s).`
            : 'No eligible contacts were available for this pull.',
        );
      } else {
        setLastAllocation(result);
        setNotice(
          result.allocated_count > 0
            ? `Added ${result.allocated_count} of ${result.requested_count} contact(s) to a work queue. ${result.remaining_eligible} still available.`
            : `No contacts were added. ${result.remaining_eligible} still available.`,
        );
      }
      setPullIdempotencyKey(newKey('pull'));
      setAllocateOpen(false);
      setSelectedId(selectedCampaign.id);
      setSelectedContactIds([]);
      setSelectedPullKey(newKey('pull-selected'));
      setView('available');
      setPage(1);
      await loadCampaigns(domain, showArchived);
      await loadCapacity();
      setNoticeShowWork(true);
      await loadContacts(selectedCampaign.id, domain, 'available', 1);
    } catch (err) {
      setActionError((err as Error).message || 'Could not add contacts to a work queue.');
    } finally {
      setBusy(null);
    }
  }

  async function submitSelectedPull() {
    if (!selectedCampaign || selectedContactIds.length === 0) return;
    setBusy('pull-selected');
    setActionError(null);
    try {
      const result = await apiAllocateInventory({
        domain,
        campaign_id: selectedCampaign.id,
        count: selectedContactIds.length,
        entity_ids: selectedContactIds,
        idempotency_key: selectedPullKey,
      });
      if (!('batches' in result)) setLastAllocation(result);
      setNotice(
        result.allocated_count > 0
          ? `Added ${result.allocated_count} selected contact(s) to your work queue.`
          : 'None of the selected contacts are available now.',
      );
      setSelectedPullKey(newKey('pull-selected'));
      setSelectedContactIds([]);
      await loadCampaigns(domain, showArchived);
      await loadCapacity();
      setNoticeShowWork(result.allocated_count > 0);
      if (selectedCampaign) await loadContacts(selectedCampaign.id, domain, view, page);
    } catch (err) {
      setActionError((err as Error).message || 'Could not add selected contacts.');
    } finally {
      setBusy(null);
    }
  }

  async function pullAndDial(contact: InventoryContactRow) {
    if (!selectedCampaign) return;
    setBusy(`one-${contact.id}`);
    setActionError(null);
    try {
      const result = await apiAllocateInventory({
        domain,
        campaign_id: selectedCampaign.id,
        count: 1,
        entity_id: contact.id,
        idempotency_key: `pull-dial-${selectedCampaign.id}-${contact.id}`,
      });
      if ('batches' in result || result.allocated_count !== 1) {
        setActionError('This contact is no longer available. Refresh and choose another contact.');
        await loadCampaigns(domain, showArchived);
        return;
      }
      const key = encodeWorkQueueKey('work_queue', { entity_ids: [contact.id] });
      navigate(`/dialer/${encodeURIComponent(key)}?type=${DOMAIN_META[domain].dialerType}&mode=mine`);
    } catch (err) {
      setActionError((err as Error).message || 'Could not pull this contact.');
    } finally {
      setBusy(null);
    }
  }

  async function handleArchive(campaign: InventoryCampaign) {
    if (!confirm(`Archive "${campaign.name}"? Contact and campaign history will be kept.`)) return;
    setBusy(`archive-${campaign.id}`);
    setActionError(null);
    try {
      await apiArchiveInventoryCampaign(campaign.id, campaign.domain);
      setNotice(`Archived "${campaign.name}". History was preserved.`);
      if (selectedId === campaign.id) setSelectedId(null);
      await loadCampaigns(domain, showArchived);
    } catch (err) {
      setActionError((err as Error).message || 'Could not archive campaign.');
    } finally { setBusy(null); }
  }

  async function handleRestore(campaign: InventoryCampaign) {
    setBusy(`restore-${campaign.id}`);
    setActionError(null);
    try {
      await apiRestoreInventoryCampaign(campaign.id, campaign.domain);
      setNotice(`Restored "${campaign.name}".`);
      await loadCampaigns(domain, showArchived);
    } catch (err) {
      setActionError((err as Error).message || 'Could not restore campaign.');
    } finally { setBusy(null); }
  }

  async function handleReturnSelected() {
    if (!selectedCampaign || selectedContactIds.length === 0) return;
    setBusy('return');
    setActionError(null);
    try {
      const result = await apiReturnUntouched({
        domain, entity_ids: selectedContactIds, reason: 'Returned untouched from Shared Inventory',
      });
      setNotice(`Returned ${result.returned_count} untouched contact(s) to available inventory.`);
      if (result.skipped?.length) {
        setActionError(`${result.skipped.length} skipped: ${result.skipped.map((s) => s.reason.replace(/_/g, ' ')).join(', ')}`);
      }
      setSelectedContactIds([]);
      await loadCampaigns(domain, showArchived);
      await loadCapacity();
      await loadContacts(selectedCampaign.id, domain, view, page);
    } catch (err) {
      setActionError((err as Error).message || 'Could not return contacts.');
    } finally { setBusy(null); }
  }

  async function submitReassign() {
    if (!reassignTarget || selectedContactIds.length === 0) {
      setActionError('Choose a representative to receive these contacts.');
      return;
    }
    setBusy('reassign');
    setActionError(null);
    try {
      const res = await apiReassignInventory({
        domain, entity_ids: selectedContactIds, target_operator_id: reassignTarget,
        transfer_commitments: reassignTransfer, reason: reassignReason.trim() || undefined,
      });
      setNotice(
        `Reassigned ${res.reassigned_count} contact(s). Transferred ${res.transferred.events} follow-up(s), ${res.transferred.callbacks} callback(s), ${res.transferred.conversations} conversation(s).`,
      );
      if (res.skipped?.length) {
        setActionError(`${res.skipped.length} skipped: ${res.skipped.map((s) => s.reason.replace(/_/g, ' ')).join(', ')}`);
      }
      setReassignOpen(false);
      setSelectedContactIds([]);
      await loadCampaigns(domain, showArchived);
      if (selectedCampaign) await loadContacts(selectedCampaign.id, domain, view, page);
    } catch (err) {
      setActionError((err as Error).message || 'Could not reassign contacts.');
    } finally { setBusy(null); }
  }

  async function openReview() {
    setReviewOpen(true);
    setReviewItems([]);
    setReviewTotal(0);
    setReviewSelected([]);
    setReviewReason('');
    setReviewError(null);
    setReviewLoading(true);
    try {
      const res = await apiListInventoryReview(domain, 1, 100);
      setReviewItems(Array.isArray(res.items) ? res.items : []);
      setReviewTotal(Number(res.total ?? 0));
    } catch (err) {
      setReviewError((err as Error).message || 'Could not load records needing review.');
    } finally { setReviewLoading(false); }
  }

  async function resolveReview(action: 'assign' | 'not_inventory') {
    if (reviewSelected.length === 0) {
      setReviewError('Select at least one contact.');
      return;
    }
    if (action === 'assign' && !reviewTarget) {
      setReviewError('Choose a representative.');
      return;
    }
    setBusy(`review-${action}`);
    setReviewError(null);
    try {
      const res = await apiResolveInventoryReview({
        domain, entity_ids: reviewSelected, action,
        target_operator_id: action === 'assign' ? reviewTarget : undefined,
        reason: reviewReason.trim() || undefined,
      });
      setNotice(action === 'assign' ? `Assigned ${res.resolved_count} reviewed contact(s).` : `Marked ${res.resolved_count} contact(s) as not available inventory.`);
      setReviewSelected([]);
      setReviewOpen(false);
      await loadCampaigns(domain, showArchived);
      if (selectedId) await loadContacts(selectedId, domain, view, page);
    } catch (err) {
      setReviewError((err as Error).message || 'Could not resolve these contacts.');
    } finally { setBusy(null); }
  }

  function toggleContact(id: string) {
    setSelectedContactIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    setSelectedPullKey(newKey('pull-selected'));
  }

  function toggleReview(id: string) {
    setReviewSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function renderCampaignCard(campaign: InventoryCampaign) {
    const c = campaign.counts;
    const active = campaign.id === selectedId;
    return (
      <button
        key={campaign.id}
        type="button"
        class={`w-full rounded-box border p-3 text-left transition ${active ? 'border-primary bg-primary/10' : 'border-base-300 bg-base-100 hover:bg-base-200'}`}
        onClick={() => selectCampaign(campaign.id)}
        data-testid={`inventory-campaign-${campaign.id}`}
      >
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <div class="font-semibold text-sm leading-snug break-words">{campaign.name}</div>
            <div class="text-xs text-base-content/60 mt-0.5">
              {campaignTypeLabel(campaign)} · {[campaign.market_city, campaign.market_state].filter(Boolean).join(', ') || 'No market'}
              {campaign.source_channel ? ` · ${formatSourceLabel(campaign.source_channel)}` : ''}
            </div>
          </div>
          {campaign.archived_at ? <Badge variant="neutral" size="sm">Archived</Badge> : null}
        </div>
        <div class="mt-2 flex flex-wrap gap-1.5">
          <Badge variant={c.available > 0 ? 'success' : 'ghost'} size="sm">{c.available} available</Badge>
          <Badge variant="ghost" size="sm">{c.unique_total} total</Badge>
          {c.assigned_unworked_ready + c.assigned_unworked_blocked > 0 ? <Badge variant="info" size="sm">{c.assigned_unworked_ready + c.assigned_unworked_blocked} in queues</Badge> : null}
          {c.assigned_worked + c.worked_unowned > 0 ? <Badge variant="ghost" size="sm">{c.assigned_worked + c.worked_unowned} worked</Badge> : null}
          {c.established_relationships > 0 ? <Badge variant="ghost" size="sm">{c.established_relationships} relationships</Badge> : null}
          {c.needs_review > 0 ? <Badge variant="warning" size="sm">{c.needs_review} review</Badge> : null}
        </div>
      </button>
    );
  }

  function renderSelectedCampaign() {
    if (!selectedCampaign) {
      return (
        <EmptyState>
          <div class="font-medium text-base-content/70">Select a campaign</div>
          <div class="text-sm mt-1 max-w-xl mx-auto">Choose a campaign to see available contacts and pull them into a work queue.</div>
        </EmptyState>
      );
    }
    const c = selectedCampaign.counts;
    const activeTab = reviewOpen ? 'review' : view;
    const stats = [
      { label: 'Available', value: c.available, viewKey: 'available', tone: 'text-success' },
      { label: 'In Queues', value: c.assigned_unworked_ready + c.assigned_unworked_blocked, viewKey: 'assigned', tone: '' },
      { label: 'Worked', value: c.assigned_worked + c.worked_unowned, viewKey: 'worked', tone: '' },
      { label: 'Relationships', value: c.established_relationships, viewKey: 'relationships', tone: '' },
      { label: 'Restricted / DNC', value: c.restricted, viewKey: 'restricted', tone: 'text-warning' },
      { label: 'Total', value: c.unique_total, viewKey: 'all', tone: '' },
    ];
    const selectAllAvailable = contacts.length > 0 && contacts.every((r) => r.inventory_state === 'available' && selectedContactIds.includes(r.id));
    return (
      <div class="space-y-4 min-w-0">
        <Card>
          <CardBody class="p-4 space-y-3">
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-2">
                  <h2 class="text-xl font-semibold break-words">{selectedCampaign.name}</h2>
                  {selectedCampaign.archived_at ? <Badge variant="neutral">Archived</Badge> : null}
                </div>
                <div class="text-sm text-base-content/60 mt-1">
                  {campaignTypeLabel(selectedCampaign)}
                  {selectedCampaign.source_channel ? ` · ${formatSourceLabel(selectedCampaign.source_channel)}` : ''}
                  {[selectedCampaign.market_city, selectedCampaign.market_state].filter(Boolean).length ? ` · ${[selectedCampaign.market_city, selectedCampaign.market_state].filter(Boolean).join(', ')}` : ''}
                </div>
              </div>
              <div class="flex flex-wrap gap-2">
                {selectedCampaign.archived_at ? (
                  isManager ? (
                    <Button variant="ghost" size="sm" outline loading={busy === `restore-${selectedCampaign.id}`} onClick={() => void handleRestore(selectedCampaign)}>Restore Campaign</Button>
                  ) : null
                ) : (
                  <>
                    <Button variant="primary" size="sm" onClick={() => openPull(selectedContactIds.length > 0 ? 'selected' : 'batch')} disabled={!allocationEnabled || c.available <= 0}>
                      {selectedContactIds.length > 0 ? `Pull Selected (${selectedContactIds.length})` : 'Pull Contacts'}
                    </Button>
                    {isManager ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        loading={busy === `archive-${selectedCampaign.id}`}
                        disabled={c.available > 0}
                        title={c.available > 0 ? 'Pull or allocate all available contacts before archiving' : 'Archive campaign'}
                        onClick={() => void handleArchive(selectedCampaign)}
                      >
                        Archive
                      </Button>
                    ) : null}
                  </>
                )}
              </div>
            </div>

            <div class="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2">
              {stats.map((stat) => (
                <button
                  key={stat.label}
                  type="button"
                  class={`rounded-box border p-2.5 text-left transition hover:bg-base-200 ${activeTab === stat.viewKey ? 'border-primary bg-primary/5' : 'border-base-300 bg-base-100'}`}
                  onClick={() => changeView(stat.viewKey)}
                >
                  <div class="text-xs text-base-content/60 leading-tight">{stat.label}</div>
                  <div class={`text-xl font-semibold ${stat.tone}`}>{stat.value}</div>
                </button>
              ))}
            </div>
          </CardBody>
        </Card>

        <div role="tablist" class="tabs tabs-border flex-wrap">
          {VIEW_TABS.map((tab) => (
            <button key={tab.key} type="button" role="tab" class={`tab ${activeTab === tab.key ? 'tab-active' : ''}`} onClick={() => changeView(tab.key)}>
              {tab.label}
            </button>
          ))}
          {isManager ? (
            <button type="button" role="tab" class={`tab ${activeTab === 'review' ? 'tab-active' : ''}`} onClick={() => void openReview()}>
              Needs Review ({c.needs_review})
            </button>
          ) : null}
        </div>

        {reviewOpen ? (
          <Card>
            <CardBody class="space-y-3">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <h3 class="font-semibold">Needs Review — {DOMAIN_META[domain].label}</h3>
                <Badge variant="warning">{reviewTotal} awaiting a decision</Badge>
              </div>
              <p class="text-sm text-base-content/70">These contacts have previous activity or list history, so they are not treated as available inventory until reviewed.</p>
              {reviewError ? <Alert variant="error">{reviewError}</Alert> : null}
              {reviewLoading ? <LoadingBlock message="Loading..." /> : reviewItems.length === 0 ? (
                <EmptyState><div class="font-medium text-base-content/70">Nothing needs review</div></EmptyState>
              ) : (
                <>
                  <div class="flex flex-wrap items-end gap-3">
                    <FormField label="Assign to">
                      <SelectInput value={reviewTarget} onChange={(e) => setReviewTarget((e.target as HTMLSelectElement).value)}>
                        <option value="">Choose representative...</option>
                        {representatives.map((rep) => <option key={rep.id} value={rep.id}>{rep.name} ({rep.username})</option>)}
                      </SelectInput>
                    </FormField>
                    <FormField label="Note (optional)">
                      <TextInput value={reviewReason} onInput={(e) => setReviewReason((e.target as HTMLInputElement).value)} placeholder="Reason for decision" />
                    </FormField>
                  </div>
                  <div class="flex flex-wrap gap-2">
                    <Button variant="primary" size="sm" loading={busy === 'review-assign'} disabled={reviewSelected.length === 0} onClick={() => void resolveReview('assign')}>Assign Selected ({reviewSelected.length})</Button>
                    <Button variant="ghost" size="sm" outline loading={busy === 'review-not_inventory'} disabled={reviewSelected.length === 0} onClick={() => void resolveReview('not_inventory')}>Not Available Inventory</Button>
                  </div>
                  <div class="overflow-x-auto rounded-box border border-base-300">
                    <table class="table table-xs min-w-[750px]">
                      <thead><tr><th class="w-10"><input type="checkbox" class="checkbox checkbox-sm" checked={reviewItems.length > 0 && reviewSelected.length === reviewItems.length} onChange={(e) => setReviewSelected((e.target as HTMLInputElement).checked ? reviewItems.map((r) => r.id) : [])} /></th><th>Contact</th><th>Phone</th><th>Market</th><th class="hidden 2xl:table-cell">Source</th><th>Reason</th></tr></thead>
                      <tbody>
                        {reviewItems.map((row) => (
                          <tr key={row.id}>
                            <td><input type="checkbox" class="checkbox checkbox-sm" checked={reviewSelected.includes(row.id)} onChange={() => toggleReview(row.id)} /></td>
                            <td class="font-medium">{row.name || 'Unnamed'}</td>
                            <td>{row.phone || '—'}</td>
                            <td>{[row.city, row.state].filter(Boolean).join(', ') || '—'}</td>
                            <td class="hidden 2xl:table-cell">{formatSourceLabel(row.acquisition_source)}</td>
                            <td class="text-xs text-base-content/70">{row.exclusion_reason || 'Previous activity needs confirmation'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </CardBody>
          </Card>
        ) : (
          <>
            {view === 'available' && selectedContactIds.length > 0 ? (
              <div class="flex flex-wrap items-center gap-2 rounded-box border border-base-300 bg-base-100 p-2">
                <span class="text-sm font-medium">{selectedContactIds.length} selected</span>
                <Button variant="primary" size="sm" loading={busy === 'pull-selected'} onClick={() => void submitSelectedPull()}>Pull Selected</Button>
                <Button variant="ghost" size="sm" outline onClick={() => openPull('selected')}>Review &amp; Pull</Button>
                <Button variant="ghost" size="sm" onClick={() => setSelectedContactIds([])}>Clear</Button>
              </div>
            ) : null}
            {view === 'assigned' && selectedContactIds.length > 0 ? (
              <div class="flex flex-wrap items-center gap-2 rounded-box border border-base-300 bg-base-100 p-2">
                <span class="text-sm font-medium">{selectedContactIds.length} selected</span>
                <Button variant="ghost" size="sm" outline loading={busy === 'return'} onClick={() => void handleReturnSelected()}>Return Untouched</Button>
                {isManager ? (
                  <Button variant="primary" size="sm" onClick={() => { setReassignTarget(''); setReassignTransfer(true); setReassignReason(''); setReassignOpen(true); }}>Reassign Selected</Button>
                ) : null}
                <Button variant="ghost" size="sm" onClick={() => setSelectedContactIds([])}>Clear</Button>
              </div>
            ) : null}
            {contactsError ? <Alert variant="error">{contactsError}</Alert> : null}
            {contactsLoading ? (
              <LoadingBlock message="Loading contacts..." />
            ) : contacts.length === 0 ? (
              <EmptyState>
                <div class="font-medium text-base-content/70">No contacts in this view</div>
                <div class="text-sm mt-1 max-w-xl mx-auto">
                  {view === 'available' ? 'All available contacts from this campaign have been pulled or are temporarily unavailable.' : 'No contacts match this view yet.'}
                </div>
              </EmptyState>
            ) : (
              <div class="overflow-x-auto rounded-box border border-base-300 bg-base-100">
                <table class="table table-xs min-w-[750px]">
                  <thead>
                    <tr>
                      {view === 'available' || view === 'assigned' ? (
                        <th class="w-10">
                          {view === 'available' ? (
                            <input
                              type="checkbox"
                              class="checkbox checkbox-sm"
                              checked={selectAllAvailable}
                              onChange={(e) => {
                                const checked = (e.target as HTMLInputElement).checked;
                                setSelectedContactIds(checked ? contacts.filter((r) => r.inventory_state === 'available').map((r) => r.id) : []);
                                setSelectedPullKey(newKey('pull-selected'));
                              }}
                              aria-label="Select all available on page"
                            />
                          ) : null}
                        </th>
                      ) : null}
                      <th class="min-w-[180px]">Contact</th>
                      <th class="min-w-[110px]">Phone</th>
                      <th class="min-w-[120px]">Market</th>
                      <th class="min-w-[110px]">Representative</th>
                      <th class="hidden 2xl:table-cell">Source</th>
                      <th class="min-w-[160px]">Status</th>
                      <th class="min-w-[110px] text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {contacts.map((row) => (
                      <tr key={row.id} data-testid={`inventory-contact-${row.id}`}>
                        {view === 'available' || view === 'assigned' ? (
                          <td>
                            <input
                              type="checkbox"
                              class="checkbox checkbox-sm"
                              checked={selectedContactIds.includes(row.id)}
                              disabled={view === 'available' && row.inventory_state !== 'available'}
                              onChange={() => toggleContact(row.id)}
                              aria-label={`Select ${row.name || 'contact'}`}
                            />
                          </td>
                        ) : null}
                        <td>
                          <div class="font-medium truncate max-w-[200px]" title={row.name || ''}>{row.name || 'Unnamed'}</div>
                        </td>
                        <td class="whitespace-nowrap">{row.phone || '—'}</td>
                        <td>{[row.city, row.state].filter(Boolean).join(', ') || '—'}</td>
                        <td>{row.owner_name || row.owner_username || 'Unassigned'}</td>
                        <td class="hidden 2xl:table-cell">{formatSourceLabel(row.acquisition_source)}</td>
                        <td>
                          <Badge variant={row.inventory_state === 'available' ? 'success' : row.inventory_state === 'restricted' ? 'error' : 'neutral'} size="sm">
                            {STATE_LABELS[row.inventory_state || ''] || row.status || '—'}
                          </Badge>
                          {row.exclusion_reason ? <div class="text-xs text-base-content/60 mt-0.5">{row.exclusion_reason}</div> : null}
                        </td>
                        <td class="text-right">
                          {row.inventory_state === 'available' && view === 'available' && !selectedCampaign.archived_at ? (
                            <Button variant="ghost" size="xs" outline loading={busy === `one-${row.id}`} onClick={() => void pullAndDial(row)}>
                              Pull &amp; Dial
                            </Button>
                          ) : (
                            <span class="text-xs text-base-content/50">
                              {row.first_outreach_completed_at ? formatOutcomeLabel(row.last_completed_outcome) : '—'}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {contactsTotal > 0 ? (
              <div class="flex justify-end">
                <Pagination page={page} totalPages={contactsPages} onPageChange={(next) => setPage(next)} />
              </div>
            ) : null}
          </>
        )}
      </div>
    );
  }

  if (configLoading) return <LoadingBlock message="Loading Shared Inventory..." />;
  if (configError) return <div class="p-4"><Alert variant="error">{configError}</Alert></div>;
  if (!allocationEnabled) {
    return (
      <div class="p-4">
        <EmptyState>
          <div class="font-medium text-base-content/70">Shared Inventory is not available</div>
          <div class="text-sm mt-1">This feature is disabled in your environment.</div>
        </EmptyState>
      </div>
    );
  }
  if (availableDomains.length === 0) {
    return <div class="p-4"><EmptyState><div class="font-medium text-base-content/70">No contact domains available</div></EmptyState></div>;
  }

  const quickCounts = [10, 25, 50, 100];
  return (
    <div class="p-4 space-y-4 max-w-[1800px] mx-auto" data-testid="shared-inventory-page">
      <PageHeader
        title="Shared Inventory"
        subtitle="Find available contacts and add them to your work queue."
        actions={
          <div class="flex flex-wrap gap-2">
            <Button variant="ghost" size="sm" onClick={() => { void loadCampaigns(domain, showArchived); void loadCapacity(); }} loading={campaignsLoading}>Refresh</Button>
            <Button variant="ghost" size="sm" outline onClick={() => navigate('/work')}>Go to My Work</Button>
          </div>
        }
      />

      <div class="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" class="tabs tabs-boxed w-fit">
          {availableDomains.map((d) => (
            <button key={d} type="button" role="tab" class={`tab ${domain === d ? 'tab-active' : ''}`} onClick={() => { setDomain(d); setSelectedId(null); setCampaignSearch(''); setMarketFilter(''); setSourceFilter(''); setAvailableOnly(false); setSelectedContactIds([]); }} data-testid={`inventory-domain-${d}`}>
              {DOMAIN_META[d].label}
            </button>
          ))}
        </div>
        {capacity ? (
          <div class="text-sm text-base-content/70" data-testid="personal-capacity">
            You can pull up to <strong>{capacity.remaining_capacity}</strong> more ({capacity.active_unworked} of {capacity.cap} active contacts in your queues)
          </div>
        ) : null}
      </div>

      {notice ? (
        <Alert variant="success" class="alert-soft">
          <div class="flex flex-wrap items-center justify-between gap-2 w-full">
            <span>{notice}</span>
            {noticeShowWork ? <Button variant="ghost" size="xs" onClick={() => navigate('/work')}>Go to My Work</Button> : null}
          </div>
        </Alert>
      ) : null}
      {actionError ? <Alert variant="error">{actionError}</Alert> : null}
      {campaignsError ? <Alert variant="error">{campaignsError}</Alert> : null}

      <div class="grid grid-cols-1 xl:grid-cols-[330px_minmax(0,1fr)] gap-4 items-start">
        <aside class="space-y-3 min-w-0">
          <Card>
            <CardBody class="p-3 space-y-2">
              <FormField label="Find campaign">
                <TextInput value={campaignSearch} onInput={(e) => setCampaignSearch((e.target as HTMLInputElement).value)} placeholder="Campaign, market or source" data-testid="campaign-search" />
              </FormField>
              <div class="grid grid-cols-2 gap-2">
                <FormField label="Market">
                  <TextInput value={marketFilter} onInput={(e) => setMarketFilter((e.target as HTMLInputElement).value)} placeholder="Nashville / TN" />
                </FormField>
                <FormField label="Source">
                  <SelectInput value={sourceFilter} onChange={(e) => setSourceFilter((e.target as HTMLSelectElement).value)}>
                    <option value="">All sources</option>
                    {sourceOptions.map((s) => <option key={s} value={s}>{formatSourceLabel(s)}</option>)}
                  </SelectInput>
                </FormField>
              </div>
              <div class="flex flex-wrap items-center justify-between gap-2 text-sm">
                <label class="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" class="checkbox checkbox-sm" checked={availableOnly} onChange={(e) => setAvailableOnly((e.target as HTMLInputElement).checked)} data-testid="available-only" />
                  <span>Available inventory only</span>
                </label>
                <label class="flex items-center gap-2 cursor-pointer text-xs text-base-content/65">
                  <input type="checkbox" class="checkbox checkbox-xs" checked={showArchived} onChange={(e) => setShowArchived((e.target as HTMLInputElement).checked)} />
                  <span>Show archived</span>
                </label>
              </div>
            </CardBody>
          </Card>

          {campaignsLoading && domainCampaigns.length === 0 ? (
            <LoadingBlock message="Loading campaigns..." />
          ) : filteredCampaigns.length === 0 ? (
            <EmptyState>
              <div class="font-medium text-base-content/70">No campaigns match</div>
              <div class="text-sm mt-1">Adjust the search or filters.</div>
            </EmptyState>
          ) : (
            Object.keys(groupedCampaigns).map((role) => (
              <Card key={role}>
                <CardBody class="p-3">
                  <div class="text-xs font-semibold uppercase tracking-wide text-base-content/60 mb-2">{ROLE_HEADINGS[role] || 'Campaigns'}</div>
                  <div class="space-y-2">{groupedCampaigns[role].map(renderCampaignCard)}</div>
                </CardBody>
              </Card>
            ))
          )}
        </aside>

        <section class="min-w-0">{renderSelectedCampaign()}</section>
      </div>

      <Modal open={allocateOpen} onClose={() => { if (busy !== 'pull') setAllocateOpen(false); }} title={`Pull Contacts — ${selectedCampaign?.name || ''}`}>
        <div class="space-y-3" data-testid="pull-contacts-modal">
          <div class="text-sm text-base-content/70">
            Available now: <strong>{selectedCampaign?.counts.available ?? 0}</strong>.
            {capacity ? <> You can pull up to <strong>{capacity.remaining_capacity}</strong> more under your {capacity.cap}-contact limit.</> : null}
          </div>
          {actionError ? <Alert variant="error">{actionError}</Alert> : null}
          <div class="flex flex-wrap gap-2">
            {quickCounts.map((n) => (
              <Button key={n} variant={pullMode === 'batch' && pullCount === n ? 'primary' : 'ghost'} outline={!(pullMode === 'batch' && pullCount === n)} size="sm" onClick={() => { setPullMode('batch'); setPullCount(n); changePullInputs(); }}>{n}</Button>
            ))}
            <Button variant={pullMode === 'batch' && pullCount === -1 ? 'primary' : 'ghost'} outline={!(pullMode === 'batch' && pullCount === -1)} size="sm" onClick={() => { setPullMode('batch'); setPullCount(-1); changePullInputs(); }}>Custom</Button>
            {pullMode === 'selected' ? (
              <Badge variant="primary">{selectedContactIds.length} selected</Badge>
            ) : null}
          </div>
          {pullMode === 'batch' && pullCount === -1 ? (
            <FormField label="Quantity">
              <TextInput type="number" min={1} value={customCount} onInput={(e) => { setCustomCount((e.target as HTMLInputElement).value); changePullInputs(); }} placeholder="Number of contacts" />
            </FormField>
          ) : null}
          {pullMode !== 'selected' ? (
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField label="Filter: search">
                <TextInput value={pullSearch} onInput={(e) => { setPullSearch((e.target as HTMLInputElement).value); changePullInputs(); }} placeholder="Name, phone or email" />
              </FormField>
              <FormField label="Filter: market/city">
                <TextInput value={pullMarket} onInput={(e) => { setPullMarket((e.target as HTMLInputElement).value); changePullInputs(); }} placeholder="Nashville" />
              </FormField>
              <FormField label="Filter: source">
                <TextInput value={pullSource} onInput={(e) => { setPullSource((e.target as HTMLInputElement).value); changePullInputs(); }} placeholder="Zillow, PropWire..." />
              </FormField>
              <FormField label="Filter: acquisition method">
                <SelectInput value={pullMethod} onChange={(e) => { setPullMethod((e.target as HTMLSelectElement).value); changePullInputs(); }}>
                  <option value="">Any method</option>
                  <option value="listing_scrape">Listing scrape</option>
                  <option value="directory_scrape">Directory scrape</option>
                  <option value="csv_import">CSV import</option>
                  <option value="manual">Manual</option>
                </SelectInput>
              </FormField>
            </div>
          ) : null}
          {isManager ? (
            <>
              <div class="rounded-box border border-base-300 p-2 space-y-2">
                <label class="flex items-center gap-2 text-sm font-medium">
                  <input type="checkbox" class="checkbox checkbox-sm" checked={balancedMode} onChange={(e) => setBalancedMode((e.target as HTMLInputElement).checked)} disabled={pullMode === 'one'} />
                  Distribute evenly across multiple representatives
                </label>
                {balancedMode ? (
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-1">
                    {representatives.filter((rep) => rep[`${domain === 'lead' ? 'lead' : domain}_access` as keyof InventoryRepresentative]).map((rep) => (
                      <label key={rep.id} class="flex items-center gap-2 text-sm">
                        <input type="checkbox" class="checkbox checkbox-sm" checked={balancedRepIds.includes(rep.id)} onChange={(e) => setBalancedRepIds((prev) => (e.target as HTMLInputElement).checked ? [...prev, rep.id] : prev.filter((id) => id !== rep.id))} />
                        {rep.name} ({rep.username})
                      </label>
                    ))}
                  </div>
                ) : null}
              </div>
              <FormField label="Assign to">
                <SelectInput value={targetOperatorId} onChange={(e) => setTargetOperatorId((e.target as HTMLSelectElement).value)} disabled={balancedMode}>
                  <option value="">Myself</option>
                  {representatives.filter((rep) => rep[`${domain === 'lead' ? 'lead' : domain}_access` as keyof InventoryRepresentative]).map((rep) => (
                    <option key={rep.id} value={rep.id}>{rep.name} ({rep.username})</option>
                  ))}
                </SelectInput>
              </FormField>
              {!balancedMode ? (
                <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <FormField label="Cap override">
                    <TextInput type="number" min={1} value={capOverride} onInput={(e) => setCapOverride((e.target as HTMLInputElement).value)} placeholder="Leave blank for standard limit" />
                  </FormField>
                  <FormField label="Override reason">
                    <TextInput value={overrideReason} onInput={(e) => setOverrideReason((e.target as HTMLInputElement).value)} placeholder="Required for override" />
                  </FormField>
                </div>
              ) : null}
            </>
          ) : null}
          <div class="flex justify-end gap-2 pt-1">
            <Button variant="ghost" onClick={() => setAllocateOpen(false)} disabled={busy === 'pull'}>Cancel</Button>
            <Button variant="primary" loading={busy === 'pull'} onClick={() => void submitPull()} data-testid="confirm-pull-contacts">
              Pull {effectivePullCount() || 0} Contact{effectivePullCount() === 1 ? '' : 's'}
            </Button>
          </div>
          {lastAllocation ? (
            <Alert variant="info" class="text-sm">Added {lastAllocation.allocated_count} contact(s). {lastAllocation.remaining_eligible} still available.</Alert>
          ) : null}
        </div>
      </Modal>

      <Modal open={reassignOpen} onClose={() => { if (busy !== 'reassign') setReassignOpen(false); }} title={`Reassign ${selectedContactIds.length} contact(s)`}>
        <div class="space-y-3" data-testid="reassign-modal">
          <p class="text-sm text-base-content/70">Work state, history and outcomes stay with the contact.</p>
          {actionError ? <Alert variant="error">{actionError}</Alert> : null}
          <FormField label="New representative">
            <SelectInput value={reassignTarget} onChange={(e) => setReassignTarget((e.target as HTMLSelectElement).value)}>
              <option value="">Choose representative...</option>
              {representatives.filter((rep) => rep[`${domain === 'lead' ? 'lead' : domain}_access` as keyof InventoryRepresentative]).map((rep) => (
                <option key={rep.id} value={rep.id}>{rep.name} ({rep.username})</option>
              ))}
            </SelectInput>
          </FormField>
          <label class="flex items-start gap-2 text-sm">
            <input type="checkbox" class="checkbox checkbox-sm mt-0.5" checked={reassignTransfer} onChange={(e) => setReassignTransfer((e.target as HTMLInputElement).checked)} />
            <span>Transfer open follow-ups, callbacks and text assignments</span>
          </label>
          <FormField label="Reason (optional)">
            <TextInput value={reassignReason} onInput={(e) => setReassignReason((e.target as HTMLInputElement).value)} placeholder="Territory change or workload balance" />
          </FormField>
          <div class="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setReassignOpen(false)} disabled={busy === 'reassign'}>Cancel</Button>
            <Button variant="primary" loading={busy === 'reassign'} onClick={() => void submitReassign()} data-testid="confirm-reassign">Reassign Contacts</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
