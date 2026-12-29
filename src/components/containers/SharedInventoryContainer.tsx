/**
 * frontend/src/components/containers/SharedInventoryContainer.tsx
 *
 * Phase 3 Shared Inventory workspace:
 * - domain tabs (Listing/Directory Agents, Buyers, Seller Prospects)
 * - campaign inventory cards with depletion counts
 * - default Available view + Assigned/Blocked/Worked/Relationships/Restricted/
 *   Needs Review/History secondary views
 * - Pull Contacts (presets/custom, cap-aware), Allocate One & Dial
 * - Archive/Restore (normal deletion replaced by archiving)
 * - manager Needs Review resolve workflow
 */

import { useEffect, useMemo, useState } from 'preact/hooks';
import { useLocation } from 'wouter-preact';
import {
  apiAllocateInventory,
  apiArchiveInventoryCampaign,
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
  type InventoryCounts,
  type InventoryDomain,
  type InventoryRepresentative,
} from '../../api/client';
import { usePhase3Config } from '../../hooks/usePhase3Config';
import {
  authState,
  canAccessAgents,
  canAccessBuyers,
  canAccessProspects,
  isAdmin,
} from '../../lib/auth';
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
  SelectInput,
  Stats,
  StatItem,
  TextInput,
} from '../ui';

const DOMAIN_META: Record<InventoryDomain, { label: string; singular: string; dialerType: string }> = {
  agent: { label: 'Agents', singular: 'Agent', dialerType: 'agent' },
  buyer: { label: 'Buyers', singular: 'Buyer', dialerType: 'buyer' },
  lead: { label: 'Seller Prospects', singular: 'Prospect', dialerType: 'prospect' },
};

const ROLE_LABELS: Record<string, string> = {
  import_inventory: 'Initial Import Inventory',
  inbound_source: 'Inbound / Source Queues',
  curated: 'Curated Campaigns',
};

const VIEW_TABS: { key: string; label: string }[] = [
  { key: 'available', label: 'Available' },
  { key: 'blocked', label: 'Blocked / Waiting' },
  { key: 'assigned', label: 'Assigned' },
  { key: 'worked', label: 'Worked' },
  { key: 'relationships', label: 'Relationships' },
  { key: 'restricted', label: 'Restricted / DNC' },
  { key: 'history', label: 'History' },
];

const STATE_LABELS: Record<string, string> = {
  available: 'Available',
  unallocated_blocked: 'Temporarily unavailable',
  assigned_unworked_ready: 'Work Queue',
  assigned_unworked_blocked: 'Blocked',
  assigned_worked: 'Worked',
  worked_unowned: 'Worked (unassigned)',
  relationships: 'Relationship',
  disqualified: 'Disqualified',
  restricted: 'Restricted / DNC',
  needs_review: 'Needs Review',
};

function count(c: InventoryCounts | undefined, key: keyof InventoryCounts): number {
  return Number(c?.[key] ?? 0);
}

function roleHeading(role: string): string {
  return ROLE_LABELS[role] ?? role;
}

function EmptyHint({ title, description }: { title: string; description?: string }) {
  return (
    <EmptyState>
      <div class="font-medium text-base-content/70">{title}</div>
      {description ? <div class="text-sm mt-1 max-w-xl mx-auto">{description}</div> : null}
    </EmptyState>
  );
}

