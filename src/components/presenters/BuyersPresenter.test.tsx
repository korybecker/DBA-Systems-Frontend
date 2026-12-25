/**
 * frontend/src/components/presenters/BuyersPresenter.test.tsx
 *
 * Buyers page (power dialer) presenter: the list/queue layout, filters,
 * buyer details modal, and Facebook source link. Blast History is a page tab.
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/preact';

import { BuyersPresenter } from './BuyersPresenter';
import type { UseBuyersResult } from '../../hooks/useBuyers';
import type { Buyer } from '../../lib/types';
import type { EventRecord } from '../../api/client';
import type { UseListPageResult } from '../../hooks/useListPage';
import type { BuyerListResponse } from '../../lib/types';

function makeBuyer(overrides: Partial<Buyer> = {}): Buyer {
  return {
    id: 'b-1',
    organization_id: 'org-1',
    full_name: 'Jane Buyer',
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
    call_count: 0,
    answered_count: 0,
    markets: [{ id: 'm-1', city: 'Nashville', state: 'TN' }],
    created_at: '2026-01-01T00:00:00+00:00',
    updated_at: '2026-01-01T00:00:00+00:00',
    ...overrides,
  };
}

function makeList(
  overrides: Partial<UseListPageResult<Buyer, BuyerListResponse>> = {},
): UseListPageResult<Buyer, BuyerListResponse> {
  const items = overrides.items ?? [makeBuyer()];
  return {
    campaignLists: [],
    openTabs: [],
    activeListId: null,
    currentPage: 1,
    totalPages: 1,
    totalCount: items.length,
    isLoading: false,
    items,
    pageData: { items, total: items.length, page: 1, per_page: 50, pages: 1 },
    setPageData: vi.fn(),
    refetchPage: vi.fn(async () => null),
    refetchCampaignLists: vi.fn(async () => null),
    onCreateList: vi.fn(),
    isSystemView: true,
    pageError: null,
    listsError: null,
    onSelectList: vi.fn(),
    onCloseTab: vi.fn(),
    onPageChange: vi.fn(),
    canClaimHere: true,
    claimBusyListId: null,
    claimError: null,
    onClearClaimError: vi.fn(),
    onClaimList: vi.fn(),
    onUnclaimList: vi.fn(),
    isClaimedByMe: () => true,
    canAdminRelease: true,
    canDeleteLists: true,
    onDeleteList: vi.fn(),
    listDeleteError: null,
    onClearListDeleteError: vi.fn(),
    ...overrides,
  };
}

function makeProps(overrides: Partial<UseBuyersResult> = {}): UseBuyersResult {
  return {
    activeTab: 'buyers',
    setActiveTab: vi.fn(),
    list: makeList(),
    search: '',
    setSearch: vi.fn(),
    typeFilter: 'all',
    setTypeFilter: vi.fn(),
    sourceFilter: 'all',
    setSourceFilter: vi.fn(),
    marketFilter: null,
    setMarketFilter: vi.fn(),
    qualificationFilter: 'all',
    setQualificationFilter: vi.fn(),
    availabilityFilter: 'all',
    setAvailabilityFilter: vi.fn(),
    strategyFilter: 'all',
    setStrategyFilter: vi.fn(),
    fundingFilter: 'all',
    setFundingFilter: vi.fn(),
    representativeFilter: '',
    setRepresentativeFilter: vi.fn(),
    representatives: [],
    minTransactions: '',
    setMinTransactions: vi.fn(),
    maxTransactions: '',
    setMaxTransactions: vi.fn(),
    minPropertiesOwned: '',
    setMinPropertiesOwned: vi.fn(),
    maxPropertiesOwned: '',
    setMaxPropertiesOwned: vi.fn(),
    minAvgSalePrice: '',
    setMinAvgSalePrice: vi.fn(),
    maxAvgSalePrice: '',
    setMaxAvgSalePrice: vi.fn(),
    intelSort: '',
    setIntelSort: vi.fn(),
    hasActiveFilters: false,
    clearFilters: vi.fn(),
    isDetailsOpen: false,
    detailsBuyer: null,
    openDetailsModal: vi.fn(),
    closeDetailsModal: vi.fn(),
    saveBuyerDetails: vi.fn(async () => makeBuyer()),
    detailsEvents: [],
    detailsEventsLoading: false,
    buyerFollowUpError: null,
    isBuyerFollowUpOpen: false,
    buyerFollowUpTargetId: null,
    buyerFollowUpEditingEvent: null,
    buyerFollowUpInitialDate: '',
    buyerFollowUpInitialTime: '',
    buyerFollowUpInitialNotes: '',
    openScheduleBuyerFollowUp: vi.fn(),
    openRescheduleBuyerFollowUp: vi.fn(),
    closeBuyerFollowUpModal: vi.fn(),
    scheduleBuyerFollowUp: vi.fn(async () => {}),
    setBuyerFollowUpStatus: vi.fn(async () => {}),
    deleteBuyerFollowUp: vi.fn(async () => {}),
    stopBuyerRecurringFollowUp: vi.fn(async () => {}),
    loadCallLogs: vi.fn(async () => []),
    createRecordingAudioUrl: vi.fn(async () => ''),
    isEditorOpen: false,
    editingBuyer: null,
    openCreateModal: vi.fn(),
    openEditModal: vi.fn(),
    closeEditor: vi.fn(),
    isSaving: false,
    saveError: null,
    saveBuyer: vi.fn(),
    busyBuyerId: null,
    deleteBuyer: vi.fn(),
    blasts: [],
    blastTotal: 0,
    blastPage: 1,
    blastPages: 0,
    blastLoading: false,
    blastError: null,
    goToBlastPage: vi.fn(),
    resendBlast: vi.fn(),
    resendingBlastId: null,
    approveBlast: vi.fn(),
    previewBlast: vi.fn(),
    approvingBlastId: null,
    cancelBlast: vi.fn(),
    cancellingBlastId: null,
    blastNotice: null,
    blastActionError: null,
    isBlastPreviewOpen: false,
    blastPreview: null,
    blastPreviewLoading: false,
    blastPreviewError: null,
    closeBlastPreview: vi.fn(),
    saveBlastDistribution: vi.fn(async () => {}),
    savingBlastDistribution: false,
    confirmApproveBlast: vi.fn(async () => {}),
    confirmingBlastApproval: false,
    markets: [],
    marketsError: null,
    isBatchTextOpen: false,
    setIsBatchTextOpen: vi.fn(),
    batchTextSending: false,
    batchTextError: null,
    onBatchText: vi.fn(),
    ...overrides,
  };
}

describe('BuyersPresenter', () => {
  it('renders the buyer dialer list with filters and no Added/Type table columns', () => {
    render(<BuyersPresenter {...makeProps()} isAdmin />);

    expect(screen.queryByText('Added')).toBeNull();
    expect(screen.queryByText('Type')).toBeNull();
    expect(screen.getAllByText('Markets').length).toBeGreaterThan(0);
    expect(screen.getByTestId('buyer-search-input')).toBeInTheDocument();
    expect(screen.getByTestId('buyer-type-filter')).toBeInTheDocument();
    expect(screen.getByTestId('buyer-market-filter')).toBeInTheDocument();
    expect(screen.queryByTestId('buyer-source-filter')).toBeNull();
    expect(screen.getByTestId('buyer-toggle-more-filters')).toHaveTextContent('Show more');
    expect(screen.getByText('Jane Buyer')).toBeInTheDocument();
  });

  it('reveals and hides secondary filters with the Show more/Hide button', () => {
    render(<BuyersPresenter {...makeProps()} isAdmin />);

    expect(screen.queryByTestId('buyer-source-filter')).toBeNull();
    expect(screen.queryByTestId('buyer-qualification-filter')).toBeNull();

    fireEvent.click(screen.getByTestId('buyer-toggle-more-filters'));
    expect(screen.getByTestId('buyer-source-filter')).toBeInTheDocument();
    expect(screen.getByTestId('buyer-qualification-filter')).toBeInTheDocument();
    expect(screen.getByTestId('buyer-toggle-more-filters')).toHaveTextContent('Hide');

    fireEvent.click(screen.getByTestId('buyer-toggle-more-filters'));
    expect(screen.queryByTestId('buyer-source-filter')).toBeNull();
    expect(screen.queryByTestId('buyer-qualification-filter')).toBeNull();
    expect(screen.getByTestId('buyer-toggle-more-filters')).toHaveTextContent('Show more');
  });

  it('reports search input changes', () => {
    const props = makeProps();
    render(<BuyersPresenter {...props} isAdmin />);

    fireEvent.input(screen.getByTestId('buyer-search-input'), {
      target: { value: 'jane' },
    });
    expect(props.setSearch).toHaveBeenCalledWith('jane');
  });

  it('opens the details modal with full info and inline profile editing', async () => {
    const props = makeProps({
      isDetailsOpen: true,
      detailsBuyer: makeBuyer(),
    });
    render(<BuyersPresenter {...props} isAdmin />);

    const modal = within(screen.getByTestId('buyer-details-modal'));
    expect(modal.getByText('555-0100')).toBeInTheDocument();
    expect(modal.getByText('jane@example.com')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('buyer-details-edit-button'));

    const nameInput = screen.getByTestId('buyer-edit-name') as HTMLInputElement;
    expect(nameInput.value).toBe('Jane Buyer');
    expect((screen.getByTestId('buyer-edit-phone') as HTMLInputElement).value).toBe('555-0100');
    expect((screen.getByTestId('buyer-edit-email') as HTMLInputElement).value).toBe(
      'jane@example.com',
    );

    fireEvent.input(nameInput, { target: { value: 'Janet Buyer' } });
    fireEvent.input(screen.getByTestId('buyer-edit-phone'), { target: { value: '555-0199' } });
    fireEvent.click(screen.getByTestId('buyer-details-save-button'));

    await waitFor(() =>
      expect(props.saveBuyerDetails).toHaveBeenCalledWith(
        'b-1',
        expect.objectContaining({
          full_name: 'Janet Buyer',
          phone: '555-0199',
          email: 'jane@example.com',
          buyer_type: 'buyer',
          is_nationwide: false,
          markets: [{ city: 'Nashville', state: 'TN' }],
        }),
      ),
    );
  });

  it('shows buyer notes in the details modal and saves edited notes', async () => {
    const props = makeProps({
      isDetailsOpen: true,
      detailsBuyer: makeBuyer({ notes: 'Met at REIA' }),
    });
    render(<BuyersPresenter {...props} isAdmin />);

    expect(screen.getByTestId('buyer-details-notes')).toHaveTextContent('Met at REIA');

    fireEvent.click(screen.getByTestId('buyer-details-edit-button'));
    const notesInput = screen.getByTestId('buyer-edit-notes') as HTMLTextAreaElement;
    expect(notesInput.value).toBe('Met at REIA');
    fireEvent.input(notesInput, { target: { value: 'Prefers cash deals' } });
    fireEvent.click(screen.getByTestId('buyer-details-save-button'));

    await waitFor(() =>
      expect(props.saveBuyerDetails).toHaveBeenCalledWith(
        'b-1',
        expect.objectContaining({ notes: 'Prefers cash deals' }),
      ),
    );
  });

  it('hides the buyer profile Edit button from non-admins without buyer edit scope', () => {
    const props = makeProps({
      isDetailsOpen: true,
      detailsBuyer: makeBuyer(),
    });
    render(<BuyersPresenter {...props} isAdmin={false} />);

    expect(screen.queryByTestId('buyer-details-edit-button')).toBeNull();
  });

  it('lets buyer-scoped non-admins edit relationship fields without markets', async () => {
    const props = makeProps({
      isDetailsOpen: true,
      detailsBuyer: makeBuyer(),
    });
    render(<BuyersPresenter {...props} isAdmin={false} canEditProfile />);

    fireEvent.click(screen.getByTestId('buyer-details-edit-button'));
    expect(screen.getByTestId('buyer-edit-name')).toBeInTheDocument();
    expect(screen.getByTestId('buyer-edit-notes')).toBeInTheDocument();
    // Markets matching configuration stays admin-only.
    expect(screen.queryByTestId('buyer-edit-add-market')).toBeNull();

    fireEvent.input(screen.getByTestId('buyer-edit-notes'), {
      target: { value: 'Follow up Friday' },
    });
    fireEvent.click(screen.getByTestId('buyer-details-save-button'));

    await waitFor(() => expect(props.saveBuyerDetails).toHaveBeenCalled());
    const updates = (props.saveBuyerDetails as ReturnType<typeof vi.fn>).mock.calls[0][1];
    expect(updates).toMatchObject({
      full_name: 'Jane Buyer',
      phone: '555-0100',
      notes: 'Follow up Friday',
    });
    expect(updates).not.toHaveProperty('markets');
  });

  it('separates mailing address from provenance-labeled investment markets and observed evidence', () => {
    const props = makeProps({
      isDetailsOpen: true,
      detailsBuyer: makeBuyer({
        mailing_address: '1 Sunset Blvd',
        mailing_city: 'Los Angeles',
        mailing_state: 'CA',
        mailing_zip: '90028',
        markets: [
          { id: 'm-1', city: 'Nashville', state: 'TN', provenance: 'campaign_import' },
        ],
        observed_markets: [{ city: 'Macon', state: 'GA' }],
        market_observations: [{
          id: 'o-1', city: 'Macon', state: 'GA', provenance: 'historical_transaction',
        }],
      }),
    });
    render(<BuyersPresenter {...props} isAdmin />);

    expect(screen.getByTestId('buyer-mailing-address').textContent).toContain('1 Sunset Blvd');
    expect(screen.getByTestId('buyer-mailing-address').textContent).toContain('Los Angeles, CA');
    expect(screen.getByTestId('buyer-mailing-address').textContent).toContain('90028');
    const marketBadge = screen.getByTestId('buyer-market-m-1');
    expect(marketBadge.textContent).toContain('Nashville, TN');
    expect(marketBadge.textContent).toContain('Campaign import');
    const observed = screen.getByTestId('buyer-observed-markets');
    expect(observed.textContent).toContain('Macon, GA');
    expect(observed.textContent).toContain('not used to authorize contact');
  });

  it('shows unclassified status when a buyer has no confirmed markets', () => {
    const props = makeProps({
      isDetailsOpen: true,
      detailsBuyer: makeBuyer({ markets: [] }),
    });
    render(<BuyersPresenter {...props} isAdmin />);

    expect(screen.getByTestId('buyer-markets-unclassified').textContent).toContain(
      'Unclassified',
    );
  });

  it('shows buyer follow-ups in the profile and exposes lifecycle actions', async () => {
    const evt: EventRecord = {
      id: 'evt-buyer-1',
      lead_id: null,
      agent_id: null,
      buyer_id: 'b-1',
      event_time: '2026-12-21T10:00:00',
      notes: 'Call about financing',
      status: 'Pending',
      recurrence_id: 'rec-1',
      recurrence_canceled_at: null,
    };
    const props = makeProps({
      isDetailsOpen: true,
      detailsBuyer: makeBuyer(),
      detailsEvents: [evt],
    });
    render(<BuyersPresenter {...props} isAdmin={false} />);

    expect(screen.getByTestId('buyer-followups-section')).toBeInTheDocument();
    expect(screen.getByTestId('buyer-followup-evt-buyer-1').textContent).toContain(
      'Call about financing',
    );

    fireEvent.click(screen.getByTestId('buyer-schedule-followup-button'));
    expect(props.openScheduleBuyerFollowUp).toHaveBeenCalledWith('b-1');

    fireEvent.click(screen.getByTestId('buyer-followup-complete-evt-buyer-1'));
    expect(props.setBuyerFollowUpStatus).toHaveBeenCalledWith('evt-buyer-1', 'Completed');

    fireEvent.click(screen.getByTestId('buyer-followup-reschedule-evt-buyer-1'));
    expect(props.openRescheduleBuyerFollowUp).toHaveBeenCalledWith(evt);

    fireEvent.click(screen.getByTestId('buyer-followup-stop-evt-buyer-1'));
    expect(props.stopBuyerRecurringFollowUp).toHaveBeenCalledWith('rec-1');
  });

  it('links to the buyer-mode CSV import from the header', () => {
    render(<BuyersPresenter {...makeProps()} isAdmin />);

    const link = screen.getByTestId('buyers-import-csv-link') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('/import?mode=buyers');
    expect(link.textContent).toContain('Import CSV');
  });

  it('renders a Facebook source buyer as a profile link', () => {
    const buyer = makeBuyer({
      source: 'facebook',
      facebook_url: 'https://facebook.com/jane.buyer',
    });
    render(<BuyersPresenter {...makeProps({ list: makeList({ items: [buyer] }) })} isAdmin />);

    const link = screen.getByTestId('buyer-facebook-link') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('https://facebook.com/jane.buyer');
    expect(link.getAttribute('target')).toBe('_blank');
  });

  it('queues blasts for approval and disables Approve when no buyers matched', () => {
    const queued = {
      id: 'blast-1',
      lead_id: 'lead-1',
      lead_address: '123 Main St',
      status: 'awaiting_approval' as const,
      recipient_count: 0,
      sent_count: 0,
      error: null,
      created_at: '2026-01-01T00:00:00Z',
      started_at: null,
      completed_at: null,
    };
    const props = makeProps({ activeTab: 'blasts', blasts: [queued] });
    render(<BuyersPresenter {...props} isAdmin />);

    const approve = screen.getByRole('button', { name: /Approve/i });
    expect(approve).toBeDisabled();
    expect(screen.getByText(/no buyers matched/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Requeue/i })).toBeNull();
  });
});

describe('BuyersPresenter investor intelligence', () => {
  const intel = {
    id: 'intel-1',
    provider: 'propwire',
    source_buyer_type: 'Flipper',
    total_transactions: 12,
    avg_sale_price: 165000,
    properties_owned: 8,
    county: 'DAVIDSON',
    last_transaction_date: '2026-02-12',
    contact_name: 'Fayzeh Mahmoud',
    source_profile_url: 'https://propwire.com/cash-buyers/abc123',
    source_metadata: null,
    first_imported_at: '2026-02-01T00:00:00+00:00',
    last_imported_at: '2026-02-02T00:00:00+00:00',
    import_count: 1,
  };

  it('shows the numeric summary in the directory and full vendor intelligence in the modal', () => {
    const buyer = makeBuyer({ intelligence: [intel] });
    render(
      <BuyersPresenter
        {...makeProps({
          list: makeList({ items: [buyer] }),
          isDetailsOpen: true,
          detailsBuyer: buyer,
        })}
        isAdmin
      />,
    );

    const cell = screen.getByTestId('buyer-intel-b-1');
    expect(cell.textContent).toContain('Flipper');
    expect(cell.textContent).toContain('12 tx');
    expect(cell.textContent).toContain('8 props');
    expect(cell.textContent).toContain('$165,000');

    const modal = within(screen.getByTestId('buyer-details-modal'));
    expect(modal.getByText('Investor Intelligence')).toBeInTheDocument();
    expect(modal.getByText(/not manually verified/i)).toBeInTheDocument();
    expect(modal.getByTestId('buyer-intel-classification').textContent).toBe('Flipper');
    expect(modal.getByTestId('buyer-intel-transactions').textContent).toBe('12');
    expect(modal.getByTestId('buyer-intel-properties').textContent).toBe('8');
    expect(modal.getByTestId('buyer-intel-avg-sale').textContent).toBe('$165,000');
    // Verified Buyer Type stays independent of the vendor classification.
    expect(modal.getByText('Buyer')).toBeInTheDocument();
    const link = modal.getByTestId('buyer-intelligence-profile-link');
    expect(link.getAttribute('href')).toBe('https://propwire.com/cash-buyers/abc123');
    expect(modal.getByTestId('buyer-intelligence-propwire').textContent).toContain('DAVIDSON');
  });

  it('renders unknown vendor values as Unknown rather than zero', () => {
    const buyer = makeBuyer({
      intelligence: [{
        ...intel,
        total_transactions: null,
        properties_owned: null,
        avg_sale_price: null,
        county: null,
        source_profile_url: null,
      }],
    });
    render(
      <BuyersPresenter
        {...makeProps({
          list: makeList({ items: [buyer] }),
          isDetailsOpen: true,
          detailsBuyer: buyer,
        })}
        isAdmin
      />,
    );

    const modal = within(screen.getByTestId('buyer-details-modal'));
    expect(modal.getByTestId('buyer-intel-transactions').textContent).toBe('Unknown');
    expect(modal.getByTestId('buyer-intel-properties').textContent).toBe('Unknown');
    expect(modal.getByTestId('buyer-intel-avg-sale').textContent).toBe('Unknown');
    const cell = screen.getByTestId('buyer-intel-b-1');
    expect(cell.textContent).not.toContain('0 tx');
    expect(cell.textContent).not.toContain('$0');
  });

  it('renders intelligence filter and sort controls and reports changes', () => {
    const props = makeProps();
    render(<BuyersPresenter {...props} isAdmin />);
    fireEvent.click(screen.getByTestId('buyer-toggle-more-filters'));

    fireEvent.input(screen.getByTestId('buyer-min-transactions'), {
      target: { value: '10' },
    });
    expect(props.setMinTransactions).toHaveBeenCalledWith('10');

    fireEvent.input(screen.getByTestId('buyer-max-properties'), {
      target: { value: '20' },
    });
    expect(props.setMaxPropertiesOwned).toHaveBeenCalledWith('20');

    fireEvent.input(screen.getByTestId('buyer-min-avg-sale'), {
      target: { value: '150000' },
    });
    expect(props.setMinAvgSalePrice).toHaveBeenCalledWith('150000');

    fireEvent.change(screen.getByTestId('buyer-intel-sort'), {
      target: { value: 'total_transactions_desc' },
    });
    expect(props.setIntelSort).toHaveBeenCalledWith('total_transactions_desc');
    expect(screen.getByText('Investor Intel')).toBeInTheDocument();
  });

  it('renders structured qualification filters and reports changes', () => {
    const props = makeProps({
      representatives: [
        { id: 'op-1', display_name: 'Rel Rep', username: 'rep@example.com', role: 'employee' },
      ],
    });
    render(<BuyersPresenter {...props} isAdmin />);
    fireEvent.click(screen.getByTestId('buyer-toggle-more-filters'));

    expect(screen.getByTestId('buyer-qualification-filter')).toBeInTheDocument();
    expect(screen.getByTestId('buyer-availability-filter')).toBeInTheDocument();
    expect(screen.getByTestId('buyer-strategy-filter')).toBeInTheDocument();
    expect(screen.getByTestId('buyer-funding-filter')).toBeInTheDocument();
    expect(screen.getByTestId('buyer-representative-filter')).toBeInTheDocument();

    fireEvent.change(screen.getByTestId('buyer-qualification-filter'), {
      target: { value: 'qualified' },
    });
    expect(props.setQualificationFilter).toHaveBeenCalledWith('qualified');

    fireEvent.change(screen.getByTestId('buyer-availability-filter'), {
      target: { value: 'temporarily_paused' },
    });
    expect(props.setAvailabilityFilter).toHaveBeenCalledWith('temporarily_paused');

    fireEvent.change(screen.getByTestId('buyer-strategy-filter'), {
      target: { value: 'fix_and_flip' },
    });
    expect(props.setStrategyFilter).toHaveBeenCalledWith('fix_and_flip');

    fireEvent.change(screen.getByTestId('buyer-funding-filter'), {
      target: { value: 'private_money' },
    });
    expect(props.setFundingFilter).toHaveBeenCalledWith('private_money');

    fireEvent.change(screen.getByTestId('buyer-representative-filter'), {
      target: { value: 'op-1' },
    });
    expect(props.setRepresentativeFilter).toHaveBeenCalledWith('op-1');
  });

  it('shows qualification/availability badges and a profile link per directory row', () => {
    const props = makeProps({
      list: makeList({
        items: [
          makeBuyer({
            qualification_status: 'qualified',
            purchasing_availability: 'temporarily_paused',
            investment_strategies: ['fix_and_flip', 'buy_and_hold'],
            assigned_representative_name: 'Rel Rep',
          }),
        ],
      }),
    });
    render(<BuyersPresenter {...props} isAdmin />);

    const statusCell = screen.getByTestId('buyer-status-b-1');
    expect(statusCell).toHaveTextContent('Qualified');
    expect(statusCell).toHaveTextContent('Temporarily paused');
    const profileLink = screen.getByTestId('buyer-profile-link');
    expect(profileLink).toHaveAttribute('href', '/buyers/b-1');
  });

  it('carries structured filters into an ad-hoc dialer queue link', () => {
    const props = makeProps({
      qualificationFilter: 'qualified',
      availabilityFilter: 'temporarily_paused',
      strategyFilter: 'fix_and_flip',
      fundingFilter: 'cash',
      representativeFilter: 'op-1',
      hasActiveFilters: true,
    });
    render(<BuyersPresenter {...props} isAdmin />);
    const link = screen.getByText(/Start Dialing/);
    const href = link.getAttribute('href') || '';
    expect(href).toContain('type=buyer');
    expect(href).toContain('qualification_status=qualified');
    expect(href).toContain('purchasing_availability=temporarily_paused');
    expect(href).toContain('investment_strategy=fix_and_flip');
    expect(href).toContain('funding_method=cash');
    expect(href).toContain('assigned_representative_id=op-1');
  });
});

describe('BuyersPresenter relationship ownership (migration 089)', () => {
  const reps = [
    { id: 'op-1', display_name: 'Rita Rep', username: 'rita', role: 'employee' },
  ] as any;

  it('renders an Owner column with names/initials and supports Mine/Unassigned filters', () => {
    const props = makeProps({
      representatives: reps,
      representativeFilter: '',
      setRepresentativeFilter: vi.fn(),
      list: makeList({
        items: [
          makeBuyer({
            id: 'b-owned',
            full_name: 'Owned Buyer',
            owner_operator_id: 'op-1',
            owner_name: 'Rita Rep',
          }),
          makeBuyer({ id: 'b-free', full_name: 'Free Buyer' }),
        ],
      }),
    });
    render(<BuyersPresenter {...props} isAdmin />);

    expect(screen.getByTestId('buyer-owner-b-owned')).toHaveTextContent('Rita Rep');
    expect(screen.getByTestId('buyer-owner-b-free')).toHaveTextContent('Unassigned');

    fireEvent.click(screen.getByTestId('buyer-toggle-more-filters'));
    const filter = screen.getByTestId('buyer-representative-filter');
    expect(filter).toHaveTextContent('Mine');
    expect(filter).toHaveTextContent('Unassigned');
    fireEvent.change(filter, { target: { value: '__mine' } });
    expect(props.setRepresentativeFilter).toHaveBeenCalledWith('__mine');
    fireEvent.change(filter, { target: { value: '__unassigned' } });
    expect(props.setRepresentativeFilter).toHaveBeenCalledWith('__unassigned');
  });

  it('bulk assigns and unassigns selected buyers', () => {
    const bulkAssignOwner = vi.fn();
    const props = makeProps({
      representatives: reps,
      selectedBuyerIds: new Set(['b-1']),
      toggleBuyerSelection: vi.fn(),
      toggleSelectAllBuyers: vi.fn(),
      bulkAssignOwner,
    });
    render(<BuyersPresenter {...props} isAdmin />);

    expect(screen.getByTestId('buyers-bulk-owner-bar')).toBeInTheDocument();
    fireEvent.change(screen.getByTestId('buyers-bulk-owner-select'), {
      target: { value: 'op-1' },
    });
    expect(bulkAssignOwner).toHaveBeenCalledWith('op-1');
    fireEvent.click(screen.getByTestId('buyers-bulk-unassign'));
    expect(bulkAssignOwner).toHaveBeenCalledWith(null);
  });
});
