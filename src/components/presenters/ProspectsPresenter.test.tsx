/**
 * frontend/src/components/presenters/ProspectsPresenter.test.tsx
 *
 * Prospect-list action-button contract:
 *
 *   1. Every open list renders a "Batch Text" button (blasts every phone on
 *      the list, including unverified numbers stored in potential_contacts).
 *   2. The prospect-no-answer-list renders Batch Text INSTEAD of the
 *      power-dialer "Start Dialing" button. (The retired
 *      prospect-no-answer-text-list second-hop list was removed — the No
 *      Answer list is texted directly.)
 *   3. Every other list keeps the dial button alongside Batch Text.
 *   4. "Import CSV" lives on the All Prospects view (no list selected) only.
 *
 * Pure-presenter test: renders ProspectsPresenter with hand-built props so
 * the button rules are asserted without hook/msw machinery.
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/preact';

import { ProspectsPresenter } from './ProspectsPresenter';
import type { SourceProspectsModalProps } from './SourceProspectsModal';
import type { Lead, SmsBatchResult } from '../../lib/types';

const BASE_PROPS = {
  campaignLists: [
    { id: 'prospect-no-answer-list', name: 'System: No Answer', created_at: '2026-01-01T00:00:00Z' },
    { id: 'prospect-callbacks-list', name: 'System: Callbacks', created_at: '2026-01-01T00:00:00Z' },
  ],
  markets: [],
  selectedMarket: null,
  onMarketChange: vi.fn(),
  showMarketFilter: true,
  leads: [{ id: 'lead-1', address: '123 Main St', listed_price: 250000, owner_name: 'John Smith', owner_phone: '+13145550111', lead_source: 'Zillow', kanban_stage: 'Prospect', list_id: 'prospect-no-answer-list', created_at: '2026-01-01T00:00:00Z' }],
  openTabs: [],
  totalCount: 1,
  currentPage: 1,
  totalPages: 1,
  isLoading: false,
  onSelectList: vi.fn(),
  onCloseTab: vi.fn(),
  onPageChange: vi.fn(),
  onRowClick: vi.fn(),
  onDeleteLead: vi.fn(),
  leadSearch: '',
  onLeadSearchChange: vi.fn(),
  leadResults: [],
  leadSearching: false,
  showLeadDropdown: false,
  onShowLeadDropdown: vi.fn(),
  onSearchSelectLead: vi.fn(),
  canDeleteLists: false,
  onDeleteList: vi.fn(),
  listDeleteError: null,
  onClearListDeleteError: vi.fn(),
  canClaimHere: true,
  claimBusyListId: null,
  claimError: null,
  onClearClaimError: vi.fn(),
  onClaimList: vi.fn(),
  onUnclaimList: vi.fn(),
  isClaimedByMe: () => true,
  canAdminRelease: false,
  isBatchTextList: false,
  isBatchTextOpen: false,
  setIsBatchTextOpen: vi.fn(),
  batchTextSending: false,
  batchTextError: null,
  onBatchText: vi.fn(async () => ({ queued_count: 0, skipped_count: 0, skipped: [] }) as SmsBatchResult),
};

const SOURCING_PROPS: SourceProspectsModalProps = {
  isOpen: false,
  onOpen: vi.fn(),
  onClose: vi.fn(),
  form: {
    marketState: 'TN',
    marketCity: 'Nashville',
    zipCodes: '',
    destination: 'buyer',
    includePaid: false,
    listName: 'Sourced - Nashville, TN',
  },
  onFieldChange: vi.fn(),
  adapters: [],
  adaptersLoading: false,
  adaptersError: null,
  job: null,
  jobError: null,
  candidates: [],
  candidatesTotal: 0,
  candidatesLoading: false,
  candidatesError: null,
  starting: false,
  startError: null,
  committing: false,
  commitError: null,
  discarding: false,
  committed: null,
  onStart: vi.fn(),
  onCommit: vi.fn(),
  onDiscard: vi.fn(),
};

describe('ProspectsPresenter action buttons', () => {
  it('shows Batch Text instead of Start Dialing on the No-Answer list', () => {
    render(<ProspectsPresenter {...BASE_PROPS} activeListId="prospect-no-answer-list" isBatchTextList />);

    expect(screen.getByTestId('batch-text-button')).toBeInTheDocument();
    expect(screen.getByText('💬 Batch Text')).toBeInTheDocument();
    expect(screen.queryByText('📞 Start Dialing')).not.toBeInTheDocument();
    expect(screen.queryByText('Import CSV')).not.toBeInTheDocument();
  });

  it('shows Batch Text AND the dial button on other lists', () => {
    render(<ProspectsPresenter {...BASE_PROPS} activeListId="prospect-callbacks-list" isBatchTextList={false} />);

    expect(screen.getByTestId('batch-text-button')).toBeInTheDocument();
    expect(screen.getByText('💬 Batch Text')).toBeInTheDocument();
    expect(screen.getByText('📞 Start Dialing')).toBeInTheDocument();
    expect(screen.queryByText('Import CSV')).not.toBeInTheDocument();
  });

  it('keeps Start Dialing on the Facebook no-answer list (Option B)', () => {
    // Inverse of the generic No-Answer assertion above: this list is
    // intentionally NOT batch-text-only so Facebook leads are reworked
    // after the main list finishes.
    render(
      <ProspectsPresenter
        {...BASE_PROPS}
        activeListId="prospect-facebook-no-answer-list"
        isBatchTextList={false}
      />,
    );

    expect(screen.getByText('📞 Start Dialing')).toBeInTheDocument();
    expect(screen.getByTestId('batch-text-button')).toBeInTheDocument();
  });

  it('shows Import CSV on the All Prospects view and no dial button without a filter', () => {
    render(<ProspectsPresenter {...BASE_PROPS} activeListId={null} />);

    expect(screen.getByText('Import CSV')).toBeInTheDocument();
    expect(screen.queryByTestId('batch-text-button')).not.toBeInTheDocument();
    expect(screen.queryByText('📞 Start Dialing')).not.toBeInTheDocument();
  });

  it('shows Start Dialing on the All Prospects view once a market filter is selected', () => {
    render(
      <ProspectsPresenter
        {...BASE_PROPS}
        activeListId={null}
        selectedMarket="Nashville, TN"
      />,
    );

    const link = screen.getByText('📞 Start Dialing').closest('a');
    expect(link).toHaveAttribute('href', '/dialer/all?market=Nashville%2C%20TN');
  });

  it('offers Callbacks Unknown as a hardcoded list with both actions', () => {
    render(
      <ProspectsPresenter
        {...BASE_PROPS}
        activeListId="prospect-callbacks-unknown-list"
        isBatchTextList={false}
      />,
    );

    expect(screen.getByTestId('callbacks-unknown-nav')).toHaveTextContent('Callbacks Unknown');
    expect(screen.getByText('💬 Batch Text')).toBeInTheDocument();
    expect(screen.getByText('📞 Start Dialing')).toBeInTheDocument();
  });

  it('offers the added prospect workflow lists in the sidebar', () => {
    const onSelectList = vi.fn();
    render(<ProspectsPresenter {...BASE_PROPS} activeListId={null} onSelectList={onSelectList} />);

    expect(screen.getByText('🌱 Nurture')).toBeInTheDocument();
    expect(screen.getByText('💬 Texted Back')).toBeInTheDocument();
    expect(screen.getByText('🔁 Call Again')).toBeInTheDocument();
    expect(screen.getByText('📘 Facebook Inbound')).toBeInTheDocument();
    expect(screen.getByText('📘 Facebook: No Answer')).toBeInTheDocument();

    fireEvent.click(screen.getByText('🌱 Nurture'));
    expect(onSelectList).toHaveBeenCalledWith('prospect-nurture-list');
  });

  it('does not render system lists twice under Campaign Lists', () => {
    render(
      <ProspectsPresenter
        {...BASE_PROPS}
        activeListId={null}
        campaignLists={[
          ...BASE_PROPS.campaignLists,
          {
            id: 'prospect-nurture-list',
            name: 'Prospect: Nurture',
            created_at: '2026-01-01T00:00:00Z',
          },
        ]}
      />,
    );

    expect(screen.getAllByText('🌱 Nurture')).toHaveLength(1);
    expect(screen.queryByText('Prospect: Nurture')).not.toBeInTheDocument();
  });

  it('tags campaign lists that have been batch-texted', () => {
    render(
      <ProspectsPresenter
        {...BASE_PROPS}
        activeListId="custom-campaign-list"
        campaignLists={[
          {
            id: 'custom-campaign-list',
            name: 'Nashville Propwire',
            created_at: '2026-01-01T00:00:00Z',
            last_texted_at: '2026-08-20T10:00:00Z',
          },
          {
            id: 'fresh-list',
            name: 'Fresh Import',
            created_at: '2026-01-02T00:00:00Z',
          },
        ]}
      />,
    );

    // Texted list shows the tag in the sidebar; a never-texted list does not.
    expect(screen.getByText('Nashville Propwire')).toBeInTheDocument();
    expect(screen.getByText('Texted')).toBeInTheDocument();
    expect(screen.getByText('Fresh Import')).toBeInTheDocument();
    expect(screen.getAllByText('Texted')).toHaveLength(1);
  });

  it('offers Source Prospects next to Import CSV on the All Prospects view', () => {
    const onOpen = vi.fn();
    render(
      <ProspectsPresenter
        {...BASE_PROPS}
        activeListId={null}
        sourcing={{ ...SOURCING_PROPS, onOpen }}
      />,
    );

    expect(screen.getByText('Import CSV')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('source-prospects-button'));
    expect(onOpen).toHaveBeenCalledTimes(1);
    // The modal is closed until onOpen flips the hook's isOpen flag.
    expect(screen.queryByTestId('source-prospects-modal')).not.toBeInTheDocument();
  });

  it('hides Source Prospects when a campaign list is open', () => {
    render(
      <ProspectsPresenter
        {...BASE_PROPS}
        activeListId="prospect-callbacks-list"
        sourcing={SOURCING_PROPS}
      />,
    );

    expect(screen.queryByTestId('source-prospects-button')).not.toBeInTheDocument();
  });

  it('hides Source Prospects when the sourcing hook is not wired', () => {
    render(<ProspectsPresenter {...BASE_PROPS} activeListId={null} />);

    expect(screen.queryByTestId('source-prospects-button')).not.toBeInTheDocument();
  });

  it('renders the sourcing modal when the hook reports it open', () => {
    render(
      <ProspectsPresenter
        {...BASE_PROPS}
        activeListId={null}
        sourcing={{ ...SOURCING_PROPS, isOpen: true }}
      />,
    );

    expect(screen.getByTestId('source-prospects-modal')).toBeInTheDocument();
    expect(screen.getByTestId('source-start-button')).toBeDisabled();
  });
});

describe('ProspectsPresenter demo mode', () => {
  it('hides Batch Text on lists for the read-only demo account', () => {
    render(
      <ProspectsPresenter
        {...BASE_PROPS}
        activeListId="prospect-callbacks-list"
        isBatchTextList={false}
        isDemo
      />,
    );

    expect(screen.queryByTestId('batch-text-button')).not.toBeInTheDocument();
    // Dialer remains reachable for browsing sample data (calls disabled there).
    expect(screen.getByText('📞 Start Dialing')).toBeInTheDocument();
  });

  it('hides Source Prospects on the All Prospects view for the read-only demo account', () => {
    const { unmount } = render(
      <ProspectsPresenter {...BASE_PROPS} activeListId={null} sourcing={SOURCING_PROPS} isDemo />,
    );
    expect(screen.queryByTestId('source-prospects-button')).not.toBeInTheDocument();
    expect(screen.queryByTestId('source-prospects-modal')).not.toBeInTheDocument();
    unmount();

    render(<ProspectsPresenter {...BASE_PROPS} activeListId={null} sourcing={SOURCING_PROPS} />);
    expect(screen.getByTestId('source-prospects-button')).toBeInTheDocument();
  });
});

describe('ProspectsPresenter prospect search', () => {
  it('renders the debounced search input', () => {
    render(<ProspectsPresenter {...BASE_PROPS} activeListId={null} />);

    expect(screen.getByTestId('prospect-search-input')).toBeInTheDocument();
    expect(
      screen.getByPlaceholderText('🔍 Search prospects by name or address...'),
    ).toBeInTheDocument();
  });

  it('renders matching prospects and selects one on mousedown', () => {
    const onSearchSelectLead = vi.fn();
    const result = {
      id: 'lead-42',
      address: '42 Oak Ave',
      owner_name: 'Jane Doe',
    } as unknown as Lead;

    render(
      <ProspectsPresenter
        {...BASE_PROPS}
        activeListId={null}
        leadResults={[result]}
        showLeadDropdown
        onSearchSelectLead={onSearchSelectLead}
      />,
    );

    const dropdown = screen.getByTestId('prospect-search-dropdown');
    expect(dropdown).toHaveTextContent('42 Oak Ave');
    expect(dropdown).toHaveTextContent('Jane Doe');

    // onMouseDown (not click) is the selection trigger, matching the Agents
    // search: it fires before the input's onBlur closes the dropdown.
    fireEvent.mouseDown(screen.getByText('42 Oak Ave'));
    expect(onSearchSelectLead).toHaveBeenCalledWith(result);
  });
});
