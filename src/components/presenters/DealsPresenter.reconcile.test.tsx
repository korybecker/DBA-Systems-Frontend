/**
 * frontend/src/components/presenters/DealsPresenter.reconcile.test.tsx
 *
 * Phase 5E.8 focused regressions: same-record authoritative reconciliation
 * preserves authorized drafts, adopts clean server updates, reconciles
 * successful mutation responses, and drops newly restricted financial/buyer
 * values and drafts on HTTP 200 redacted refreshes.
 */

import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/preact';

vi.mock('./DealWorkflowPanel', () => ({
  DealWorkflowPanel: () => <div data-testid="workflow-mock" />,
}));

import { DealsPresenter, type DealsPresenterProps } from './DealsPresenter';
import type { DealDetailResponse, DealRecord } from '../../api/client';

function baseDeal(overrides: Partial<DealRecord> = {}): DealRecord {
  return {
    deal_id: 'd1',
    lead_id: 'lead1',
    organization_id: 'org1',
    deal_exists: true,
    stage: 'buyer_interest',
    stage_label: 'Buyer Interest',
    transaction_type: 'assignment',
    assignment_buyer_id: 'b1',
    assignment_buyer_name: 'Buyer One',
    acquisition_purchase_price: 100000,
    buyer_assignment_price: 120000,
    expected_assignment_fee: 9000,
    actual_assignment_fee: 9000,
    actual_assignment_costs: 500,
    funds_received: 0,
    funds_received_at: null,
    outstanding_receivables: 9000,
    deal_gross_profit: 8500,
    assignment_signed_at: null,
    closed_at: null,
    fell_through_at: null,
    fell_through_reason: null,
    closing_coordinator_operator_id: null,
    closing_coordinator_name: null,
    closing_target_date: null,
    financing_structure: null,
    notes: 'Original notes',
    lead_address: '100 Test St',
    lead_owner_name: 'Owner',
    lead_city: 'Nashville',
    lead_state: 'TN',
    lead_kanban_stage: 'Sent to Buyers',
    contract_signed_at: null,
    acquisition_price_restricted: false,
    disposition_financials_restricted: false,
    buyer_details_restricted: false,
    ...overrides,
  };
}

function permissions(overrides: Record<string, boolean> = {}) {
  return {
    can_read: true,
    can_write: true,
    can_manage_engagements: true,
    can_sign_assignment: false,
    can_close: false,
    can_manage_financials: true,
    can_view_acquisition_price: true,
    can_view_disposition_financials: true,
    can_view_buyer_details: true,
    can_correct: false,
    phase5d: true,
    ...overrides,
  };
}

function detailFor(
  deal: DealRecord,
  permissionOverrides: Record<string, boolean> = {},
): DealDetailResponse {
  const perms = permissions(permissionOverrides);
  return {
    lead: {
      id: deal.lead_id,
      address: deal.lead_address,
      owner_name: deal.lead_owner_name,
      city: deal.lead_city,
      state: deal.lead_state,
      kanban_stage: deal.lead_kanban_stage,
      offer_price: 10000000,
      contract_signed_at: deal.contract_signed_at,
    },
    deal: { ...deal, permissions: perms },
    permissions: perms,
    receipts: [],
    engagements: [],
    email_replies: [],
    events: [],
    contributions: [],
  };
}

function makeProps(detail: DealDetailResponse, overrides: Partial<DealsPresenterProps> = {}): DealsPresenterProps {
  return {
    list: { items: [], total: 0, page: 1, per_page: 25, pages: 1 },
    page: 1,
    setPage: vi.fn(),
    stageFilter: '',
    setStageFilter: vi.fn(),
    selectedLeadId: detail.lead.id,
    detail,
    buyers: [{
      id: 'b1',
      full_name: 'Buyer One',
      email: null,
      phone: null,
      qualification_status: null,
      purchasing_availability: null,
      relationship_status: null,
    }],
    operators: [{ id: 'op1', display_name: 'Operator One' }],
    isLoading: false,
    detailLoading: false,
    saving: false,
    error: null,
    success: null,
    loadList: vi.fn(async () => {}),
    loadDetail: vi.fn(async () => {}),
    clearDetail: vi.fn(),
    saveDeal: vi.fn(async () => {}),
    addEngagement: vi.fn(async () => {}),
    updateEngagement: vi.fn(async () => {}),
    recordEmailReply: vi.fn(async () => {}),
    createReceipt: vi.fn(async () => true),
    updateReceipt: vi.fn(async () => true),
    voidReceipt: vi.fn(async () => true),
    ...overrides,
  };
}

