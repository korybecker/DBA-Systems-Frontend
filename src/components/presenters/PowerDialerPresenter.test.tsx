/**
 * frontend/src/components/presenters/PowerDialerPresenter.test.tsx
 *
 * Presenter contracts for the Agent No-Answer cleanup plan:
 *   1. showOfferTools=false (the employee scope) hides the seller offer actions
 *      and Qualify to Lead, but Qualify to Buyer remains available on buyer
 *      leads (buyer sourcing is an employee task).
 *   2. The No Answer action is hidden once an agent reaches the monotonic
 *      attempt cap (no_answer_count >= AGENT_NO_ANSWER_COUNT_CAP); it stays
 *      visible below the cap and for prospect lists (no count).
 */
import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/preact';

import { PowerDialerPresenter } from './PowerDialerPresenter';
import type { Lead } from '../../lib/types';

function makeLead(overrides: Partial<Lead> = {}): Lead {
  return {
    id: 'lead-1',
    call_count: 0,
    answered_count: 0,
    no_answer_count: 0,
    source_url: null,
    address: '123 Main St',
    listed_price: 250000,
    arv_override: null,
    owner_name: 'John Smith',
    owner_phone: '+13145550111',
    owner_email: null,
    lead_source: 'Zillow',
    agent_id: null,
    list_id: 'prospect-callbacks-list',
    facebook_ad_id: null,
    facebook_adset_id: null,
    facebook_adset_name: null,
    facebook_ad_name: null,
    ad_creative_media_type: null,
    ad_creative_label: null,
    beds: 3,
    baths: 2,
    sqft: 1500,
    year_built: 1990,
    dom: 5,
    price_cuts: null,
    raw_description: null,
    notes: null,
    kanban_stage: 'Prospect',
    estimated_repairs: null,
    hvac_condition: null,
    roof_condition: null,
    motivation_level: null,
    offer_type: null,
    loi_pdf_path: null,
    offer_submitted_at: null,
    contract_signed_at: null,
    verbal_offer_given_at: null,
    verbal_offer_given_by: null,
    next_follow_up_at: null,
    potential_contacts: null,
    last_inbound_call_at: null,
    created_at: '2026-09-15T00:00:00.000Z',
    updated_at: '2026-09-15T00:00:00.000Z',
    ...overrides,
  };
}

function baseProps(overrides: Record<string, unknown> = {}) {
  return {
    currentLead: makeLead(),
    queueLength: 1,
    currentIndex: 0,
    progressPercent: 100,
    loading: false,
    notesDraft: '',
    autoDialEnabled: false,
    onToggleAutoDial: vi.fn(),
    countdown: null,
    onPauseCountdown: vi.fn(),
    onNotesChange: vi.fn(),
    onDisposition: vi.fn(),
    onBack: vi.fn(),
    onOpenFollowUpModal: vi.fn(),
    onCallAgain: vi.fn(),
    onNoAnswer: vi.fn(),
    onDead: vi.fn(),
    onOpenOfferModal: vi.fn(),
    onRecordVerbalOffer: vi.fn(),
    canGoBack: false,
    onGoBack: vi.fn(),
    canGoForward: true,
    onGoForward: vi.fn(),
    ...overrides,
  };
}

