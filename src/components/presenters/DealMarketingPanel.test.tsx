/**
 * frontend/src/components/presenters/DealMarketingPanel.test.tsx
 *
 * Phase 5D.3 focused presenter tests: preparation without approval authority,
 * readiness blockers, invalidated approvals, explicit approval gating, and
 * dispatch failure/uncertain states.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/preact';

const apiMocks = vi.hoisted(() => ({
  apiGetDealMarketingOverview: vi.fn(),
  apiUpdateBuyerDistribution: vi.fn(),
  apiTriggerBlast: vi.fn(),
  apiApproveBlast: vi.fn(),
  apiCancelBlast: vi.fn(),
}));

vi.mock('../../api/client', () => ({
  APIError: class APIError extends Error {
    status: number;
    constructor(message: string, status: number) {
      super(message);
      this.status = status;
    }
  },
  ...apiMocks,
}));

import { DealMarketingPanel } from './DealMarketingPanel';
import { APIError } from '../../api/client';

function overview(overrides: Record<string, unknown> = {}) {
  return {
    lead_id: 'lead-1',
    distribution: {
      id: 'dist-1',
      lead_id: 'lead-1',
      lead_ids: ['lead-1'],
      buyer_asking_price: 150000,
      property_description: 'Great deal',
      additional_terms: null,
      version: 1,
      updated_at: '2026-12-30T10:00:00Z',
      missing_required_fields: [],
      approved_documents: [],
      available_documents: [],
    },
    blast: {
      id: 'blast-1',
      lead_id: 'lead-1',
      status: 'awaiting_approval',
      recipient_count: 2,
      sent_count: 0,
      error: null,
      created_at: '2026-12-30T10:00:00Z',
      started_at: null,
      completed_at: null,
    },
    preview: {
      blast_id: 'blast-1',
      lead_id: 'lead-1',
      lead_addresses: ['123 Main St'],
      status: 'awaiting_approval',
      recipient_count: 2,
      subject: 'Deal',
      html_body: '<p>Deal</p>',
      buyer_asking_price: 150000,
      buyer_asking_price_display: '$150,000',
      selected_attachments: [],
      missing_required_fields: [],
      can_approve: true,
      preview_hash: 'hash-1',
      distribution: null,
      available_documents: [],
      marketing_readiness: { ready: true, blockers: [] },
      marketing_blockers: [],
      approval_invalidated: false,
      approval_invalidated_reason: null,
    },
    permissions: {
      can_prepare: true,
      can_approve: false,
      can_view: true,
      is_disposition_owner: true,
    },
    ...overrides,
  };
}

describe('DealMarketingPanel (Phase 5D.3)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiMocks.apiUpdateBuyerDistribution.mockResolvedValue({});
    apiMocks.apiApproveBlast.mockResolvedValue({});
    apiMocks.apiTriggerBlast.mockResolvedValue({});
    apiMocks.apiCancelBlast.mockResolvedValue({});
  });

  it('allows preparation without approval authority and hides approve', async () => {
    apiMocks.apiGetDealMarketingOverview.mockResolvedValue(overview());
    render(<DealMarketingPanel leadId="lead-1" />);
    await waitFor(() => expect(screen.getByTestId('deal-marketing-panel')).toBeTruthy());
    expect(screen.getByTestId('deal-marketing-preparation')).toBeTruthy();
    expect(screen.queryByTestId('deal-marketing-approve')).toBeNull();
    expect(screen.getByTestId('deal-marketing-approval-required')).toBeTruthy();
    const price = screen.getByTestId('deal-marketing-price') as HTMLInputElement;
    await waitFor(() => expect(price.value).toBe('150000'));
    fireEvent.input(price, { target: { value: '160000' } });
    await waitFor(() => expect(price.value).toBe('160000'));
    fireEvent.click(screen.getByTestId('deal-marketing-save'));
    await waitFor(() => expect(apiMocks.apiUpdateBuyerDistribution).toHaveBeenCalled());
    const [leadId, payload] = apiMocks.apiUpdateBuyerDistribution.mock.calls[0];
    expect(leadId).toBe('lead-1');
    expect(payload.buyer_asking_price).toBe(160000);
  });

  it('shows readiness blockers and blocks approval when stale or invalidated', async () => {
    apiMocks.apiGetDealMarketingOverview.mockResolvedValue(overview({
      permissions: { can_prepare: true, can_approve: true, can_view: true },
      preview: {
        ...overview().preview,
        can_approve: false,
        marketing_readiness: {
          ready: false,
          blockers: [{ code: 'not_released', message: 'Deal is not released to Dispositions.' }],
        },
        marketing_blockers: [
          { code: 'not_released', message: 'Deal is not released to Dispositions.' },
        ],
        approval_invalidated: true,
        approval_invalidated_reason: 'Pricing changed.',
      },
    }));
    render(<DealMarketingPanel leadId="lead-1" />);
    await waitFor(() => expect(screen.getByTestId('deal-marketing-blockers')).toBeTruthy());
    expect(screen.getByText(/not released to Dispositions/)).toBeTruthy();
    expect(screen.getByTestId('deal-marketing-invalidated').textContent).toMatch(/Pricing changed/);
    const approve = screen.getByTestId('deal-marketing-approve') as HTMLButtonElement;
    expect(approve.disabled).toBe(true);
  });

  it('approves with the reviewed preview hash when explicitly authorized', async () => {
    apiMocks.apiGetDealMarketingOverview.mockResolvedValue(overview({
      permissions: { can_prepare: true, can_approve: true, can_view: true },
    }));
    render(<DealMarketingPanel leadId="lead-1" />);
    await waitFor(() => expect(screen.getByTestId('deal-marketing-approve')).toBeTruthy());
    fireEvent.click(screen.getByTestId('deal-marketing-approve'));
    await waitFor(() =>
      expect(apiMocks.apiApproveBlast).toHaveBeenCalledWith('blast-1', 'hash-1'),
    );
  });

  it('surfaces dispatch failure and uncertain in-progress states', async () => {
    apiMocks.apiGetDealMarketingOverview.mockResolvedValue(overview({
      blast: {
        ...overview().blast,
        status: 'failed',
        error: 'Provider timeout',
        sent_count: 1,
        failed_count: 1,
      },
    }));
    const { unmount } = render(<DealMarketingPanel leadId="lead-1" />);
    await waitFor(() => expect(screen.getByTestId('deal-marketing-failed')).toBeTruthy());
    expect(screen.getByTestId('deal-marketing-failed').textContent).toMatch(/Provider timeout/);
    unmount();
    apiMocks.apiGetDealMarketingOverview.mockResolvedValue(overview({
      blast: { ...overview().blast, status: 'in_progress' },
    }));
    render(<DealMarketingPanel leadId="lead-1" />);
    await waitFor(() => expect(screen.getByTestId('deal-marketing-uncertain')).toBeTruthy());
  });

  it('hides when the server denies deal-scoped marketing access', async () => {
    apiMocks.apiGetDealMarketingOverview.mockRejectedValue(new APIError('Forbidden', 403));
    const { container } = render(<DealMarketingPanel leadId="lead-1" />);
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });
});
