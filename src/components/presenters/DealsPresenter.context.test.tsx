/**
 * frontend/src/components/presenters/DealsPresenter.context.test.tsx
 *
 * Phase 5E.6 authorized deal-context presentation: explicit redacted/restricted
 * states, read-only lifecycle for capability-only readers, focus identity
 * forwarding, and mismatch handling without exposing unrelated deal data.
 */

import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/preact';

vi.mock('./DealWorkflowPanel', () => ({
  DealWorkflowPanel: (props: any) => (
    <div
      data-testid="workflow-mock"
      data-marketing={String(props.canViewMarketing)}
      data-focus-task={props.focusTaskId || ''}
      data-focus-handoff={props.focusHandoffId || ''}
    />
  ),
}));

import { DealsPresenter, type DealsPresenterProps } from './DealsPresenter';
import type { DealDetailResponse } from '../../api/client';

function detail(overrides: Record<string, any> = {}): DealDetailResponse {
  const { deal: dealOverrides = {}, permissions: permissionOverrides = {}, ...rest } = overrides;
  const permissions = {
    can_read: true,
    can_write: false,
    can_manage_engagements: false,
    can_sign_assignment: false,
    can_close: false,
    can_manage_financials: false,
    can_view_acquisition_price: false,
    can_view_disposition_financials: false,
    can_view_buyer_details: false,
    can_correct: false,
    phase5d: true,
    can_view_marketing: false,
    ...permissionOverrides,
  };
  return {
    lead: {
      id: 'lead1',
      address: '100 Test St',
      owner_name: 'Owner',
      city: 'Nashville',
      state: 'TN',
      kanban_stage: 'Sent to Buyers',
      offer_price: 10000000,
      contract_signed_at: null,
    },
    deal: {
      deal_id: 'deal1',
      lead_id: 'lead1',
      organization_id: 'org1',
      deal_exists: true,
      stage: 'buyer_interest',
      stage_label: 'Buyer Interest',
      transaction_type: 'assignment',
      assignment_buyer_id: 'b1',
      assignment_buyer_name: null,
      acquisition_purchase_price: null,
      buyer_assignment_price: null,
      expected_assignment_fee: null,
      actual_assignment_fee: null,
      actual_assignment_costs: null,
      funds_received: null,
      funds_received_at: null,
      outstanding_receivables: null,
      deal_gross_profit: null,
      assignment_signed_at: null,
      closed_at: null,
      fell_through_at: null,
      fell_through_reason: null,
      closing_coordinator_operator_id: null,
      closing_coordinator_name: null,
      closing_target_date: null,
      financing_structure: null,
      notes: null,
      lead_address: '100 Test St',
      lead_owner_name: 'Owner',
      lead_city: 'Nashville',
      lead_state: 'TN',
      lead_kanban_stage: 'Sent to Buyers',
      contract_signed_at: null,
      acquisition_price_restricted: true,
      disposition_financials_restricted: true,
      buyer_details_restricted: true,
      permissions,
      ...dealOverrides,
    },
    permissions,
    receipts: [],
    engagements: [],
    email_replies: [],
    events: [],
    contributions: [],
    ...rest,
  } as unknown as DealDetailResponse;
}

function props(overrides: Partial<DealsPresenterProps> = {}): DealsPresenterProps {
  const detailValue = overrides.detail ?? detail();
  return {
    list: { items: [], total: 0, page: 1, per_page: 25, pages: 1 },
    page: 1,
    setPage: vi.fn(),
    stageFilter: '',
    setStageFilter: vi.fn(),
    selectedLeadId: 'lead1',
    detail: detailValue,
    buyers: [],
    operators: [],
    isLoading: false,
    detailLoading: false,
    saving: false,
    error: null,
    success: null,
    loadList: vi.fn(),
    loadDetail: vi.fn(),
    clearDetail: vi.fn(),
    saveDeal: vi.fn(),
    addEngagement: vi.fn(),
    updateEngagement: vi.fn(),
    recordEmailReply: vi.fn(),
    createReceipt: vi.fn(async () => true),
    updateReceipt: vi.fn(async () => true),
    voidReceipt: vi.fn(async () => true),
    ...overrides,
  };
}

describe('DealsPresenter authorized deal context', () => {
  it('makes restricted financial and buyer states explicit and hides unauthorized actions', () => {
    render(<DealsPresenter {...props({ contextMode: true })} />);
    expect(screen.getByTestId('deal-redaction-notice')).toBeInTheDocument();
    expect(screen.getByTestId('deal-acquisition-price-value')).toHaveTextContent('Restricted');
    expect(screen.getByTestId('deal-buyer-assignment-price-summary-value')).toHaveTextContent('Restricted');
    expect(screen.getByTestId('deal-receipts-restricted')).toBeInTheDocument();
    expect(screen.getByTestId('deal-buyer-restricted-section')).toBeInTheDocument();
    expect(screen.getByTestId('deal-readonly-lifecycle')).toBeInTheDocument();
    expect(screen.queryByTestId('deal-stage')).toBeNull();
    expect(screen.queryByTestId('receipt-add-button')).toBeNull();
    expect(screen.queryByTestId('deal-add-engagement')).toBeNull();
    expect(screen.queryByTestId('deal-email-replies-section')).toBeNull();
    expect(screen.getByTestId('workflow-mock').getAttribute('data-marketing')).toBe('false');
  });

  it('forwards authorized marketing visibility and linked task/handoff identity', () => {
    const value = detail({
      permissions: {
        can_write: true,
        can_view_marketing: true,
        can_view_buyer_details: true,
        can_view_disposition_financials: true,
        can_manage_engagements: true,
      },
      deal: {
        buyer_details_restricted: false,
        disposition_financials_restricted: false,
        acquisition_price_restricted: false,
        assignment_buyer_name: 'Buyer One',
      },
    });
    render(
      <DealsPresenter
        {...props({
          contextMode: true,
          detail: value,
          focusTaskId: 'task-1',
          focusHandoffId: 'handoff-1',
        })}
      />,
    );
    expect(screen.getByTestId('workflow-mock').getAttribute('data-marketing')).toBe('true');
    expect(screen.getByTestId('workflow-mock').getAttribute('data-focus-task')).toBe('task-1');
    expect(screen.getByTestId('workflow-mock').getAttribute('data-focus-handoff')).toBe('handoff-1');
    expect(screen.getByTestId('deal-receipts-section')).toBeInTheDocument();
    expect(screen.getByTestId('deal-buyer-engagement-section')).toBeInTheDocument();
    expect(screen.queryByTestId('deal-readonly-lifecycle')).toBeNull();
  });

  it('makes a linked deal mismatch explicit instead of rendering another deal', () => {
    render(
      <DealsPresenter
        {...props({ contextMode: true, focusDealId: 'different-deal' })}
      />,
    );
    expect(screen.getByTestId('deal-context-mismatch')).toBeInTheDocument();
    expect(screen.queryByTestId('workflow-mock')).toBeNull();
    expect(screen.queryByTestId('deal-receipts-section')).toBeNull();
  });
});
