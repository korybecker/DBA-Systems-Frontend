/**
 * frontend/src/components/presenters/BuyersPresenter.test.tsx
 *
 * Buyers page enhancements: the table drops the Added/Type columns, gains the
 * search + filter toolbar and a details modal, and renders a Facebook source
 * buyer as a profile link.
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/preact';

import { BuyersPresenter } from './BuyersPresenter';
import type { UseBuyersResult } from '../../hooks/useBuyers';
import type { Buyer } from '../../lib/types';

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
    markets: [{ id: 'm-1', city: 'Nashville', state: 'TN' }],
    created_at: '2026-01-01T00:00:00+00:00',
    updated_at: '2026-01-01T00:00:00+00:00',
    ...overrides,
  };
}

function makeProps(overrides: Partial<UseBuyersResult> = {}): UseBuyersResult {
  return {
    buyers: [makeBuyer()],
    total: 1,
    page: 1,
    pages: 1,
    isLoading: false,
    error: null,
    goToPage: vi.fn(),
    search: '',
    setSearch: vi.fn(),
    typeFilter: 'all',
    setTypeFilter: vi.fn(),
    sourceFilter: 'all',
    setSourceFilter: vi.fn(),
    marketFilter: null,
    setMarketFilter: vi.fn(),
    hasActiveFilters: false,
    clearFilters: vi.fn(),
    isDetailsOpen: false,
    detailsBuyer: null,
    openDetailsModal: vi.fn(),
    closeDetailsModal: vi.fn(),
    editFromDetails: vi.fn(),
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
    approvingBlastId: null,
    cancelBlast: vi.fn(),
    cancellingBlastId: null,
    blastNotice: null,
    blastActionError: null,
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
  it('drops the Added and Type columns from the buyer table', () => {
    render(<BuyersPresenter {...makeProps()} />);

    expect(screen.queryByText('Added')).toBeNull();
    // The exact header is gone; the filter label reads "Type:".
    expect(screen.queryByText('Type')).toBeNull();
    expect(screen.getByText('Markets')).toBeInTheDocument();
    expect(screen.getByTestId('buyer-search-input')).toBeInTheDocument();
    expect(screen.getByTestId('buyer-type-filter')).toBeInTheDocument();
    expect(screen.getByTestId('buyer-source-filter')).toBeInTheDocument();
    expect(screen.getByTestId('buyer-market-filter')).toBeInTheDocument();
  });

  it('reports search input changes', () => {
    const props = makeProps();
    render(<BuyersPresenter {...props} />);

    fireEvent.input(screen.getByTestId('buyer-search-input'), {
      target: { value: 'jane' },
    });
    expect(props.setSearch).toHaveBeenCalledWith('jane');
  });

  it('opens the details modal with full info and an Edit action', () => {
    const props = makeProps({
      isDetailsOpen: true,
      detailsBuyer: makeBuyer(),
    });
    render(<BuyersPresenter {...props} />);

    const modal = within(screen.getByTestId('buyer-details-modal'));
    expect(modal.getByText('555-0100')).toBeInTheDocument();
    expect(modal.getByText('jane@example.com')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('buyer-details-edit-button'));
    expect(props.editFromDetails).toHaveBeenCalled();
  });

  it('renders a Facebook source buyer as a profile link', () => {
    const buyer = makeBuyer({
      source: 'facebook',
      facebook_url: 'https://facebook.com/jane.buyer',
    });
    render(<BuyersPresenter {...makeProps({ buyers: [buyer] })} />);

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
    const props = makeProps({ blasts: [queued] });
    render(<BuyersPresenter {...props} />);

    const approve = screen.getByRole('button', { name: /Approve/i });
    expect(approve).toBeDisabled();
    expect(screen.getByText(/no buyers matched/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Requeue/i })).toBeNull();
  });
});