function controlByLabel(label: string): HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement {
  const labelNode = screen.getByText(label);
  const field = labelNode.closest('.form-control');
  const control = field?.querySelector('input, select, textarea');
  if (!control) throw new Error(`Control not found for label ${label}`);
  return control as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
}

describe('Phase 5E.8 deal form reconciliation', () => {
  it('adopts an external financial update while preserving a draft notes edit and submitting only notes', async () => {
    const first = detailFor(
      baseDeal(),
      { can_manage_financials: false },
    );
    const props = makeProps(first);
    const view = render(<DealsPresenter {...props} />);

    const expectedFee = controlByLabel('Expected assignment fee ($)') as HTMLInputElement;
    expect(expectedFee.value).toBe('9000');
    expect(expectedFee.disabled).toBe(true);

    const notes = screen.getByTestId('deal-notes') as HTMLTextAreaElement;
    fireEvent.input(notes, { target: { value: 'My notes draft' } });

    // Same-record authoritative refresh: external financial update arrives.
    const updated = detailFor(
      baseDeal({ expected_assignment_fee: 12500, actual_assignment_fee: 12500 }),
      { can_manage_financials: false },
    );
    view.rerender(<DealsPresenter {...props} detail={updated} />);

    await waitFor(() => expect(expectedFee.value).toBe('12500'));
    expect(notes.value).toBe('My notes draft');

    fireEvent.click(screen.getByTestId('deal-save'));
    await waitFor(() => expect(props.saveDeal).toHaveBeenCalledTimes(1));
    const payload = vi.mocked(props.saveDeal).mock.calls[0][0];
    expect(payload.notes).toBe('My notes draft');
    expect(payload).not.toHaveProperty('expected_assignment_fee');
    expect(payload).not.toHaveProperty('actual_assignment_fee');
    expect(payload).not.toHaveProperty('acquisition_purchase_price');
    expect(payload).not.toHaveProperty('buyer_assignment_price');
  });

  it('preserves an intentionally edited still-authorized field while adopting clean authoritative updates', async () => {
    const first = detailFor(baseDeal());
    const props = makeProps(first);
    const view = render(<DealsPresenter {...props} />);

    const buyerPrice = screen.getByTestId('deal-buyer-assignment-price') as HTMLInputElement;
    fireEvent.input(buyerPrice, { target: { value: '130000' } });

    const updated = detailFor(baseDeal({
      buyer_assignment_price: 120000,
      expected_assignment_fee: 12500,
      notes: 'Authoritative notes update',
    }));
    view.rerender(<DealsPresenter {...props} detail={updated} />);

    await waitFor(() => expect(controlByLabel('Expected assignment fee ($)').value).toBe('12500'));
    expect(buyerPrice.value).toBe('130000');
    expect((screen.getByTestId('deal-notes') as HTMLTextAreaElement).value).toBe('Authoritative notes update');
  });

  it('reconciles submitted fields with the persisted mutation response', async () => {
    const first = detailFor(
      baseDeal(),
      { can_correct: true },
    );
    const persisted = detailFor(
      baseDeal({
        notes: 'Persisted normalized notes',
        expected_assignment_fee: 13500,
      }),
      { can_correct: true },
    );
    const props = makeProps(first, { saveDeal: vi.fn(async () => persisted) });
    render(<DealsPresenter {...props} />);

    fireEvent.input(screen.getByTestId('deal-correction-reason'), { target: { value: 'Audit correction' } });
    fireEvent.input(screen.getByTestId('deal-notes'), { target: { value: '  submitted notes  ' } });
    fireEvent.click(screen.getByTestId('deal-save'));

    await waitFor(() => expect(props.saveDeal).toHaveBeenCalledTimes(1));
    await waitFor(() => {
      expect((screen.getByTestId('deal-notes') as HTMLTextAreaElement).value).toBe('Persisted normalized notes');
      expect((screen.getByTestId('deal-correction-reason') as HTMLInputElement).value).toBe('');
      expect(controlByLabel('Expected assignment fee ($)').value).toBe('13500');
    });
  });

  it('removes newly restricted financial/buyer values and associated drafts on a 200 redacted response', async () => {
    const first = detailFor(baseDeal());
    const props = makeProps(first);
    const view = render(<DealsPresenter {...props} />);

    fireEvent.input(screen.getByTestId('deal-buyer-assignment-price'), { target: { value: '123000' } });
    fireEvent.input(screen.getByTestId('receipt-amount'), { target: { value: '500' } });
    fireEvent.input(screen.getByTestId('receipt-evidence'), { target: { value: 'receipt draft' } });
    fireEvent.change(controlByLabel('Buyer'), { target: { value: 'b1' } });
    fireEvent.input(controlByLabel('Offer ($)'), { target: { value: '111000' } });
    fireEvent.input(controlByLabel('Engagement notes'), { target: { value: 'engagement draft' } });

    fireEvent.change(controlByLabel('Assignment buyer'), { target: { value: 'b1' } });

    // Partial authorization revocation: deal remains readable, server returns
    // HTTP 200 with redacted financial/buyer values and reduced permissions.
    const revoked = detailFor(
      baseDeal({
        assignment_buyer_id: null,
        assignment_buyer_name: null,
        acquisition_purchase_price: null,
        buyer_assignment_price: null,
        expected_assignment_fee: null,
        actual_assignment_fee: null,
        actual_assignment_costs: null,
        acquisition_price_restricted: true,
        disposition_financials_restricted: true,
        buyer_details_restricted: true,
        notes: 'Server notes after revocation',
      }),
      {
        can_manage_financials: false,
        can_view_disposition_financials: false,
        can_view_buyer_details: false,
        can_manage_engagements: false,
      },
    );
    view.rerender(<DealsPresenter {...props} detail={revoked} />);

    await waitFor(() => {
      expect((screen.getByTestId('deal-buyer-assignment-price') as HTMLInputElement).value).toBe('');
      expect((controlByLabel('Assignment buyer') as HTMLSelectElement).value).toBe('');
      expect((controlByLabel('Acquisition contract price ($)') as HTMLInputElement).value).toBe('');
      expect(screen.getByTestId('deal-buyer-restricted-section')).toBeTruthy();
      expect((screen.getByTestId('deal-notes') as HTMLTextAreaElement).value).toBe('Server notes after revocation');
    });

    // Restoring permissions later must not resurrect the discarded drafts.
    const restored = detailFor(
      baseDeal({
        assignment_buyer_id: null,
        acquisition_purchase_price: null,
        buyer_assignment_price: null,
        expected_assignment_fee: null,
        actual_assignment_fee: null,
        actual_assignment_costs: null,
      }),
    );
    view.rerender(<DealsPresenter {...props} detail={restored} />);
    await waitFor(() => {
      expect((screen.getByTestId('deal-buyer-assignment-price') as HTMLInputElement).value).toBe('');
      expect((screen.getByTestId('receipt-amount') as HTMLInputElement).value).toBe('');
      expect((screen.getByTestId('receipt-evidence') as HTMLInputElement).value).toBe('');
      expect((controlByLabel('Buyer') as HTMLSelectElement).value).toBe('');
      expect((controlByLabel('Offer ($)') as HTMLInputElement).value).toBe('');
      expect((controlByLabel('Engagement notes') as HTMLInputElement).value).toBe('');
    });
  });

  it('still clears drafts on selected-record changes', async () => {
    const first = detailFor(baseDeal());
    const props = makeProps(first);
    const view = render(<DealsPresenter {...props} />);
    fireEvent.input(screen.getByTestId('deal-notes'), { target: { value: 'Draft on lead 1' } });
    fireEvent.input(screen.getByTestId('deal-buyer-assignment-price'), { target: { value: '130000' } });

    const second = detailFor(baseDeal({
      lead_id: 'lead2',
      deal_id: 'd2',
      notes: 'Second lead notes',
      buyer_assignment_price: 140000,
    }));
    view.rerender(<DealsPresenter {...props} selectedLeadId="lead2" detail={second} />);

    await waitFor(() => {
      expect((screen.getByTestId('deal-notes') as HTMLTextAreaElement).value).toBe('Second lead notes');
      expect((screen.getByTestId('deal-buyer-assignment-price') as HTMLInputElement).value).toBe('140000');
    });
  });
});
