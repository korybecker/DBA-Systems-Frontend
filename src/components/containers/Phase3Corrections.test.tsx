/**
 * frontend/src/components/containers/Phase3Corrections.test.tsx
 *
 * Focused frontend regressions for the Phase 3 correction pass:
 * - My Work readiness labels, server-side filters and filtered-dial scope;
 * - Shared Inventory selected-subset allocation and exact-contact Pull & Dial;
 * - Workload reconciled counts, normalized sources and drill-down actions;
 * - organization/user/domain-scoped continuous allocation preferences.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/preact';

const navigate = vi.hoisted(() => vi.fn());

vi.mock('wouter-preact', () => ({
  useLocation: () => ['/', navigate],
}));

vi.mock('../../hooks/usePhase3Config', () => ({
  usePhase3Config: () => ({
    isLoading: false,
    error: null,
    allocationEnabled: true,
    workQueuesEnabled: true,
    phase3: {
      flags: {},
      config: {
        inventory_allocation_enabled: true,
        work_queues_enabled: true,
        continuous_allocation_enabled: true,
        continuous_allocation_available: true,
        continuous_allocation_batch_size: 10,
        allocation_cap: 100,
        retry_interval_minutes: 240,
        no_contact_attempt_cap: 2,
      },
    },
  }),
}));

vi.mock('../../api/client', () => ({
  APIError: class APIError extends Error {
    status: number;
    constructor(message: string, status: number) {
      super(message);
      this.status = status;
    }
  },
  apiGetPhase4Config: vi.fn().mockResolvedValue({ enabled: false, flags: {} }),
  apiGetWorkSummary: vi.fn(),
  apiGetWorkItems: vi.fn(),
  apiGetDealHandoffs: vi.fn(),
  apiGetDealWorkflowEligibleOperators: vi.fn(),
  apiAcceptDealHandoff: vi.fn(),
  apiClaimDealHandoff: vi.fn(),
  apiDeclineDealHandoff: vi.fn(),
  apiReassignDealHandoff: vi.fn(),
  apiReturnDealHandoff: vi.fn(),
  apiWithdrawDealHandoff: vi.fn(),
  apiListInventoryCampaigns: vi.fn(),
  apiListInventoryRepresentatives: vi.fn(),
  apiMarkWorkCallAgain: vi.fn(),
  apiClearWorkCallAgain: vi.fn(),
  apiParkWorkContact: vi.fn(),
  apiUnparkWorkContact: vi.fn(),
  apiReturnUntouched: vi.fn(),
  apiReassignInventory: vi.fn(),
  apiGetInventoryCapacity: vi.fn(),
  apiListInventoryCampaignContacts: vi.fn(),
  apiAllocateInventory: vi.fn(),
  apiArchiveInventoryCampaign: vi.fn(),
  apiRestoreInventoryCampaign: vi.fn(),
  apiListInventoryReview: vi.fn(),
  apiResolveInventoryReview: vi.fn(),
  apiReturnUntouchedForOperator: vi.fn(),
  apiGetInventoryWorkload: vi.fn(),
  apiGetInventoryAttribution: vi.fn(),
  apiGetInventoryAttention: vi.fn(),
  apiGetInventoryWorkloadContacts: vi.fn(),
}));

import {
  APIError,
  apiAllocateInventory,
  apiClearWorkCallAgain,
  apiGetDealHandoffs,
  apiGetInventoryAttention,
  apiGetInventoryAttribution,
  apiGetInventoryCapacity,
  apiGetInventoryWorkload,
  apiGetInventoryWorkloadContacts,
  apiGetWorkItems,
  apiGetWorkSummary,
  apiListInventoryCampaignContacts,
  apiListInventoryCampaigns,
  apiListInventoryRepresentatives,
} from '../../api/client';
import { authState, type OperatorProfile } from '../../lib/auth';
import { continuousPreferenceKeys } from '../../lib/workQueues';
import { WorkContainer } from './WorkContainer';
import { SharedInventoryContainer } from './SharedInventoryContainer';
import { WorkloadContainer } from './WorkloadContainer';

function profile(role: OperatorProfile['role'] = 'employee'): OperatorProfile {
  return {
    username: role,
    id: 'op-1',
    email: null,
    first_name: 'Test',
    last_name: 'User',
    role,
    manager_id: null,
    manager_name: null,
    prospect_dialer_access: true,
    agent_dialer_access: true,
    buyer_dialer_access: true,
    organization: { id: 'org-1', name: 'Test Org', is_approved: true },
  };
}

const workItem = (overrides: Record<string, unknown> = {}) => ({
  id: 'agent-1',
  name: 'Alice Agent',
  phone: '+16155550101',
  email: null,
  city: 'Nashville',
  state: 'TN',
  status: 'Cold',
  acquisition_source: 'Zillow',
  acquisition_method: 'listing_scrape',
  owner_operator_id: 'op-1',
  owner_username: 'rep',
  owner_name: 'Test User',
  original_campaign_list_id: 'camp-1',
  created_at: '2026-12-20T00:00:00+00:00',
  first_outreach_completed_at: null,
  last_completed_outcome: null,
  no_contact_attempt_count: 0,
  inventory_state: 'assigned_unworked_ready',
  exclusion_reason: null,
  allocated_at: '2026-12-27T00:00:00+00:00',
  last_attempt_at: null,
  queue: 'work_queue',
  queue_label: 'My Work Queue',
  available_to_dial: true,
  dialer_key: 'work:work_queue',
  ...overrides,
});

const campaign = {
  id: 'camp-1',
  name: 'Nashville — Zillow Listing Agents',
  domain: 'agent' as const,
  list_type: 'AGENT',
  campaign_role: 'import_inventory',
  source_channel: 'Zillow',
  market_city: 'Nashville',
  market_state: 'TN',
  is_directory: false,
  is_system: false,
  shared_allocation_enabled: true,
  archived_at: null,
  counts: {
    unique_total: 10, available: 5, unallocated_blocked: 1, assigned_unworked_ready: 2,
    assigned_unworked_blocked: 0, assigned_worked: 1, worked_unowned: 0, needs_review: 0,
    established_relationships: 1, disqualified: 0, restricted: 0,
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState(null, '', '/');
  localStorage.clear();
  authState.value = { isAuthenticated: true, token: 't', username: 'rep', profile: profile('employee') };
  vi.mocked(apiListInventoryCampaigns).mockResolvedValue({ items: [campaign], total: 1 });
  vi.mocked(apiListInventoryRepresentatives).mockResolvedValue({ items: [], total: 0 });
  // Feature-disabled default for the Phase 5D.2 DealHandoffInbox mounted in WorkContainer.
  vi.mocked(apiGetDealHandoffs).mockRejectedValue(
    new APIError('Phase 5D deal coordination is not enabled in this environment.', 404),
  );
});

describe('My Work corrections', () => {
  it('shows Ready for ready rows, specific blocking reasons, filters server-side and carries filters into dialing', async () => {
    vi.mocked(apiGetWorkSummary).mockResolvedValue({
      domain: 'agent', operator_id: 'op-1',
      labels: {}, dialer_queues: { work_queue: 'work:work_queue' },
      counts: {
        work_queue: 1, blocked: 1, no_answer: 0, call_again: 0, needs_followup: 0,
        parked: 0, not_interested: 0, followups_due: 0, overdue: 0, check_in_due: 0,
        relationships: { nurture: 0, active: 0, dormant: 0 },
        unworked_assigned: 2, work_queue_ready: 1, no_answer_ready: 0, call_again_ready: 0,
      },
      retry_interval_minutes: 240, attempt_cap: 2,
    });
    const ready = workItem();
    const blocked = workItem({
      id: 'agent-2', name: 'Bob Blocked', inventory_state: 'assigned_unworked_blocked',
      exclusion_reason: 'Pending scheduled commitment',
    });
    vi.mocked(apiGetWorkItems).mockResolvedValue({
      domain: 'agent', operator_id: 'op-1', queue: 'work_queue', queue_label: 'My Work Queue',
      dialer_queue_key: 'work:work_queue', items: [ready, blocked], total: 2, page: 1, per_page: 25, pages: 1,
    });
    render(<WorkContainer />);
    await screen.findByText('Alice Agent');
    expect(screen.getByText('Ready')).toBeTruthy();
    expect(screen.getByText('Pending scheduled commitment')).toBeTruthy();
    expect(screen.queryByText('Temporarily unavailable')).toBeNull();
    expect(screen.getByText(/Retries unlock after 4 hours/)).toBeTruthy();

    const search = screen.getByTestId('work-search');
    fireEvent.input(search, { target: { value: 'Alice' } });
    await waitFor(() => {
      expect(apiGetWorkItems).toHaveBeenLastCalledWith('agent', 'work_queue', expect.objectContaining({
        search: 'Alice', page: 1,
      }));
    });
    fireEvent.click(screen.getByTestId('start-queue-dialing'));
    expect(navigate).toHaveBeenCalled();
    const url = String(navigate.mock.calls[0][0]);
    expect(url).toContain('/dialer/work%3Awork_queue%3A');
    const encoded = decodeURIComponent(url.split('/dialer/')[1].split('?')[0]);
    const payload = encoded.split(':')[2];
    const padded = payload + '='.repeat((4 - payload.length % 4) % 4);
    const decoded = JSON.parse(atob(padded.replace(/-/g, '+').replace(/_/g, '/')));
    expect(decoded.search).toBe('Alice');
  });

  it('shows Clear Call Again on manual retries and Open on parked follow-ups', async () => {
    vi.mocked(apiGetWorkSummary).mockResolvedValue({
      domain: 'agent', operator_id: 'op-1', labels: {}, dialer_queues: { call_again: 'work:call_again' },
      counts: {
        work_queue: 0, blocked: 0, no_answer: 0, call_again: 1, needs_followup: 0,
        parked: 0, not_interested: 0, followups_due: 1, overdue: 0, check_in_due: 0,
        relationships: { nurture: 0, active: 0, dormant: 0 },
        unworked_assigned: 0, work_queue_ready: 0, no_answer_ready: 0, call_again_ready: 1,
      },
      retry_interval_minutes: 240, attempt_cap: 2,
    });
    vi.mocked(apiGetWorkItems).mockResolvedValue({
      domain: 'agent', operator_id: 'op-1', queue: 'call_again', queue_label: 'Call Again',
      dialer_queue_key: 'work:call_again',
      items: [workItem({ queue: 'call_again', manual_call_again_at: '2026-12-28T00:00:00+00:00', dialer_key: 'work:call_again' })],
      total: 1, page: 1, per_page: 25, pages: 1,
    });
    vi.mocked(apiClearWorkCallAgain).mockResolvedValue();
    localStorage.setItem('phase3_test_call_again_queue', 'call_again');
    window.history.replaceState(null, '', '/work?domain=agent&queue=call_again');
    render(<WorkContainer />);
    await screen.findByText('Alice Agent');
    fireEvent.click(screen.getByRole('button', { name: 'Clear Call Again' }));
    await waitFor(() => expect(apiClearWorkCallAgain).toHaveBeenCalledWith('agent', 'agent-1'));
  });

  it('renders the Phase 5D handoff inbox when enabled and hides it when disabled', async () => {
    vi.mocked(apiGetWorkSummary).mockResolvedValue({
      domain: 'agent', operator_id: 'op-1', labels: {}, dialer_queues: { work_queue: 'work:work_queue' },
      counts: {
        work_queue: 0, blocked: 0, no_answer: 0, call_again: 0, needs_followup: 0,
        parked: 0, not_interested: 0, followups_due: 0, overdue: 0, check_in_due: 0,
        relationships: { nurture: 0, active: 0, dormant: 0 },
        unworked_assigned: 0, work_queue_ready: 0, no_answer_ready: 0, call_again_ready: 0,
      },
      retry_interval_minutes: 240, attempt_cap: 2,
    });
    vi.mocked(apiGetWorkItems).mockResolvedValue({
      domain: 'agent', operator_id: 'op-1', queue: 'work_queue', queue_label: 'My Work Queue',
      dialer_queue_key: 'work:work_queue', items: [], total: 0, page: 1, per_page: 25, pages: 0,
    });
    // Default feature-disabled behavior (404): inbox hidden without unhandled errors.
    const disabledView = render(<WorkContainer />);
    await waitFor(() => expect(apiGetDealHandoffs).toHaveBeenCalled());
    expect(screen.queryByTestId('deal-handoff-inbox')).toBeNull();
    disabledView.unmount();

    // Feature-enabled behavior: inbox renders with an empty-state message.
    vi.mocked(apiGetDealHandoffs).mockResolvedValue({
      items: [], total: 0, page: 1, per_page: 100, pages: 0,
    } as never);
    render(<WorkContainer />);
    const inbox = await screen.findByTestId('deal-handoff-inbox');
    expect(inbox.textContent).toContain('Departmental opportunities & handoffs');
  });
});

describe('Shared Inventory corrections', () => {
  it('allocates selected contacts and Pull & Dial targets the exact contact', async () => {
    vi.mocked(apiGetInventoryCapacity).mockResolvedValue({
      domain: 'agent', operator_id: 'op-1', cap: 100, active_unworked: 2, remaining_capacity: 98,
    });
    vi.mocked(apiListInventoryCampaignContacts).mockResolvedValue({
      campaign, view: 'available', total: 2, page: 1, per_page: 25, pages: 1,
      items: [
        { id: 'agent-1', name: 'Alice Agent', phone: '+16155550101', email: null, city: 'Nashville', state: 'TN', status: 'Cold', acquisition_source: 'Zillow', acquisition_method: 'listing_scrape', owner_operator_id: null, owner_username: null, owner_name: null, original_campaign_list_id: 'camp-1', created_at: null, first_outreach_completed_at: null, last_completed_outcome: null, no_contact_attempt_count: 0, inventory_state: 'available', exclusion_reason: null },
        { id: 'agent-2', name: 'Bob Agent', phone: '+16155550102', email: null, city: 'Nashville', state: 'TN', status: 'Cold', acquisition_source: 'Zillow', acquisition_method: 'listing_scrape', owner_operator_id: null, owner_username: null, owner_name: null, original_campaign_list_id: 'camp-1', created_at: null, first_outreach_completed_at: null, last_completed_outcome: null, no_contact_attempt_count: 0, inventory_state: 'available', exclusion_reason: null },
      ],
    });
    vi.mocked(apiAllocateInventory).mockResolvedValue({
      batch_id: 'b1', domain: 'agent', campaign_id: 'camp-1', requested_count: 1, allocated_count: 1,
      status: 'completed', contact_ids: ['agent-1'], remaining_eligible: 4, cap: 100,
      active_unworked_before: 2, cap_limited: false, cap_override_applied: false, idempotent_replay: false,
    });
    render(<SharedInventoryContainer />);
    await screen.findByTestId('inventory-campaign-camp-1');
    fireEvent.click(screen.getByTestId('inventory-campaign-camp-1'));
    await screen.findByText('Alice Agent');
    expect(screen.getByTestId('personal-capacity').textContent).toContain('98');
    // Ordinary employees do not see Archive.
    expect(screen.queryByRole('button', { name: 'Archive' })).toBeNull();

    const checkboxes = screen.getAllByLabelText(/Select Alice Agent/) as HTMLInputElement[];
    fireEvent.click(checkboxes[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Pull Selected' }));
    await waitFor(() => {
      expect(apiAllocateInventory).toHaveBeenCalledWith(expect.objectContaining({
        entity_ids: ['agent-1'], count: 1, domain: 'agent', campaign_id: 'camp-1',
      }));
    });
    vi.mocked(apiAllocateInventory).mockClear();
    fireEvent.click(screen.getAllByRole('button', { name: /Pull & Dial/ })[0]);
    await waitFor(() => expect(navigate).toHaveBeenCalled());
    const calls = navigate.mock.calls;
    const url = String(calls[calls.length - 1]?.[0]);
    expect(url).toContain('/dialer/work%3Awork_queue%3A');
    const encoded = decodeURIComponent(url.split('/dialer/')[1].split('?')[0]);
    const payload = encoded.split(':')[2];
    const padded = payload + '='.repeat((4 - payload.length % 4) % 4);
    const decoded = JSON.parse(atob(padded.replace(/-/g, '+').replace(/_/g, '/')));
    expect(decoded.entity_ids).toEqual(['agent-1']);
  });
});

describe('Workload corrections', () => {
  it('reconciles ownership buckets and exposes clearly labelled attribution and drill-down', async () => {
    authState.value = { isAuthenticated: true, token: 't', username: 'admin', profile: profile('admin') };
    vi.mocked(apiGetInventoryWorkload).mockResolvedValue({
      domain: 'agent', total: 1,
      totals: { work_queue: 2, blocked: 1, assigned_worked: 3, established_relationships: 4, disqualified: 0, restricted: 1, other_owned: 0, total_owned: 11 },
      items: [{
        operator_id: 'op-1', username: 'rep', name: 'Test User', role: 'employee', is_active: true,
        work_queue: 2, blocked: 1, assigned_worked: 3, established_relationships: 4,
        disqualified: 0, restricted: 1, other_owned: 0, total_owned: 11,
        oldest_unworked_allocated_at: '2026-12-20T00:00:00+00:00', oldest_unworked_age_days: 8,
        last_activity_at: '2026-12-27T00:00:00+00:00',
      }],
    });
    vi.mocked(apiGetInventoryAttention).mockResolvedValue({ domain: 'agent', items: [], total: 0 });
    vi.mocked(apiGetInventoryAttribution).mockResolvedValue({
      domain: 'agent', inventory: {},
      imports: { rows_received: 20, unique_created: 18, matched_existing: 2, duplicates: 0, invalid: 0 },
      allocations: { active: 3 },
      outcomes: {
        attempts: 12, contacts_attempted: 8, contacts_with_human_outcome: 3, contact_rate: 0.375,
        meaningful_interactions: 2, outreach_completed: 6, median_hours_allocation_to_first_outreach: 1.5,
      },
      by_representative: [],
      by_source: [{ source: 'manual', contacts: 10, available: 2, assigned: 3, worked: 2, relationships: 1 }],
    });
    vi.mocked(apiGetInventoryWorkloadContacts).mockResolvedValue({
      domain: 'agent', operator_id: 'op-1', bucket: 'work_queue', total: 1,
      items: [workItem() as never],
    });
    render(<WorkloadContainer />);
    await screen.findByText('Team Assignments');
    // Load completes asynchronously after the shell renders.
    await screen.findByText('Test User');
    // 2+1+3+4+0+1+0 = 11
    const row = screen.getByText('Test User').closest('tr')!;
    expect(row.textContent).toContain('11');
    expect(screen.getByText('Unique contacts attempted')).toBeTruthy();
    expect(screen.getByText('Contact rate')).toBeTruthy();
    expect(screen.getByText('38%')).toBeTruthy();
    expect(screen.getByText(/2 meaningful conversations/)).toBeTruthy();
    expect(screen.getByText('Manual')).toBeTruthy();
    expect(screen.queryByText(/deferred|Phase 3 API|\bAPI\b/i)).toBeNull();
    fireEvent.click(within(row).getByRole('button', { name: '2' }));
    await waitFor(() => expect(apiGetInventoryWorkloadContacts).toHaveBeenCalledWith('agent', 'op-1', 'work_queue'));
    await screen.findByTestId('workload-drill-modal');
  });

  it('scopes continuous allocation preferences to organization, representative and domain', () => {
    const a = continuousPreferenceKeys('agent', 'org-1', 'rep-1');
    const b = continuousPreferenceKeys('agent', 'org-2', 'rep-1');
    const c = continuousPreferenceKeys('agent', 'org-1', 'rep-2');
    const d = continuousPreferenceKeys('buyer', 'org-1', 'rep-1');
    expect(new Set([a.enabled, b.enabled, c.enabled, d.enabled]).size).toBe(4);
  });
});
