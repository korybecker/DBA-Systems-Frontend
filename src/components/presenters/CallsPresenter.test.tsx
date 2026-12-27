/**
 * frontend/src/components/presenters/CallsPresenter.test.tsx
 *
 * Presenter-level tests for the Phase 2B Calls workspace:
 * - Dense historical call rows (contact, type, direction, result, employee,
 *   time, duration) and row selection.
 * - Grouped Needs Callback rows with count/responsibility/status and no
 *   nonfunctional resolution controls.
 * - Secondary filters are collapsed behind More filters.
 * - Restricted state is explicit and hides the table.
 */

import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/preact';

import { CallsPresenter } from './CallsPresenter';
import type { UseCallsResult } from '../../hooks/useCalls';
import { authState, type OperatorProfile } from '../../lib/auth';
import type { CallItem, NeedsCallbackItem } from '../../lib/calls';

function setProfile() {
  const profile: OperatorProfile = {
    username: 'rep',
    id: 'op-1',
    email: null,
    first_name: 'Rita',
    last_name: 'Rep',
    role: 'employee',
    manager_id: null,
    manager_name: null,
    prospect_dialer_access: true,
    agent_dialer_access: true,
    buyer_dialer_access: true,
    receives_inbound_calls: true,
    organization: { id: 'org-1', name: 'Org', is_approved: true },
  };
  authState.value = {
    isAuthenticated: true,
    token: 'token',
    username: 'rep',
    profile,
  };
}

function callItem(overrides: Partial<CallItem> = {}): CallItem {
  return {
    id: 'call-1',
    direction: 'inbound',
    created_at: '2026-12-20T14:00:00+00:00',
    duration: 0,
    contact_type: 'agent',
    contact_type_label: 'Agent',
    contact_id: 'agent-1',
    contact_name: 'QA Agent Alpha',
    contact_phone: '6155559101',
    contact_phone_key: '6155559101',
    is_unknown: false,
    relationship_status: 'Active',
    relationship_owner_id: 'op-1',
    relationship_owner_name: 'Rita Rep',
    employee_id: null,
    employee_name: null,
    initiated_by_operator_id: null,
    answered_by_operator_id: null,
    business_outcome: null,
    business_outcome_label: null,
    result_code: 'missed',
    result_label: 'Missed',
    legacy_disposition: 'missed',
    provider_status: 'missed',
    meaningful_interaction: false,
    recording_available: false,
    recording_authorized: false,
    recording_sid: null,
    contact_context_restricted: false,
    open_obligation_id: 'ob-1',
    open_obligation_state: 'needs_callback',
    is_missed: true,
    ...overrides,
  };
}

function callbackItem(overrides: Partial<NeedsCallbackItem> = {}): NeedsCallbackItem {
  return {
    id: 'ob-1',
    state: 'needs_callback',
    origin: 'missed_inbound_call',
    phone_key: '6155559101',
    contact_phone: '6155559101',
    contact_type: 'agent',
    contact_type_label: 'Agent',
    contact_id: 'agent-1',
    contact_name: 'QA Agent Alpha',
    context_key: 'agent:agent-1',
    source_count: 3,
    first_missed_at: '2026-11-10T12:00:00+00:00',
    last_missed_at: '2026-12-26T18:00:00+00:00',
    first_required_attention_at: '2026-11-10T12:00:00+00:00',
    last_activity_at: '2026-12-26T18:00:00+00:00',
    attempt_count: 1,
    last_attempt_at: '2026-12-27T10:00:00+00:00',
    assigned_operator_id: 'op-1',
    assigned_operator_name: 'Rita Rep',
    assignment_source: 'relationship_owner',
    relationship_owner_id: 'op-1',
    relationship_owner_name: 'Rita Rep',
    relationship_status: 'Active',
    scheduled_event_id: null,
    scheduled_for: null,
    is_overdue: false,
    legacy_source_list_id: null,
    ...overrides,
  };
}

