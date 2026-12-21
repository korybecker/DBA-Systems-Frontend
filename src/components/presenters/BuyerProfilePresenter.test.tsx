/**
 * frontend/src/components/presenters/BuyerProfilePresenter.test.tsx
 *
 * Task 1.1 buyer profile page: eight organized sections, independent
 * qualification/availability, auditable timeline entries, explicit
 * verification modal, edit profile payloads, vendor intelligence separation,
 * and unknown-vs-confirmed display defaults.
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { BuyerProfilePresenter } from './BuyerProfilePresenter';
import type { UseBuyerProfileResult } from '../../hooks/useBuyerProfile';
import type { Buyer, BuyerBuyBox, BuyerQualificationHistoryEntry } from '../../lib/types';
import type { CallLog, EventRecord } from '../../api/client';

function makeBuyer(overrides: Partial<Buyer> = {}): Buyer {
  return {
    id: 'b-1',
    organization_id: 'org-1',
    full_name: 'Jane Investor',
    phone: '555-0100',
    email: 'jane@example.com',
    source: 'manual',
    buyer_type: 'buyer',
    is_nationwide: false,
    facebook_url: null,
    list_id: 'buyer-active-deals-list',
    no_answer_count: 0,
    last_contacted_at: null,
    last_inbound_call_at: null,
    call_count: 2,
    answered_count: 1,
    markets: [{ id: 'm-1', city: 'Nashville', state: 'TN', provenance: 'manual_confirmation' }],
    created_at: '2026-01-01T00:00:00+00:00',
    updated_at: '2026-01-02T00:00:00+00:00',
    ...overrides,
  };
}

function makeHistory(
  overrides: Partial<BuyerQualificationHistoryEntry> = {},
): BuyerQualificationHistoryEntry {
  return {
    id: 'h-1',
    buyer_id: 'b-1',
    actor_operator_id: 'op-1',
    actor_username: 'rep@example.com',
    actor_display_name: 'Rel Rep',
    action: 'qualification_updated',
    changes: {
      qualification_status: { from: 'contacted', to: 'qualified' },
      purchasing_availability: { from: 'unknown', to: 'temporarily_paused' },
    },
    summary: 'Qualification status: contacted → qualified; Purchasing availability: unknown → temporarily paused',
    note: null,
    created_at: '2026-12-20T12:00:00+00:00',
    ...overrides,
  };
}

function makeEvent(overrides: Partial<EventRecord> = {}): EventRecord {
  return {
    id: 'evt-1',
    lead_id: null,
    agent_id: null,
    buyer_id: 'b-1',
    event_time: '2026-12-28T10:00:00',
    notes: 'Follow up on financing',
    status: 'Pending',
    ...overrides,
  };
}

function makeCallLog(overrides: Partial<CallLog> = {}): CallLog {
  return {
    id: 'call-1',
    recording_sid: null,
    direction: 'outbound',
    duration: 95,
    recording_url: null,
    disposition: 'Connected - Interested',
    created_at: '2026-12-19T15:00:00+00:00',
    ...overrides,
  };
}

function makeBuyBox(overrides: Partial<BuyerBuyBox> = {}): BuyerBuyBox {
  return {
    id: 'bb-1',
    organization_id: 'org-1',
    buyer_id: 'b-1',
    name: 'Nashville Fix & Flip',
    is_active: true,
    is_archived: false,
    archived_at: null,
    investment_strategy: 'fix_and_flip',
    coverage_scope: 'local',
    preferred_markets: [{ id: 'bbm-1', city: 'Nashville', state: 'TN' }],
    preferred_zip_codes: [],
    excluded_zip_codes: [],
    counties: [],
    min_acquisition_price: 150000,
    max_acquisition_price: 300000,
    min_arv: null,
    max_arv: null,
    max_renovation_budget: null,
    max_percent_of_arv: null,
    min_projected_profit: null,
    min_bedrooms: null,
    max_bedrooms: null,
    min_bathrooms: null,
    max_bathrooms: null,
    min_square_feet: null,
    max_square_feet: null,
    min_year_built: null,
    max_year_built: null,
    min_lot_size_sqft: null,
    max_lot_size_sqft: null,
    property_types: ['single_family'],
    renovation_severities: ['moderate', 'heavy'],
    occupancy_preferences: [],
    funding_preferences: [],
    additional_notes: null,
    last_confirmed_date: null,
    hard_requirements: ['geography', 'investment_strategy', 'acquisition_price', 'property_types'],
    preference_criteria: ['renovation_severity'],
    specified_criteria: [
      'geography', 'investment_strategy', 'acquisition_price',
      'property_types', 'renovation_severity',
    ],
    created_at: '2026-12-20T12:00:00+00:00',
    updated_at: '2026-12-20T12:00:00+00:00',
    created_by_operator_id: 'op-1',
    created_by_username: 'rep@example.com',
    updated_by_operator_id: 'op-1',
    updated_by_username: 'rep@example.com',
    ...overrides,
  };
}

function makeProps(overrides: Partial<UseBuyerProfileResult> = {}): UseBuyerProfileResult {
  return {
    buyerId: 'b-1',
    buyer: makeBuyer({
      qualification_status: 'qualified',
      purchasing_availability: 'temporarily_paused',
      investment_strategies: ['fix_and_flip', 'buy_and_hold'],
      funding_methods: ['cash', 'private_money'],
      company_name: 'Acme Holdings LLC',
      primary_decision_maker: 'Jane Doe',
      preferred_communication_method: 'sms',
      assigned_representative_id: 'op-1',
      assigned_representative_name: 'Rel Rep',
      typical_closing_timeframe: 'within_14_days',
      purchase_frequency: 'three_to_five_per_year',
      last_confirmed_acquisition_date: '2026-10-01',
      last_qualification_date: '2026-12-20',
      expected_capital_availability_date: '2027-01-15',
      proof_of_funds_status: 'pending',
      qualification_notes: 'Prefers off-market deals.',
      status_reason: 'Traveling until January.',
    }),
    buyerLoading: false,
    buyerError: null,
    refetchBuyer: vi.fn(async () => null),
    history: [makeHistory()],
    historyLoading: false,
    events: [makeEvent()],
    eventsLoading: false,
    eventsError: null,
    callLogs: [makeCallLog()],
    callLogsLoading: false,
    representatives: [
      { id: 'op-1', display_name: 'Rel Rep', username: 'rep@example.com', role: 'employee' },
    ],
    buyBoxes: [],
    buyBoxesLoading: false,
    buyBoxesError: null,
    buyBoxHistory: [],
    buyBoxHistoryLoading: false,
    marketAttribution: null,
    marketAttributionLoading: false,
    isSavingBuyBox: false,
    buyBoxActionError: null,
    clearBuyBoxActionError: vi.fn(),
    createBuyBox: vi.fn(async () => makeBuyBox()),
    updateBuyBox: vi.fn(async () => makeBuyBox()),
    duplicateBuyBox: vi.fn(async () => makeBuyBox({ id: 'bb-2', name: 'Copy' })),
    deactivateBuyBox: vi.fn(async () => makeBuyBox({ is_active: false })),
    reactivateBuyBox: vi.fn(async () => makeBuyBox({ is_active: true })),
    archiveBuyBox: vi.fn(async () => makeBuyBox({ is_archived: true, is_active: false })),
    isSavingProfile: false,
    profileError: null,
    clearProfileError: vi.fn(),
    saveProfile: vi.fn(async () => makeBuyer()),
    isVerifying: false,
    verifyError: null,
    clearVerifyError: vi.fn(),
    verifyBuyer: vi.fn(async () => {}),
    actionNotice: null,
    clearActionNotice: vi.fn(),
    isFollowUpModalOpen: false,
    followUpTargetId: null,
    followUpEditingEvent: null,
    followUpInitialDate: '',
    followUpInitialTime: '',
    followUpInitialNotes: '',
    followUpError: null,
    openScheduleFollowUp: vi.fn(),
    openRescheduleFollowUp: vi.fn(),
    closeFollowUpModal: vi.fn(),
    scheduleFollowUp: vi.fn(async () => {}),
    setFollowUpStatus: vi.fn(async () => {}),
    deleteFollowUp: vi.fn(async () => {}),
    stopRecurringFollowUp: vi.fn(async () => {}),
    ...overrides,
  };
}

describe('BuyerProfilePresenter', () => {
  it('renders all eight profile sections as tabs', () => {
    render(<BuyerProfilePresenter {...makeProps()} />);
    expect(screen.getByTestId('buyer-profile-page')).toBeInTheDocument();
    for (const tab of [
      'overview', 'criteria', 'buyboxes', 'contact', 'timeline', 'followups',
      'intelligence', 'notes',
    ]) {
      expect(screen.getByTestId(`buyer-profile-tab-${tab}`)).toBeInTheDocument();
    }
    expect(screen.getByTestId('buyer-profile-section-overview')).toBeInTheDocument();
    expect(screen.getByTestId('buyer-profile-qualification-badge')).toHaveTextContent('Qualified');
    expect(screen.getByTestId('buyer-profile-availability-badge')).toHaveTextContent(
      'Temporarily paused',
    );
    expect(screen.getByTestId('buyer-overview-company')).toHaveTextContent('Acme Holdings LLC');
    expect(screen.getByTestId('buyer-overview-representative')).toHaveTextContent('Rel Rep');
  });

  it('shows a multi-strategy investor in investment criteria', () => {
    render(<BuyerProfilePresenter {...makeProps()} />);
    fireEvent.click(screen.getByTestId('buyer-profile-tab-criteria'));
    const section = screen.getByTestId('buyer-profile-section-criteria');
    expect(section).toHaveTextContent('Investment criteria');
    expect(screen.getByTestId('buyer-criteria-strategies')).toHaveTextContent('Fix and flip');
    expect(screen.getByTestId('buyer-criteria-strategies')).toHaveTextContent('Buy and hold');
    expect(screen.getByTestId('buyer-criteria-funding')).toHaveTextContent('Cash');
    expect(screen.getByTestId('buyer-profile-availability-badge')).toHaveTextContent(
      'Temporarily paused',
    );
  });

  it('shows contact information in its own section', () => {
    render(<BuyerProfilePresenter {...makeProps()} />);
    fireEvent.click(screen.getByTestId('buyer-profile-tab-contact'));
    const section = screen.getByTestId('buyer-profile-section-contact');
    expect(section).toHaveTextContent('555-0100');
    expect(section).toHaveTextContent('jane@example.com');
    expect(section).toHaveTextContent('SMS / text');
    expect(section).toHaveTextContent('Rel Rep');
  });

  it('shows qualification changes, calls and follow-ups in the activity timeline', () => {
    render(<BuyerProfilePresenter {...makeProps()} />);
    fireEvent.click(screen.getByTestId('buyer-profile-tab-timeline'));
    expect(screen.getByTestId('buyer-profile-section-timeline')).toBeInTheDocument();
    expect(screen.getByText('Qualification updated')).toBeInTheDocument();
    expect(
      screen.getByText(/Qualification status: contacted → qualified/),
    ).toBeInTheDocument();
    expect(screen.getByText('By Rel Rep')).toBeInTheDocument();
    expect(screen.getByText(/Outbound call/)).toBeInTheDocument();
    expect(screen.getByText(/Follow-up pending/)).toBeInTheDocument();
    const items = screen.getAllByTestId('buyer-timeline-item');
    expect(items.some((item) => item.getAttribute('data-timeline-kind') === 'qualification')).toBe(true);
  });

  it('renders follow-ups with schedule and lifecycle actions', () => {
    const props = makeProps();
    render(<BuyerProfilePresenter {...props} />);
    fireEvent.click(screen.getByTestId('buyer-profile-tab-followups'));
    expect(screen.getByTestId('buyer-profile-section-followups')).toBeInTheDocument();
    expect(screen.getByText('Follow up on financing')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('buyer-profile-schedule-followup'));
    expect(props.openScheduleFollowUp).toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('buyer-profile-followup-complete-evt-1'));
    expect(props.setFollowUpStatus).toHaveBeenCalledWith('evt-1', 'Completed');

    fireEvent.click(screen.getByTestId('buyer-profile-followup-reschedule-evt-1'));
    expect(props.openRescheduleFollowUp).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'evt-1' }),
    );
  });

  it('separates vendor source intelligence from confirmed profile data', () => {
    const props = makeProps({
      buyer: makeBuyer({
        qualification_status: 'unqualified',
        purchasing_availability: 'unknown',
        proof_of_funds_status: 'unknown',
        investment_strategies: [],
        intelligence: [
          {
            id: 'intel-1',
            provider: 'propwire',
            source_buyer_type: 'Flipper',
            total_transactions: 42,
            properties_owned: 7,
            avg_sale_price: 250000,
            county: 'Davidson',
            source_profile_url: 'https://propwire.com/profile/1',
            last_transaction_date: null,
            contact_name: null,
            source_metadata: null,
            first_imported_at: '2026-01-01T00:00:00+00:00',
            last_imported_at: '2026-01-01T00:00:00+00:00',
            import_count: 1,
          },
        ],
      }),
    });
    render(<BuyerProfilePresenter {...props} />);
    fireEvent.click(screen.getByTestId('buyer-profile-tab-intelligence'));
    const section = screen.getByTestId('buyer-profile-section-intelligence');
    expect(section).toHaveTextContent('Vendor data (unverified)');
    expect(section).toHaveTextContent(/never establishes qualification or verification/);
    expect(section).toHaveTextContent('Flipper');
    expect(screen.getByTestId('buyer-profile-intelligence-propwire')).toBeInTheDocument();
    // Vendor data never appears in confirmed strategies/verification badges.
    expect(screen.getByTestId('buyer-profile-qualification-badge')).toHaveTextContent(
      'Unqualified',
    );
  });

  it('shows notes and qualification notes', () => {
    render(
      <BuyerProfilePresenter
        {...makeProps({
          buyer: makeBuyer({
            notes: 'General relationship note',
            qualification_notes: 'Qualification note text',
            status_reason: 'Traveling until January.',
          }),
        })}
      />,
    );
    fireEvent.click(screen.getByTestId('buyer-profile-tab-notes'));
    const section = screen.getByTestId('buyer-profile-section-notes');
    expect(section).toHaveTextContent('General relationship note');
    expect(section).toHaveTextContent('Qualification note text');
    expect(section).toHaveTextContent('Traveling until January.');
  });

  it('requires explicit confirmation in the verify modal before verifying', async () => {
    const props = makeProps();
    render(<BuyerProfilePresenter {...props} />);

    fireEvent.click(screen.getByTestId('buyer-profile-verify-button'));
    expect(screen.getByTestId('buyer-verify-modal')).toBeInTheDocument();
    expect(props.verifyBuyer).not.toHaveBeenCalled();

    fireEvent.input(screen.getByTestId('buyer-verify-note'), {
      target: { value: 'POF letter received' },
    });
    fireEvent.click(screen.getByTestId('buyer-verify-confirm'));
    await waitFor(() => {
      expect(props.verifyBuyer).toHaveBeenCalledWith('POF letter received');
    });
    await waitFor(() => {
      expect(screen.queryByTestId('buyer-verify-modal')).not.toBeInTheDocument();
    });
  });

  it('saves edited relationship and qualification fields without sending verified', async () => {
    const props = makeProps({
      buyer: makeBuyer({
        qualification_status: 'verified',
        proof_of_funds_status: 'verified',
        funding_methods: ['cash'],
      }),
    });
    render(<BuyerProfilePresenter {...props} />);
    fireEvent.click(screen.getByTestId('buyer-profile-edit-button'));
    expect(screen.getByTestId('buyer-profile-edit-modal')).toBeInTheDocument();

    fireEvent.input(screen.getByTestId('buyer-profile-edit-company'), {
      target: { value: 'New Holdings LLC' },
    });
    fireEvent.click(screen.getByTestId('buyer-profile-edit-qualification-strategy-brrrr'));
    fireEvent.input(screen.getByTestId('buyer-profile-edit-qualification-status-reason'), {
      target: { value: 'Paused for capital raise' },
    });
    fireEvent.click(screen.getByTestId('buyer-profile-edit-save'));

    await waitFor(() => expect(props.saveProfile).toHaveBeenCalledTimes(1));
    const payload = (props.saveProfile as any).mock.calls[0][0];
    expect(payload.company_name).toBe('New Holdings LLC');
    expect(payload.status_reason).toBe('Paused for capital raise');
    expect(payload.investment_strategies).toContain('brrrr');
    // Explicit verification is preserved and never re-submitted via PATCH.
    expect(payload.qualification_status).toBeUndefined();
    expect(payload.proof_of_funds_status).toBeUndefined();
  });

  it('keeps missing legacy values explicitly unknown without blocking access', () => {
    render(
      <BuyerProfilePresenter
        {...makeProps({
          buyer: makeBuyer({ id: 'legacy-1' }),
          history: [],
          callLogs: [],
          events: [],
        })}
      />,
    );
    expect(screen.getByTestId('buyer-profile-qualification-badge')).toHaveTextContent(
      'Unqualified',
    );
    expect(screen.getByTestId('buyer-profile-availability-badge')).toHaveTextContent('Unknown');
    expect(screen.getByTestId('buyer-profile-pof-badge')).toHaveTextContent(
      'Proof of funds: Unknown',
    );
    fireEvent.click(screen.getByTestId('buyer-profile-tab-criteria'));
    expect(screen.getByTestId('buyer-criteria-strategies-unknown')).toHaveTextContent(
      'Unknown',
    );
    expect(screen.getByTestId('buyer-criteria-funding-unknown')).toHaveTextContent('Unknown');
  });

  it('renders loading and error states', () => {
    const { rerender } = render(
      <BuyerProfilePresenter
        {...makeProps({ buyerLoading: true, buyer: null })}
      />,
    );
    expect(screen.getByTestId('buyer-profile-loading')).toBeInTheDocument();

    rerender(
      <BuyerProfilePresenter
        {...makeProps({ buyerLoading: false, buyer: null, buyerError: 'Buyer not found' })}
      />,
    );
    expect(screen.getByTestId('buyer-profile-error')).toHaveTextContent('Buyer not found');
  });
});