export function SharedInventoryContainer() {
  const [, navigate] = useLocation();
  const { isLoading: configLoading, error: configError, phase3, allocationEnabled } = usePhase3Config();
  const isManager = isAdmin.value || authState.value.profile?.role === 'manager';

  const availableDomains = useMemo<InventoryDomain[]>(() => {
    const domains: InventoryDomain[] = [];
    if (canAccessAgents.value) domains.push('agent');
    if (canAccessBuyers.value) domains.push('buyer');
    if (canAccessProspects.value) domains.push('lead');
    return domains;
  }, [canAccessAgents.value, canAccessBuyers.value, canAccessProspects.value]);

  const [domain, setDomain] = useState<InventoryDomain>('agent');
  const [showArchived, setShowArchived] = useState(false);
  const [campaigns, setCampaigns] = useState<InventoryCampaign[]>([]);
  const [campaignsLoading, setCampaignsLoading] = useState(false);
  const [campaignsError, setCampaignsError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [view, setView] = useState('available');
  const [page, setPage] = useState(1);
  const [contacts, setContacts] = useState<InventoryContactRow[]>([]);
  const [contactsTotal, setContactsTotal] = useState(0);
  const [contactsPages, setContactsPages] = useState(1);
  const [contactsLoading, setContactsLoading] = useState(false);
  const [contactsError, setContactsError] = useState<string | null>(null);
  const [selectedContactIds, setSelectedContactIds] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const [allocateOpen, setAllocateOpen] = useState(false);
  const [pullMode, setPullMode] = useState<'batch' | 'one'>('batch');
  const [pullCount, setPullCount] = useState(25);
  const [customCount, setCustomCount] = useState('');
  const [pullMarket, setPullMarket] = useState('');
  const [pullSource, setPullSource] = useState('');
  const [targetOperatorId, setTargetOperatorId] = useState('');
  const [capOverride, setCapOverride] = useState('');
  const [overrideReason, setOverrideReason] = useState('');
  const [lastAllocation, setLastAllocation] = useState<AllocationResponse | null>(null);
  const [balancedMode, setBalancedMode] = useState(false);
  const [balancedRepIds, setBalancedRepIds] = useState<string[]>([]);
  const [reassignOpen, setReassignOpen] = useState(false);
  const [reassignTarget, setReassignTarget] = useState('');
  const [reassignTransfer, setReassignTransfer] = useState(true);
  const [reassignReason, setReassignReason] = useState('');
  const [reassignResult, setReassignResult] = useState<string | null>(null);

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
    if (availableDomains.length > 0 && !availableDomains.includes(domain)) {
      setDomain(availableDomains[0]);
    }
  }, [availableDomains, domain]);

  const selectedCampaign = campaigns.find((c) => c.id === selectedId) ?? null;
  const domainCampaigns = useMemo(
    () => campaigns.filter((c) => c.domain === domain),
    [campaigns, domain],
  );
  const groupedCampaigns = useMemo(() => {
    const groups: Record<string, InventoryCampaign[]> = {};
    for (const campaign of domainCampaigns) {
      const key = campaign.campaign_role;
      if (!groups[key]) groups[key] = [];
      groups[key].push(campaign);
    }
    return groups;
  }, [domainCampaigns]);

  async function loadCampaigns(domainArg: InventoryDomain = domain, archivedArg: boolean = showArchived) {
    if (!allocationEnabled) return;
    setCampaignsLoading(true);
    setCampaignsError(null);
    try {
      const result = await apiListInventoryCampaigns(domainArg, archivedArg);
      setCampaigns(Array.isArray(result?.items) ? result.items : []);
    } catch (err) {
      setCampaignsError((err as Error).message || 'Could not load shared inventory.');
    } finally {
      setCampaignsLoading(false);
    }
  }

  useEffect(() => {
    if (!allocationEnabled) return;
    setSelectedId(null);
    setView('available');
    setPage(1);
    setSelectedContactIds([]);
    void loadCampaigns(domain, showArchived);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [domain, showArchived, allocationEnabled]);

  useEffect(() => {
    if (!selectedCampaign) return;
    if (selectedCampaign.domain !== domain) return;
    void loadContacts(selectedCampaign.id, domain, view, page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, domain, view, page, campaigns.length]);

  useEffect(() => {
    if (!isManager || !allocationEnabled) return;
    void apiListInventoryRepresentatives()
      .then((res) => setRepresentatives(Array.isArray(res?.items) ? res.items : []))
      .catch(() => setRepresentatives([]));
  }, [isManager, allocationEnabled]);

  async function loadContacts(campaignId: string, domainArg: InventoryDomain, viewArg: string, pageArg: number) {
    setContactsLoading(true);
    setContactsError(null);
    try {
      const res = await apiListInventoryCampaignContacts(campaignId, domainArg, viewArg, {
        page: pageArg,
        per_page: 25,
      });
      setContacts(Array.isArray(res.items) ? res.items : []);
      setContactsTotal(Number(res.total ?? 0));
      setContactsPages(Number(res.pages ?? 1));
      const campaign = res.campaign;
      if (campaign) {
        setCampaigns((prev) => prev.map((c) => (c.id === campaign.id ? campaign : c)));
      }
    } catch (err) {
      setContactsError((err as Error).message || 'Could not load campaign contacts.');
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
    setLastAllocation(null);
    setNotice(null);
    setActionError(null);
  }

  function openPull() {
    setPullMode('batch');
    setPullCount(25);
    setCustomCount('');
    setPullMarket('');
    setPullSource('');
    setTargetOperatorId('');
    setCapOverride('');
    setOverrideReason('');
    setLastAllocation(null);
    setBalancedMode(false);
    setBalancedRepIds([]);
    setActionError(null);
    setAllocateOpen(true);
  }

  function effectivePullCount(): number {
    if (pullMode === 'one') return 1;
    if (pullCount === -1) return Math.max(1, Number(customCount) || 0);
    return pullCount;
  }

  async function submitPull() {
    if (!selectedCampaign) return;
    const n = effectivePullCount();
    if (!Number.isFinite(n) || n < 1) {
      setActionError('Enter a valid number of contacts to pull.');
      return;
    }
    const filters: Record<string, unknown> = {};
    if (pullMarket.trim()) filters.market_city = pullMarket.trim();
    if (pullSource.trim()) filters.acquisition_source = pullSource.trim();
    const cap = Number(capOverride);
    if (capOverride.trim() && (!Number.isFinite(cap) || cap < 1)) {
      setActionError('Cap override must be a positive number.');
      return;
    }
    if (capOverride.trim() && !overrideReason.trim()) {
      setActionError('An override reason is required.');
      return;
    }
    setBusy('pull');
    setActionError(null);
    try {
      const useBalanced = isManager && balancedMode && balancedRepIds.length > 0;
      const result = await apiAllocateInventory({
        domain,
        campaign_id: selectedCampaign.id,
        count: n,
        target_operator_id: !useBalanced && targetOperatorId ? targetOperatorId : undefined,
        target_operator_ids: useBalanced ? balancedRepIds : undefined,
        filters,
        idempotency_key: `pull-${selectedCampaign.id}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
        cap_override: !useBalanced && capOverride.trim() ? cap : undefined,
        override_reason: !useBalanced && capOverride.trim() ? overrideReason.trim() : undefined,
      });
      if ('batches' in result) {
        setLastAllocation(null);
        setNotice(
          `Distributed ${result.allocated_count} of ${result.requested_count} contact(s) across ${result.targets.length} representative(s).`,
        );
      } else {
        setLastAllocation(result);
        setNotice(
          result.allocated_count > 0
            ? `Allocated ${result.allocated_count} of ${result.requested_count} contact(s). ${result.remaining_eligible} eligible remain.`
            : `No eligible contacts were available. ${result.remaining_eligible} eligible remain.`,
        );
      }
      setAllocateOpen(false);
      setSelectedId(selectedCampaign.id);
      setView('available');
      setPage(1);
      await loadCampaigns(domain, showArchived);
    } catch (err) {
      setActionError((err as Error).message || 'Allocation failed.');
    } finally {
      setBusy(null);
    }
  }

  async function allocateOneAndDial(contact: InventoryContactRow) {
    if (!selectedCampaign) return;
    setBusy(`one-${contact.id}`);
    setActionError(null);
    try {
      const result = await apiAllocateInventory({
        domain,
        campaign_id: selectedCampaign.id,
        count: 1,
        entity_id: contact.id,
        idempotency_key: `one-${selectedCampaign.id}-${contact.id}-${Date.now()}`,
      });
      if (result.allocated_count !== 1) {
        setActionError('Contact is no longer available to allocate.');
        await loadCampaigns(domain, showArchived);
        return;
      }
      navigate(`/dialer/${selectedCampaign.id}?type=${DOMAIN_META[domain].dialerType}&mode=mine`);
    } catch (err) {
      setActionError((err as Error).message || 'Could not allocate contact.');
    } finally {
      setBusy(null);
    }
  }

  async function handleArchive(campaign: InventoryCampaign) {
    setBusy(`archive-${campaign.id}`);
    setActionError(null);
    try {
      await apiArchiveInventoryCampaign(campaign.id, campaign.domain);
      setNotice(`Archived "${campaign.name}". Contacts and history were preserved.`);
      if (selectedId === campaign.id) setSelectedId(null);
      await loadCampaigns(domain, showArchived);
    } catch (err) {
      setActionError((err as Error).message || 'Could not archive campaign.');
    } finally {
      setBusy(null);
    }
  }

  async function handleRestore(campaign: InventoryCampaign) {
    setBusy(`restore-${campaign.id}`);
    setActionError(null);
    try {
      await apiRestoreInventoryCampaign(campaign.id, campaign.domain);
      setNotice(`Restored "${campaign.name}" to active inventory.`);
      await loadCampaigns(domain, showArchived);
    } catch (err) {
      setActionError((err as Error).message || 'Could not restore campaign.');
    } finally {
      setBusy(null);
    }
  }

  async function handleReturnSelected() {
    if (!selectedCampaign || selectedContactIds.length === 0) return;
    setBusy('return');
    setActionError(null);
    try {
      const result = await apiReturnUntouched({
        domain,
        entity_ids: selectedContactIds,
        reason: 'Returned untouched from Shared Inventory',
      });
      setNotice(`Returned ${result.returned_count} untouched contact(s) to shared inventory.`);
      if (result.skipped?.length) {
        setActionError(
          `${result.skipped.length} contact(s) were skipped: ${result.skipped
            .map((s) => s.reason.replace(/_/g, ' '))
            .join(', ')}`,
        );
      }
      setSelectedContactIds([]);
      await loadCampaigns(domain, showArchived);
      await loadContacts(selectedCampaign.id, domain, view, page);
    } catch (err) {
      setActionError((err as Error).message || 'Could not return contacts.');
    } finally {
      setBusy(null);
    }
  }

  async function submitReassign() {
    if (!reassignTarget || selectedContactIds.length === 0) {
      setActionError('Select a representative to receive the reassigned contacts.');
      return;
    }
    setBusy('reassign');
    setActionError(null);
    try {
      const res = await apiReassignInventory({
        domain,
        entity_ids: selectedContactIds,
        target_operator_id: reassignTarget,
        transfer_commitments: reassignTransfer,
        reason: reassignReason.trim() || undefined,
      });
      const movedText = `Transferred ${res.transferred.events} event(s), ${res.transferred.callbacks} callback(s), ${res.transferred.conversations} conversation(s).`;
      setReassignResult(`Reassigned ${res.reassigned_count} contact(s). ${movedText}`);
      setNotice(`Reassigned ${res.reassigned_count} contact(s). ${movedText}`);
      if (res.skipped?.length) {
        setActionError(
          `${res.skipped.length} skipped: ${res.skipped.map((s) => s.reason.replace(/_/g, ' ')).join(', ')}`,
        );
      }
      setReassignOpen(false);
      setSelectedContactIds([]);
      await loadCampaigns(domain, showArchived);
      if (selectedContactIds.length >= 0) {
        // keep selected campaign open; if selectedId still exists, refresh view
        const still = campaigns.find((c) => c.id === selectedId);
        if (still) await loadContacts(still.id, domain, view, page);
      }
    } catch (err) {
      setActionError((err as Error).message || 'Could not reassign contacts.');
    } finally {
      setBusy(null);
    }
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
      setReviewError((err as Error).message || 'Could not load Needs Review.');
    } finally {
      setReviewLoading(false);
    }
  }

  async function resolveReview(action: 'assign' | 'not_inventory') {
    if (reviewSelected.length === 0) {
      setReviewError('Select at least one contact.');
      return;
    }
    if (action === 'assign' && !reviewTarget) {
      setReviewError('Choose a representative to assign.');
      return;
    }
    setBusy(`review-${action}`);
    setReviewError(null);
    try {
      const res = await apiResolveInventoryReview({
        domain,
        entity_ids: reviewSelected,
        action,
        target_operator_id: action === 'assign' ? reviewTarget : undefined,
        reason: reviewReason.trim() || undefined,
      });
      setNotice(
        action === 'assign'
          ? `Assigned ${res.resolved_count} reviewed contact(s).`
          : `Marked ${res.resolved_count} reviewed contact(s) as not shared inventory.`,
      );
      setReviewSelected([]);
      setReviewOpen(false);
      await loadCampaigns(domain, showArchived);
      if (selectedId) await loadContacts(selectedId, domain, view, page);
    } catch (err) {
      setReviewError((err as Error).message || 'Could not resolve review items.');
    } finally {
      setBusy(null);
    }
  }

  function toggleContact(id: string) {
    setSelectedContactIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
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
        class={`w-full rounded-box border p-3 text-left transition ${
          active ? 'border-primary bg-primary/10' : 'border-base-300 bg-base-100 hover:bg-base-200'
        }`}
        onClick={() => selectCampaign(campaign.id)}
        data-testid={`inventory-campaign-${campaign.id}`}
      >
        <div class="flex items-start justify-between gap-2">
          <div>
            <div class="font-semibold text-sm">{campaign.name}</div>
            <div class="text-xs text-base-content/60">
              {[campaign.market_city, campaign.market_state].filter(Boolean).join(', ') || campaign.source_channel || 'No market set'}
            </div>
          </div>
          {campaign.archived_at ? <Badge variant="neutral">Archived</Badge> : null}
        </div>
        <div class="mt-2 flex flex-wrap gap-1.5">
          <Badge variant={count(c, 'available') > 0 ? 'success' : 'ghost'}>
            {count(c, 'available')} available
          </Badge>
          <Badge variant="ghost">{count(c, 'unique_total')} total</Badge>
          {count(c, 'assigned_unworked_ready') + count(c, 'assigned_unworked_blocked') > 0 ? (
            <Badge variant="info">
              {count(c, 'assigned_unworked_ready') + count(c, 'assigned_unworked_blocked')} assigned
            </Badge>
          ) : null}
          {count(c, 'needs_review') > 0 ? <Badge variant="warning">{count(c, 'needs_review')} review</Badge> : null}
        </div>
      </button>
    );
  }

  function renderSelectedCampaign() {
    if (!selectedCampaign) {
      return (
        <EmptyHint
          title="Select a campaign"
          description="Choose a shared inventory campaign to see available contacts, depletion counts and allocation controls."
        />
      );
    }
    const c = selectedCampaign.counts;
    const activeTab = reviewOpen ? 'review' : view;
    return (
      <div class="space-y-4">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 class="text-xl font-semibold">{selectedCampaign.name}</h2>
            <div class="text-sm text-base-content/60">
              {[selectedCampaign.market_city, selectedCampaign.market_state].filter(Boolean).join(', ') || 'No market set'}
              {' Â· '}
              {roleHeading(selectedCampaign.campaign_role)}
              {selectedCampaign.source_channel ? ` Â· ${selectedCampaign.source_channel}` : ''}
              {selectedCampaign.archived_at ? ' Â· Archived' : ''}
            </div>
          </div>
          <div class="flex flex-wrap gap-2">
            {selectedCampaign.archived_at ? (
              <Button outline size="sm" loading={busy === `restore-${selectedCampaign.id}`} onClick={() => void handleRestore(selectedCampaign)}>
                Restore Campaign
              </Button>
            ) : (
              <>
                <Button variant="primary" size="sm" onClick={openPull} disabled={!allocationEnabled}>
                  Pull Contacts
                </Button>
                <Button variant="ghost" size="sm" loading={busy === `archive-${selectedCampaign.id}`} onClick={() => void handleArchive(selectedCampaign)}>
                  Archive
                </Button>
              </>
            )}
          </div>
        </div>

        <Stats>
          <StatItem title="Available to Pull" value={count(c, 'available')} />
          <StatItem title="Assigned / In Progress" value={count(c, 'assigned_unworked_ready') + count(c, 'assigned_unworked_blocked')} />
          <StatItem title="Worked" value={count(c, 'assigned_worked') + count(c, 'worked_unowned')} />
          <StatItem title="Relationships" value={count(c, 'established_relationships')} />
          <StatItem title="Restricted / DNC" value={count(c, 'restricted')} />
          <StatItem title="Total Unique" value={count(c, 'unique_total')} />
        </Stats>

        <div role="tablist" class="tabs tabs-border flex-wrap">
          {VIEW_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              class={`tab ${activeTab === tab.key ? 'tab-active' : ''}`}
              onClick={() => {
                setView(tab.key);
                setPage(1);
                setSelectedContactIds([]);
                setReviewOpen(false);
              }}
            >
              {tab.label}
            </button>
          ))}
          {isManager ? (
            <button
              type="button"
              role="tab"
              class={`tab ${activeTab === 'review' ? 'tab-active' : ''}`}
              onClick={() => void openReview()}
            >
              Needs Review ({count(c, 'needs_review')})
            </button>
          ) : null}
        </div>

        {reviewOpen ? (
          <Card>
            <CardBody>
              <div class="flex flex-wrap items-center justify-between gap-2">
                <CardTitle>Needs Review â€” {DOMAIN_META[domain].label}</CardTitle>
                <Badge variant="warning">{reviewTotal} requiring review</Badge>
              </div>
              <p class="text-sm text-base-content/70">
                Legacy unowned contacts with prior outreach or evidence. These are not available in Shared Inventory until a manager assigns them or marks them not shared inventory.
              </p>
              {reviewError ? <Alert variant="error" class="mt-3">{reviewError}</Alert> : null}
              {reviewLoading ? (
                <LoadingBlock message="Loading Needs Review..." />
              ) : reviewItems.length === 0 ? (
                <EmptyHint title="Nothing needs review" description="No ambiguous legacy contacts are waiting for a decision." />
              ) : (
                <>
                  <div class="mt-3 flex flex-wrap items-end gap-2">
                    <FormField label="Assign to representative">
                      <SelectInput value={reviewTarget} onChange={(e) => setReviewTarget((e.target as HTMLSelectElement).value)}>
                        <option value="">Choose representative...</option>
                        {representatives.map((rep) => (
                          <option key={rep.id} value={rep.id}>
                            {rep.name} ({rep.username})
                          </option>
                        ))}
                      </SelectInput>
                    </FormField>
                    <FormField label="Review note (optional)">
                      <TextInput value={reviewReason} onInput={(e) => setReviewReason((e.target as HTMLInputElement).value)} placeholder="Reason for decision" />
                    </FormField>
                  </div>
                  <div class="mt-3 flex flex-wrap gap-2">
                    <Button variant="primary" size="sm" loading={busy === 'review-assign'} disabled={reviewSelected.length === 0} onClick={() => void resolveReview('assign')}>
                      Assign Selected ({reviewSelected.length})
                    </Button>
                    <Button outline size="sm" loading={busy === 'review-not_inventory'} disabled={reviewSelected.length === 0} onClick={() => void resolveReview('not_inventory')}>
                      Mark Not Shared Inventory
                    </Button>
                  </div>
                  <div class="overflow-x-auto mt-3">
                    <table class="table table-sm">
                      <thead>
                        <tr>
                          <th>
                            <input
                              type="checkbox"
                              class="checkbox checkbox-sm"
                              checked={reviewItems.length > 0 && reviewSelected.length === reviewItems.length}
                              onChange={(e) => {
                                const checked = (e.target as HTMLInputElement).checked;
                                setReviewSelected(checked ? reviewItems.map((r) => r.id) : []);
                              }}
                            />
                          </th>
                          <th>Contact</th>
                          <th>Phone</th>
                          <th>Market</th>
                          <th>Source</th>
                          <th>Why it needs review</th>
                        </tr>
                      </thead>
                      <tbody>
                        {reviewItems.map((row) => (
                          <tr key={row.id}>
                            <td>
                              <input
                                type="checkbox"
                                class="checkbox checkbox-sm"
                                checked={reviewSelected.includes(row.id)}
                                onChange={() => toggleReview(row.id)}
                              />
                            </td>
                            <td class="font-medium">{row.name || 'Unnamed'}</td>
                            <td>{row.phone || 'â€”'}</td>
                            <td>{[row.city, row.state].filter(Boolean).join(', ') || 'â€”'}</td>
                            <td>{row.acquisition_source || 'â€”'}</td>
                            <td class="text-xs text-base-content/70">{row.exclusion_reason || 'Legacy evidence needs confirmation'}</td>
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
            {view === 'assigned' && selectedContactIds.length > 0 ? (
              <div class="flex flex-wrap items-center gap-2 rounded-box border border-base-300 bg-base-100 p-2">
                <span class="text-sm">{selectedContactIds.length} selected</span>
                <Button outline size="sm" loading={busy === 'return'} onClick={() => void handleReturnSelected()}>
                  Return Untouched to Shared Inventory
                </Button>
                {isManager ? (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      setReassignTarget('');
                      setReassignTransfer(true);
                      setReassignReason('');
                      setReassignResult(null);
                      setReassignOpen(true);
                    }}
                  >
                    Reassign Selected
                  </Button>
                ) : null}
                <span class="text-xs text-base-content/60">Only genuinely untouched allocations are eligible to return. Reassignment preserves worked state and history.</span>
              </div>
            ) : null}
            {contactsError ? <Alert variant="error">{contactsError}</Alert> : null}
            {contactsLoading ? (
              <LoadingBlock message="Loading contacts..." />
            ) : contacts.length === 0 ? (
              <EmptyHint
                title="No contacts in this view"
                description={
                  view === 'available'
                    ? 'All eligible contacts from this campaign have been allocated or temporarily blocked. Historical contacts remain in Assigned, Worked and History.'
                    : 'No contacts match this view yet.'
                }
              />
            ) : (
              <div class="overflow-x-auto rounded-box border border-base-300 bg-base-100">
                <table class="table table-sm">
                  <thead>
                    <tr>
                      {view === 'assigned' ? <th /> : null}
                      <th>Contact</th>
                      <th>Phone</th>
                      <th>Market</th>
                      <th>Representative</th>
                      <th>Source</th>
                      <th>Status</th>
                      <th>Work state</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {contacts.map((row) => (
                      <tr key={row.id} data-testid={`inventory-contact-${row.id}`}>
                        {view === 'assigned' ? (
                          <td>
                            <input
                              type="checkbox"
                              class="checkbox checkbox-sm"
                              checked={selectedContactIds.includes(row.id)}
                              onChange={() => toggleContact(row.id)}
                            />
                          </td>
                        ) : null}
                        <td class="font-medium">{row.name || 'Unnamed'}</td>
                        <td>{row.phone || 'â€”'}</td>
                        <td>{[row.city, row.state].filter(Boolean).join(', ') || 'â€”'}</td>
                        <td>{row.owner_name || row.owner_username || 'Unassigned'}</td>
                        <td>{row.acquisition_source || 'â€”'}</td>
                        <td>
                          <Badge variant={row.inventory_state === 'available' ? 'success' : row.inventory_state === 'restricted' ? 'error' : 'neutral'}>
                            {STATE_LABELS[row.inventory_state || ''] || row.status || 'â€”'}
                          </Badge>
                          {row.exclusion_reason ? (
                            <div class="text-xs text-base-content/60 mt-0.5">{row.exclusion_reason}</div>
                          ) : null}
                        </td>
                        <td class="text-xs">
                          {row.first_outreach_completed_at
                            ? `Worked Â· ${row.last_completed_outcome || 'recorded'}`
                            : row.owner_operator_id
                              ? 'Assigned Â· not yet reached'
                              : 'Untouched'}
                        </td>
                        <td class="text-right">
                          {row.inventory_state === 'available' && view === 'available' && !selectedCampaign.archived_at ? (
                            <Button
                              outline
                              size="xs"
                              loading={busy === `one-${row.id}`}
                              onClick={() => void allocateOneAndDial(row)}
                            >
                              Allocate 1 &amp; Dial
                            </Button>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {contactsTotal > 0 ? (
              <Pagination
                page={page}
                totalPages={contactsPages}
                onPageChange={(next) => setPage(next)}
              />
            ) : null}
          </>
        )}
      </div>
    );
  }

  if (configLoading) {
    return <LoadingBlock message="Loading Phase 3 inventory configuration..." />;
  }
  if (configError) {
    return <Alert variant="error">Could not load Phase 3 inventory configuration: {configError}</Alert>;
  }
  if (!allocationEnabled) {
    return (
      <div class="p-4">
        <EmptyHint
          title="Shared Inventory is not enabled"
          description="Phase 3 shared inventory is behind a feature flag and is disabled in this environment."
        />
      </div>
    );
  }
  if (availableDomains.length === 0) {
    return (
      <div class="p-4">
        <EmptyHint title="No contact domains available" description="Your account does not have access to Agents, Buyers or Seller Prospects." />
      </div>
    );
  }

  const cap = phase3.config.allocation_cap;
  const quickCounts = [10, 25, 50, 100];

  return (
    <div class="p-4 space-y-4" data-testid="shared-inventory-page">
      <PageHeader
        title="Shared Inventory"
        subtitle="Allocate untouched contacts into persistent responsibility. Campaigns deplete as contacts are allocated and worked; history stays intact."
        actions={
          <div class="flex flex-wrap gap-2">
            <Button variant="ghost" size="sm" onClick={() => void loadCampaigns(domain, showArchived)} loading={campaignsLoading}>
              Refresh
            </Button>
            <Button
              variant="primary" outline={!showArchived}
              size="sm"
              onClick={() => setShowArchived((v) => !v)}
            >
              {showArchived ? 'Hiding archived? Click to show' : 'Show archived campaigns'}
            </Button>
          </div>
        }
      />

      <div role="tablist" class="tabs tabs-boxed w-fit">
        {availableDomains.map((d) => (
          <button
            key={d}
            type="button"
            role="tab"
            class={`tab ${domain === d ? 'tab-active' : ''}`}
            onClick={() => setDomain(d)}
            data-testid={`inventory-domain-${d}`}
          >
            {DOMAIN_META[d].label}
          </button>
        ))}
      </div>

      {notice ? <Alert variant="success" class="alert-soft">{notice}</Alert> : null}
      {actionError ? <Alert variant="error">{actionError}</Alert> : null}
      {campaignsError ? <Alert variant="error">{campaignsError}</Alert> : null}
      {configError ? <Alert variant="error">{configError}</Alert> : null}

      <div class="grid grid-cols-1 lg:grid-cols-[320px_minmax(0,1fr)] gap-4 items-start">
        <aside class="space-y-3">
          {campaignsLoading ? (
            <LoadingBlock message="Loading campaigns..." />
          ) : domainCampaigns.length === 0 ? (
            <EmptyHint
              title="No inventory campaigns"
              description="Import contacts or create a campaign to begin building shared inventory."
            />
          ) : (
            Object.keys(groupedCampaigns).map((role) => (
              <Card key={role}>
                <CardBody class="p-3">
                  <CardTitle class="text-sm">{roleHeading(role)}</CardTitle>
                  <div class="mt-2 space-y-2">{groupedCampaigns[role].map(renderCampaignCard)}</div>
                </CardBody>
              </Card>
            ))
          )}
          <div class="text-xs text-base-content/60 px-1">
            Allocation cap: {cap} active unworked contacts per representative. Contacts are removed from available inventory the moment they are allocated.
          </div>
        </aside>

        <section class="min-w-0">
          {renderSelectedCampaign()}
        </section>
      </div>

      <Modal open={allocateOpen} onClose={() => { if (busy !== 'pull') setAllocateOpen(false); }} title={`Pull Contacts - ${selectedCampaign?.name || ''}`}>
        <div class="space-y-3" data-testid="pull-contacts-modal">
          <div class="text-sm text-base-content/70">
            Available eligible now: <strong>{count(selectedCampaign?.counts, 'available')}</strong>. Allocation gives
            persistent responsibility and removes these contacts from every shared campaign view.
          </div>
          {actionError ? <Alert variant="error">{actionError}</Alert> : null}
          <div class="flex flex-wrap gap-2">
            {quickCounts.map((n) => (
              <Button
                key={n}
                variant={pullMode === 'batch' && pullCount === n ? 'primary' : 'ghost'}
                outline={!(pullMode === 'batch' && pullCount === n)}
                size="sm"
                onClick={() => { setPullMode('batch'); setPullCount(n); }}
              >
                {n}
              </Button>
            ))}
            <Button
              variant={pullMode === 'batch' && pullCount === -1 ? 'primary' : 'ghost'}
              outline={!(pullMode === 'batch' && pullCount === -1)}
              size="sm"
              onClick={() => { setPullMode('batch'); setPullCount(-1); }}
            >
              Custom
            </Button>
            <Button
              variant={pullMode === 'one' ? 'primary' : 'ghost'}
              outline={pullMode !== 'one'}
              size="sm"
              onClick={() => setPullMode('one')}
            >
              Pull 1
            </Button>
          </div>
          {pullMode === 'batch' && pullCount === -1 ? (
            <FormField label="Custom quantity">
              <TextInput
                type="number"
                min={1}
                value={customCount}
                onInput={(e) => setCustomCount((e.target as HTMLInputElement).value)}
                placeholder="Enter number of contacts"
              />
            </FormField>
          ) : null}
          <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
            <FormField label="Filter by market/city (optional)">
              <TextInput value={pullMarket} onInput={(e) => setPullMarket((e.target as HTMLInputElement).value)} placeholder="Nashville" />
            </FormField>
            <FormField label="Filter by acquisition source (optional)">
              <TextInput value={pullSource} onInput={(e) => setPullSource((e.target as HTMLInputElement).value)} placeholder="Zillow, PropWire..." />
            </FormField>
          </div>
          {isManager ? (
            <>
              <div class="rounded-box border border-base-300 p-2 space-y-2">
                <label class="flex items-center gap-2 text-sm font-medium">
                  <input
                    type="checkbox"
                    class="checkbox checkbox-sm"
                    checked={balancedMode}
                    onChange={(e) => setBalancedMode((e.target as HTMLInputElement).checked)}
                  />
                  Distribute evenly across multiple representatives
                </label>
                {balancedMode ? (
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-1">
                    {representatives
                      .filter((rep) => rep[`${domain === 'lead' ? 'lead' : domain}_access` as keyof InventoryRepresentative])
                      .map((rep) => (
                        <label key={rep.id} class="flex items-center gap-2 text-sm">
                          <input
                            type="checkbox"
                            class="checkbox checkbox-sm"
                            checked={balancedRepIds.includes(rep.id)}
                            onChange={(e) => {
                              const checked = (e.target as HTMLInputElement).checked;
                              setBalancedRepIds((prev) =>
                                checked ? [...prev, rep.id] : prev.filter((id) => id !== rep.id),
                              );
                            }}
                          />
                          {rep.name} ({rep.username})
                        </label>
                      ))}
                  </div>
                ) : null}
              </div>
              <FormField label="Assign to (manager/admin optional)">
                <SelectInput value={targetOperatorId} onChange={(e) => setTargetOperatorId((e.target as HTMLSelectElement).value)} disabled={balancedMode}>
                  <option value="">Myself</option>
                  {representatives
                    .filter((rep) => rep[`${domain === 'lead' ? 'lead' : domain}_access` as keyof InventoryRepresentative])
                    .map((rep) => (
                      <option key={rep.id} value={rep.id}>{rep.name} ({rep.username})</option>
                    ))}
                </SelectInput>
              </FormField>
              {!balancedMode ? (
              <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                <FormField label="Cap override (admin/manager)">
                  <TextInput type="number" min={1} value={capOverride} onInput={(e) => setCapOverride((e.target as HTMLInputElement).value)} placeholder="Leave blank for organization cap" />
                </FormField>
                <FormField label="Override reason">
                  <TextInput value={overrideReason} onInput={(e) => setOverrideReason((e.target as HTMLInputElement).value)} placeholder="Required when overriding cap" />
                </FormField>
              </div>
              ) : null}
            </>
          ) : null}
          <div class="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setAllocateOpen(false)} disabled={busy === 'pull'}>Cancel</Button>
            <Button variant="primary" loading={busy === 'pull'} onClick={() => void submitPull()} data-testid="confirm-pull-contacts">
              Pull {effectivePullCount() || 0} Contact{effectivePullCount() === 1 ? '' : 's'}
            </Button>
          </div>
          {lastAllocation ? (
            <Alert variant="info" class="text-sm">
              Allocated {lastAllocation.allocated_count} contact(s). {lastAllocation.remaining_eligible} eligible remain in this campaign.
              {lastAllocation.cap_limited ? ' The organization allocation cap limited this pull.' : ''}
            </Alert>
          ) : null}
        </div>
      </Modal>

      <Modal open={reassignOpen} onClose={() => { if (busy !== 'reassign') setReassignOpen(false); }} title={`Reassign ${selectedContactIds.length} contact(s)`}>
        <div class="space-y-3" data-testid="reassign-modal">
          <p class="text-sm text-base-content/70">
            Reassignment preserves work state, history and existing outcomes. Worked contacts are not reset into initial Work Queue. Only commitments belonging to the old owner or unassigned are eligible to transfer.
          </p>
          {reassignResult ? <Alert variant="success" class="text-sm">{reassignResult}</Alert> : null}
          {actionError ? <Alert variant="error">{actionError}</Alert> : null}
          <FormField label="New responsible representative">
            <SelectInput value={reassignTarget} onChange={(e) => setReassignTarget((e.target as HTMLSelectElement).value)}>
              <option value="">Choose representative...</option>
              {representatives
                .filter((rep) => rep[`${domain === 'lead' ? 'lead' : domain}_access` as keyof InventoryRepresentative])
                .map((rep) => (
                  <option key={rep.id} value={rep.id}>{rep.name} ({rep.username})</option>
                ))}
            </SelectInput>
          </FormField>
          <label class="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              class="checkbox checkbox-sm mt-0.5"
              checked={reassignTransfer}
              onChange={(e) => setReassignTransfer((e.target as HTMLInputElement).checked)}
            />
            <span>Transfer open follow-ups, callbacks and SMS conversation assignments (audited, checked by default)</span>
          </label>
          <FormField label="Reassignment reason (optional)">
            <TextInput value={reassignReason} onInput={(e) => setReassignReason((e.target as HTMLInputElement).value)} placeholder="e.g., Territory change / workload balance" />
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