function makeCalls(overrides: Partial<UseCallsResult> = {}): UseCallsResult {
  const setView = vi.fn();
  const setResponsibility = vi.fn();
  return {
    view: 'all',
    setView,
    isCallbackView: false,
    responsibility: 'all',
    setResponsibility,
    specificOperatorId: '',
    setSpecificOperatorId: vi.fn(),
    searchInput: '',
    setSearchInput: vi.fn(),
    dateFrom: '2026-11-27',
    dateTo: '2026-12-27',
    setDateFrom: vi.fn(),
    setDateTo: vi.fn(),
    dateFilterDirty: false,
    direction: '',
    setDirection: vi.fn(),
    contactType: '',
    setContactType: vi.fn(),
    outcome: '',
    setOutcome: vi.fn(),
    resolutionStatus: '',
    setResolutionStatus: vi.fn(),
    campaign: '',
    setCampaign: vi.fn(),
    market: '',
    setMarket: vi.fn(),
    relationshipStatus: '',
    setRelationshipStatus: vi.fn(),
    showMore: false,
    setShowMore: vi.fn(),
    activeSecondaryFilterCount: 0,
    clearFilters: vi.fn(),
    filterOptions: {
      operators: [{ id: 'op-1', name: 'Rita Rep', role: 'employee' }],
      campaigns: [{ id: 'camp-1', name: 'Campaign 1' }],
      markets: ['Nashville, TN'],
      contact_types: [{ value: 'agent', label: 'Agent' }],
      outcomes: [{ value: 'productive_conversation', label: 'Productive Conversation' }],
      resolution_statuses: ['needs_callback', 'resolved', 'none'],
      relationship_statuses: ['Active', 'Nurture'],
      directions: ['inbound', 'outbound'],
    },
    filterOptionsError: null,
    page: 1,
    setPage: vi.fn(),
    perPage: 25,
    data: { items: [], total: 0, page: 1, per_page: 25, pages: 0 },
    isLoading: false,
    error: null,
    errorStatus: null,
    isRestricted: false,
    refetch: vi.fn(),
    selectedCallId: null,
    selectedObligationId: null,
    selectCall: vi.fn(),
    selectObligation: vi.fn(),
    clearSelection: vi.fn(),
    callDetail: null,
    obligationDetail: null,
    detailLoading: false,
    detailError: null,
    detailErrorStatus: null,
    detailRestricted: false,
    createRecordingAudioUrl: vi.fn(),
    ...overrides,
  };
}

describe('CallsPresenter', () => {
  it('renders dense historical call rows and selects a call on click', () => {
    setProfile();
    const calls = makeCalls({
      data: {
        items: [
          callItem(),
          callItem({
            id: 'call-2',
            direction: 'outbound',
            contact_type: 'buyer',
            contact_type_label: 'Buyer',
            contact_name: 'QA Buyer Alpha',
            contact_phone: '6155559201',
            result_code: 'productive_conversation',
            result_label: 'Productive Conversation',
            open_obligation_id: null,
            open_obligation_state: null,
            is_missed: false,
          }),
        ],
        total: 2,
        page: 1,
        per_page: 25,
        pages: 1,
      },
    });
    render(<CallsPresenter calls={calls} />);

    expect(screen.getByRole('heading', { name: 'Calls' })).toBeInTheDocument();
    expect(screen.getByText('QA Agent Alpha')).toBeInTheDocument();
    expect(screen.getByText('QA Buyer Alpha')).toBeInTheDocument();
    const table = within(screen.getByTestId('calls-table'));
    expect(table.getByText('Missed')).toBeInTheDocument();
    expect(table.getByText('Productive Conversation')).toBeInTheDocument();
    expect(table.getByText('Callback')).toBeInTheDocument();
    expect(screen.getByText('Showing 2 of 2 calls')).toBeInTheDocument();
    expect(screen.queryByText('Select a call or callback group to see details.')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('call-row-call-1'));
    expect(calls.selectCall).toHaveBeenCalledWith('call-1');
  });

  it('renders grouped outstanding callbacks with counts and no resolution controls', () => {
    setProfile();
    const calls = makeCalls({
      view: 'needs_callback',
      isCallbackView: true,
      data: {
        items: [callbackItem()],
        total: 1,
        page: 1,
        per_page: 25,
        pages: 1,
      },
    });
    render(<CallsPresenter calls={calls} />);

    expect(screen.getByTestId('needs-callback-table')).toBeInTheDocument();
    expect(screen.getByText('QA Agent Alpha')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getByText('Rita Rep')).toBeInTheDocument();
    expect(screen.getByText(/Outstanding callbacks are shown regardless of age/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /resolve/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /assign/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('callback-row-ob-1'));
    expect(calls.selectObligation).toHaveBeenCalledWith('ob-1');
  });

  it('collapses secondary filters behind More filters', () => {
    setProfile();
    const calls = makeCalls();
    const { rerender } = render(<CallsPresenter calls={calls} />);
    expect(screen.queryByTestId('calls-filter-outcome')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('calls-more-filters'));
    expect(calls.setShowMore).toHaveBeenCalledWith(true);

    rerender(<CallsPresenter calls={{ ...calls, showMore: true }} />);
    expect(screen.getByTestId('calls-filter-outcome')).toBeInTheDocument();
    expect(screen.getByTestId('calls-filter-campaign')).toBeInTheDocument();
    expect(screen.getByTestId('calls-filter-market')).toBeInTheDocument();
    expect(screen.getByTestId('calls-filter-relationship')).toBeInTheDocument();
  });

  it('shows an explicit restricted state instead of the table', () => {
    setProfile();
    const calls = makeCalls({
      isRestricted: true,
      errorStatus: 403,
      error: 'You do not have access to the Calls workspace.',
    });
    render(<CallsPresenter calls={calls} />);
    expect(screen.getByTestId('calls-restricted')).toHaveTextContent(
      'You do not have access to the Calls workspace.',
    );
    expect(screen.queryByTestId('calls-table')).not.toBeInTheDocument();
  });
});