describe('PowerDialerPresenter offer-tool scoping', () => {
  it('hides every offer/qualify action when showOfferTools is false', () => {
    render(<PowerDialerPresenter {...(baseProps({ showOfferTools: false }) as any)} />);

    expect(screen.queryByRole('button', { name: /Send Cash Offer/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Verbal Offer Given/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Qualify to Lead' })).toBeNull();
    // Legacy dispositions (No Answer/Dead/Nurture) are retired from the strip;
    // the unified post-call outcome form owns outcome capture.
    expect(screen.getByRole('button', { name: 'Follow-up' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Call Again' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Dead' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'No Answer' })).toBeNull();
  });

  it('shows the offer/qualify actions when showOfferTools is true', () => {
    render(<PowerDialerPresenter {...(baseProps({ showOfferTools: true }) as any)} />);

    expect(screen.getByRole('button', { name: /Send Cash Offer/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Verbal Offer Given/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Qualify to Lead' })).toBeInTheDocument();
  });

  it('keeps Qualify to Buyer for employees on buyer-intent leads', () => {
    render(
      <PowerDialerPresenter
        {...(baseProps({
          showOfferTools: false,
          isBuyerList: true,
          onQualifyBuyer: vi.fn(),
        }) as any)}
      />,
    );

    expect(screen.getByRole('button', { name: 'Qualify to Buyer' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Send Cash Offer/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Qualify to Lead' })).toBeNull();
  });
});

describe('PowerDialerPresenter Phase 2D unified post-call workflow', () => {
  it('renders the post-call panel instead of legacy actions while an outcome is pending', () => {
    render(
      <PowerDialerPresenter
        {...(baseProps({
          outcomePending: true,
          postCallPanel: <div data-testid="test-post-call-panel">Unified panel</div>,
        }) as any)}
      />,
    );

    expect(screen.getByTestId('test-post-call-panel')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Send Cash Offer/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Call Again' })).toBeNull();
  });

  it('renders auto-outcome notice for zero-click technical results', () => {
    render(
      <PowerDialerPresenter
        {...(baseProps({
          autoOutcomeNotice: 'Recorded automatically: No Answer — moving to next contact.',
        }) as any)}
      />,
    );

    expect(screen.getByTestId('auto-outcome-notice')).toHaveTextContent(
      'Recorded automatically: No Answer',
    );
  });

  it('shows the dev mock No Answer simulation control only in mock mode', () => {
    const onSimulateNoAnswer = vi.fn();
    const { rerender } = render(
      <PowerDialerPresenter
        {...(baseProps({
          callStatus: 'connected',
          isMock: true,
          onSimulateNoAnswer,
        }) as any)}
      />,
    );
    fireEvent.click(screen.getByTestId('mock-simulate-no-answer'));
    expect(onSimulateNoAnswer).toHaveBeenCalled();

    rerender(
      <PowerDialerPresenter
        {...(baseProps({
          callStatus: 'connected',
          isMock: false,
          onSimulateNoAnswer,
        }) as any)}
      />,
    );
    expect(screen.queryByTestId('mock-simulate-no-answer')).toBeNull();
  });
});

describe('PowerDialerPresenter in-call DTMF keypad', () => {
  it('renders a 12-key pad and sends the pressed digit', () => {
    const onSendDTMF = vi.fn();
    render(
      <PowerDialerPresenter
        {...(baseProps({
          callStatus: 'connected',
          isMuted: false,
          onToggleMute: vi.fn(),
          onHangup: vi.fn(),
          onSendDTMF,
          isKeypadOpen: true,
          onToggleKeypad: vi.fn(),
        }) as any)}
      />,
    );

    // All twelve keys, * and # included (brokerage IVRs need both).
    for (const id of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', 'star', 'hash']) {
      expect(screen.getByTestId(`dialer-keypad-${id}`)).toBeInTheDocument();
    }

    fireEvent.click(screen.getByTestId('dialer-keypad-7'));
    fireEvent.click(screen.getByTestId('dialer-keypad-star'));
    fireEvent.click(screen.getByTestId('dialer-keypad-hash'));

    expect(onSendDTMF).toHaveBeenNthCalledWith(1, '7');
    expect(onSendDTMF).toHaveBeenNthCalledWith(2, '*');
    expect(onSendDTMF).toHaveBeenNthCalledWith(3, '#');
  });

  it('echoes the sent digits and offers a Clear action', () => {
    const onClearSentDigits = vi.fn();
    render(
      <PowerDialerPresenter
        {...(baseProps({
          callStatus: 'connected',
          onSendDTMF: vi.fn(),
          isKeypadOpen: true,
          onToggleKeypad: vi.fn(),
          sentDigits: ['1', '2', '#'],
          onClearSentDigits,
        }) as any)}
      />,
    );

    expect(screen.getByTestId('dialer-keypad-echo')).toHaveTextContent('1 2 #');
    fireEvent.click(screen.getByTestId('dialer-keypad-clear'));
    expect(onClearSentDigits).toHaveBeenCalledTimes(1);
  });

  it('keeps the pad hidden until opened, and off when no call is active', () => {
    const { rerender } = render(
      <PowerDialerPresenter
        {...(baseProps({
          callStatus: 'connected',
          onSendDTMF: vi.fn(),
          isKeypadOpen: false,
          onToggleKeypad: vi.fn(),
        }) as any)}
      />,
    );
    // Toggle is present during a call; the pad itself is collapsed.
    expect(screen.getByTestId('dialer-keypad-toggle')).toBeInTheDocument();
    expect(screen.queryByTestId('dialer-keypad')).toBeNull();

    // No active call -> no toggle and no pad, even with an open flag.
    rerender(
      <PowerDialerPresenter
        {...(baseProps({ onSendDTMF: vi.fn(), isKeypadOpen: true, onToggleKeypad: vi.fn() }) as any)}
      />,
    );
    expect(screen.queryByTestId('dialer-keypad-toggle')).toBeNull();
    expect(screen.queryByTestId('dialer-keypad')).toBeNull();
  });
});

describe('PowerDialerPresenter buyer dialer notes and Active Deals', () => {
  it('renders the notes textarea and Send to Active Deals for a buyer entity', () => {
    const onSendBuyerToActiveDeals = vi.fn();
    render(
      <PowerDialerPresenter
        {...(baseProps({
          isBuyerEntity: true,
          currentLead: makeLead({
            id: 'buyer-1',
            list_id: 'buyer-nurture-list',
            notes: 'Persisted note',
          }),
          notesDraft: 'Persisted note',
          onSendBuyerToActiveDeals,
          isBuyerInActiveDeals: false,
          showFollowUp: false,
        }) as any)}
      />,
    );

    const notes = screen.getByPlaceholderText('Notes during the call…') as HTMLTextAreaElement;
    expect(notes.value).toBe('Persisted note');

    fireEvent.click(screen.getByTestId('send-to-active-deals-btn'));
    expect(onSendBuyerToActiveDeals).toHaveBeenCalledWith('buyer-1');
  });

  it('disables Send to Active Deals when the buyer is already in Active Deals', () => {
    render(
      <PowerDialerPresenter
        {...(baseProps({
          isBuyerEntity: true,
          currentLead: makeLead({
            id: 'buyer-2',
            list_id: 'buyer-active-deals-list',
          }),
          onSendBuyerToActiveDeals: vi.fn(),
          isBuyerInActiveDeals: true,
          showFollowUp: false,
        }) as any)}
      />,
    );

    const btn = screen.getByTestId('send-to-active-deals-btn') as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    expect(btn).toHaveTextContent('Relationship Active');
  });
});

describe('PowerDialerPresenter directory agent personal phone', () => {
  const agentLead = makeLead({
    id: 'agent-1',
    address: 'Pat Directory (Agent)',
    owner_phone: '+13145550000',
  });

  it('shows the editor for directory agents and saves the personal number', () => {
    const onAgentPersonalPhoneChange = vi.fn();
    const onSaveAgentPersonalPhone = vi.fn();
    render(
      <PowerDialerPresenter
        {...(baseProps({
          isAgentList: true,
          isDirectoryAgent: true,
          currentLead: agentLead,
          agentPersonalPhone: '(615) 555-0199',
          onAgentPersonalPhoneChange,
          onSaveAgentPersonalPhone,
        }) as any)}
      />,
    );

    const input = screen.getByTestId('agent-personal-phone-input');
    fireEvent.input(input, { target: { value: '(615) 555-0100' } });
    expect(onAgentPersonalPhoneChange).toHaveBeenCalledWith('(615) 555-0100');

    fireEvent.click(screen.getByTestId('save-personal-phone-button'));
    expect(onSaveAgentPersonalPhone).toHaveBeenCalledWith('agent-1', '(615) 555-0199');
  });

  it('disables Save when no personal phone has been entered', () => {
    render(
      <PowerDialerPresenter
        {...(baseProps({
          isAgentList: true,
          isDirectoryAgent: true,
          currentLead: agentLead,
          agentPersonalPhone: '',
          onAgentPersonalPhoneChange: vi.fn(),
          onSaveAgentPersonalPhone: vi.fn(),
        }) as any)}
      />,
    );

    expect(screen.getByTestId('save-personal-phone-button')).toBeDisabled();
  });

  it('hides the personal phone editor for non-directory agents', () => {
    render(
      <PowerDialerPresenter
        {...(baseProps({
          isAgentList: true,
          isDirectoryAgent: false,
          currentLead: agentLead,
          onAgentPersonalPhoneChange: vi.fn(),
          onSaveAgentPersonalPhone: vi.fn(),
        }) as any)}
      />,
    );

    expect(screen.queryByTestId('agent-personal-phone-input')).toBeNull();
  });
});

describe('PowerDialerPresenter buyer investor intelligence', () => {
  it('renders a compact unverified vendor summary for buyer entities', () => {
    render(
      <PowerDialerPresenter
        {...(baseProps({
          isBuyerEntity: true,
          buyerIntelligence: {
            id: 'intel-1',
            provider: 'propwire',
            source_buyer_type: 'Flipper',
            total_transactions: 12,
            avg_sale_price: 165000,
            properties_owned: 8,
            county: 'DAVIDSON',
            last_transaction_date: '2026-02-12',
            contact_name: 'Fayzeh Mahmoud',
            source_profile_url: 'https://propwire.com/x',
            source_metadata: null,
            first_imported_at: 't1',
            last_imported_at: 't2',
            import_count: 1,
          },
        }) as any)}
      />,
    );

    const summary = screen.getByTestId('dialer-buyer-intelligence');
    expect(summary.textContent).toContain('PropWire vendor');
    expect(summary.textContent).toContain('Flipper');
    expect(summary.textContent).toContain('12 tx');
    expect(summary.textContent).toContain('8 props');
    expect(summary.textContent).toContain('$165,000');
    expect(summary.textContent).toContain('Unverified investor data');
  });

  it('omits unknown vendor metrics instead of showing zero', () => {
    render(
      <PowerDialerPresenter
        {...(baseProps({
          isBuyerEntity: true,
          buyerIntelligence: {
            id: 'intel-2',
            provider: 'propwire',
            source_buyer_type: 'Cash Buyer',
            total_transactions: null,
            avg_sale_price: null,
            properties_owned: null,
            county: null,
            last_transaction_date: null,
            contact_name: null,
            source_profile_url: null,
            source_metadata: null,
            first_imported_at: 't1',
            last_imported_at: 't2',
            import_count: 1,
          },
        }) as any)}
      />,
    );

    const summary = screen.getByTestId('dialer-buyer-intelligence');
    expect(summary.textContent).toContain('Cash Buyer');
    expect(summary.textContent).not.toContain('0 tx');
    expect(summary.textContent).not.toContain('0 props');
    expect(summary.textContent).not.toContain('$0');
  });

  it('renders the compact qualification panel for buyer dialing sessions only', () => {
    const onSaveBuyerQualification = vi.fn(async () => {});
    const onVerifyBuyer = vi.fn(async () => {});
    const { unmount } = render(
      <PowerDialerPresenter
        {...(baseProps({
          isBuyerEntity: true,
          buyerProfile: {
            qualification_status: 'qualified',
            purchasing_availability: 'temporarily_paused',
            investment_strategies: ['fix_and_flip'],
            funding_methods: [],
            typical_closing_timeframe: '',
            purchase_frequency: '',
            proof_of_funds_status: 'unknown',
            last_confirmed_acquisition_date: '',
            last_qualification_date: '',
            expected_capital_availability_date: '',
            qualification_notes: '',
            status_reason: 'Traveling',
          },
          onSaveBuyerQualification,
          onVerifyBuyer,
        }) as any)}
      />,
    );

    expect(screen.getByTestId('dialer-buyer-qualification')).toBeInTheDocument();
    expect(screen.getByTestId('dialer-buyer-saved-status')).toHaveTextContent('Qualified');
    expect(screen.getByTestId('dialer-buyer-saved-availability')).toHaveTextContent(
      'Temporarily paused',
    );
    expect(screen.getByTestId('dialer-buyer-profile-link')).toHaveAttribute(
      'href',
      '/buyers/lead-1',
    );
    const toggle = screen.getByTestId('dialer-buyer-qualification-toggle');
    expect(toggle).toHaveTextContent('Show');
    expect(screen.queryByTestId('dialer-qualification-status')).toBeNull();
    fireEvent.click(toggle);
    expect(toggle).toHaveTextContent('Hide');
    expect(screen.getByTestId('dialer-qualification-status')).toBeInTheDocument();
    unmount();

    render(<PowerDialerPresenter {...(baseProps() as any)} />);
    expect(screen.queryByTestId('dialer-buyer-qualification')).toBeNull();
  });
});

describe('PowerDialerPresenter demo mode', () => {
  it('shows the demo notice, hides Auto-Dial, and disables the call button', () => {
    render(<PowerDialerPresenter {...(baseProps({ isDemo: true }) as any)} />);

    expect(screen.getByTestId('dialer-demo-notice')).toHaveTextContent(
      /Calling is disabled in the demo account/i,
    );
    expect(screen.queryByText(/Auto-Dial Next/)).toBeNull();
    expect(screen.getByTestId('dialer-call-disabled')).toBeDisabled();
    expect(screen.queryByRole('button', { name: /^Call \\+/ })).toBeNull();
    // Disposition/follow-up controls still work on dummy data.
    expect(screen.getByRole('button', { name: 'Follow-up' })).toBeInTheDocument();
  });
});


describe('PowerDialerPresenter empty queue states (Phase 2E corrections)', () => {
  const queueProps = {
    currentLead: null,
    queueLength: 0,
    queueEligibility: {
      entity_type: 'agent',
      mode: 'shared',
      list_id: 'ascending-list',
      ad_hoc: false,
      scope_total: 2,
      eligible_count: 0,
      eligible_available_count: 0,
      excluded: { assigned_to_representative: 2 },
      dominant_reason: 'assigned_to_representative',
      dominant_reason_label: 'assigned to another representative',
      reason_labels: { assigned_to_representative: 'assigned to another representative' },
    },
    queueMode: 'shared',
    ownerName: null,
    onQueueModeChange: vi.fn(),
    showQueueModeControls: true,
    canCoverOtherQueues: true,
    queueOperators: [{ id: 'op-1', username: 'rep', display_name: 'Rep One', role: 'employee', manager_id: null }],
    ownerQueueOperatorId: null,
    onOwnerQueueChange: vi.fn(),
    isAgentList: true,
    campaignLists: [
      { id: 'phase1-qa-nashville-directory', name: 'QA Phase 1: Nashville Directory', list_type: 'AGENT', created_at: '2026-01-01T00:00:00Z' },
      { id: 'phase2e-qa-directory-mixed', name: 'QA Phase 2E Synthetic Directory (Mixed Eligibility)', list_type: 'AGENT', created_at: '2026-01-01T00:00:00Z' },
    ],
    currentListId: 'phase1-qa-nashville-directory',
    onRetry: vi.fn(),
  };

  it('keeps toolbar/navigation and explains no eligible agents in Shared Queue', () => {
    const props: any = baseProps(queueProps);
    render(<PowerDialerPresenter {...(props as any)} />);
    expect(screen.getByTestId('power-dialer-presenter')).toHaveAttribute('data-queue-state', 'no-eligible');
    expect(screen.getByTestId('dialer-empty-title')).toHaveTextContent('Agents Power Dialer');
    expect(screen.getByTestId('dialer-empty-heading')).toHaveTextContent('No eligible agents in Shared Queue');
    expect(screen.getByTestId('dialer-empty-message')).toHaveTextContent('This campaign contains 2 agents');
    expect(screen.getByTestId('dialer-empty-exclusions')).toHaveTextContent('assigned to another representative');
    expect(screen.getByTestId('dialer-empty-guidance')).toHaveTextContent('Shared Queue only includes unassigned cold relationships');
    expect(screen.getByTestId('dialer-queue-mode-select')).toBeInTheDocument();
    expect(screen.getByTestId('dialer-empty-campaign-select')).toBeInTheDocument();
    expect((screen.getByTestId('dialer-empty-campaign-select') as HTMLSelectElement).value).toBe('phase1-qa-nashville-directory');
    expect(screen.getByTestId('dialer-empty-back')).toBeInTheDocument();
    expect(screen.getByTestId('dialer-empty-refresh')).toBeInTheDocument();
    expect(screen.getByTestId('dialer-empty-counts')).toHaveTextContent('2 total in scope');
    expect(screen.queryByText('No leads found for this list.')).toBeNull();
    // No misleading progress bar/percent in an empty state.
    expect(screen.queryByRole('progressbar')).toBeNull();

    fireEvent.click(screen.getByTestId('dialer-empty-back'));
    expect(props.onBack).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('dialer-empty-refresh'));
    expect(props.onRetry).toHaveBeenCalledTimes(1);
    fireEvent.change(screen.getByTestId('dialer-queue-mode-select'), { target: { value: 'mine' } });
    expect(props.onQueueModeChange).toHaveBeenCalledWith('mine');
  });

  it('distinguishes an empty campaign, exhausted session, loading, and API failure', () => {
    const { unmount } = render(
      <PowerDialerPresenter {...(baseProps({
        ...queueProps,
        queueEligibility: { ...queueProps.queueEligibility, scope_total: 0, eligible_count: 0, excluded: {}, dominant_reason: null, dominant_reason_label: null },
      }) as any)} />,
    );
    expect(screen.getByTestId('power-dialer-presenter')).toHaveAttribute('data-queue-state', 'empty-campaign');
    expect(screen.getByTestId('dialer-empty-message')).toHaveTextContent('contains no agents');
    unmount();

    const exhausted = render(
      <PowerDialerPresenter {...(baseProps({
        ...queueProps, queueLength: 3, queueEligibility: null, queueMode: 'mine',
      }) as any)} />,
    );
    expect(screen.getByTestId('power-dialer-presenter')).toHaveAttribute('data-queue-state', 'exhausted');
    expect(screen.getByTestId('dialer-empty-message')).toHaveTextContent('worked through all 3 agents');
    expect(screen.getByTestId('dialer-queue-mode-select')).toBeInTheDocument();
    expect(screen.queryByText(/100%/)).toBeNull();
    exhausted.unmount();

    const loading = render(
      <PowerDialerPresenter {...(baseProps({ ...queueProps, loading: true }) as any)} />,
    );
    expect(screen.getByTestId('dialer-empty-loading')).toBeInTheDocument();
    expect(screen.getByTestId('dialer-queue-mode-select')).toBeInTheDocument();
    loading.unmount();

    const failure = render(
      <PowerDialerPresenter {...(baseProps({
        ...queueProps, queueError: 'Network timeout while loading queue',
      }) as any)} />,
    );
    expect(screen.getByTestId('power-dialer-presenter')).toHaveAttribute('data-queue-state', 'error');
    expect(screen.getByTestId('dialer-empty-error')).toHaveTextContent('Network timeout while loading queue');
    expect(screen.getByTestId('dialer-retry-button')).toBeInTheDocument();
    expect(screen.getByTestId('dialer-empty-back')).toBeInTheDocument();
    failure.unmount();
  });

  it('hides Shared Queue when Phase 3 allocation replaces shared dialing', () => {
    render(<PowerDialerPresenter {...(baseProps({ ...queueProps, hideSharedQueue: true }) as any)} />);
    const select = screen.getByTestId('dialer-queue-mode-select') as HTMLSelectElement;
    const values = Array.from(select.options).map((o) => o.value);
    expect(values).not.toContain('shared');
    expect(values).toContain('mine');
  });

  it('offers a recoverable My Work return when a Phase 3 queue scope is invalid', () => {
    render(
      <PowerDialerPresenter {...(baseProps({
        ...queueProps,
        hideSharedQueue: true,
        queueError: 'Invalid queue selection scope. Return to My Work and restart the selection.',
      }) as any)} />,
    );
    expect(screen.getByTestId('power-dialer-presenter')).toHaveAttribute('data-queue-state', 'error');
    expect(screen.getByTestId('dialer-empty-error')).toHaveTextContent('Invalid queue selection scope');
    expect(screen.getByTestId('dialer-empty-back')).toHaveTextContent('Back to My Work');
    expect(screen.getByTestId('dialer-empty-back-primary')).toHaveTextContent('Back to My Work');
    expect(screen.getByTestId('dialer-empty-guidance')).toHaveTextContent('Return to My Work and restart the selection');
  });

  it('uses buyer and seller-prospect terminology', () => {
    const { unmount } = render(
      <PowerDialerPresenter {...(baseProps({
        ...queueProps, isAgentList: false, isBuyerEntity: true,
        queueEligibility: { ...queueProps.queueEligibility, entity_type: 'buyer', scope_total: 1, excluded: { established_relationship: 1 }, reason_labels: { established_relationship: 'established relationships are not eligible for shared cold outreach' } },
      }) as any)} />,
    );
    expect(screen.getByTestId('dialer-empty-heading')).toHaveTextContent('No eligible buyers in Shared Queue');
    expect(screen.getByTestId('dialer-empty-message')).toHaveTextContent('This campaign contains 1 buyer');
    expect(screen.getByTestId('dialer-empty-title')).toHaveTextContent('Buyers Power Dialer');
    unmount();

    render(
      <PowerDialerPresenter {...(baseProps({
        ...queueProps, isAgentList: false, isBuyerEntity: false,
        queueEligibility: { ...queueProps.queueEligibility, entity_type: 'lead', scope_total: 1 },
      }) as any)} />,
    );
    expect(screen.getByTestId('dialer-empty-heading')).toHaveTextContent('seller prospects');
    expect(screen.getByTestId('dialer-empty-title')).toHaveTextContent('Prospects Power Dialer');
  });
});
