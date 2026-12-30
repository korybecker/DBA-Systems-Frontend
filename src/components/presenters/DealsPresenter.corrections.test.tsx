/**
 * frontend/src/components/presenters/DealsPresenter.corrections.test.tsx
 *
 * Focused frontend regressions for terminal deal editing controls, executed
 * assignment buyer engagement locks, and receipt retry idempotency-key reuse.
 */

import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { DealsPresenter, type DealsPresenterProps } from './DealsPresenter';
import type { DealDetailResponse, DealEngagement, DealRecord } from '../../api/client';

function baseDeal(overrides: Partial<DealRecord> = {}): DealRecord {
  return {
    deal_id: 'd1',
    lead_id: 'lead1',
    organization_id: 'org1',
    deal_exists: true,
    stage: 'closed',
    stage_label: 'Closed',
    transaction_type: 'assignment',
    assignment_buyer_id: 'b1',
    assignment_buyer_name: 'Buyer One',
    acquisition_purchase_price: 100000,
    buyer_assignment_price: 120000,
    expected_assignment_fee: 9000,
    actual_assignment_fee: 9000,
    actual_assignment_costs: 500,
    funds_received: 4000,
    funds_received_at: new Date().toISOString(),
    outstanding_receivables: 5000,
    deal_gross_profit: 8500,
    assignment_signed_at: new Date(Date.now() - 86400000 * 3).toISOString(),
    closed_at: new Date(Date.now() - 86400000 * 2).toISOString(),
    fell_through_at: null,
    fell_through_reason: null,
    closing_coordinator_operator_id: 'tc1',
    closing_coordinator_name: 'Tara Coordinator',
    closing_target_date: null,
    financing_structure: null,
    notes: 'Closed deal notes',
    lead_address: '100 Test St',
    lead_owner_name: 'Owner',
    lead_city: 'Nashville',
    lead_state: 'TN',
    lead_kanban_stage: 'Sent to Buyers',
    contract_signed_at: new Date(Date.now() - 86400000 * 10).toISOString(),
    permissions: {
      can_read: true, can_write: true, can_manage_engagements: true,
      can_sign_assignment: true, can_close: true, can_manage_financials: true,
      can_view_acquisition_price: true, can_view_disposition_financials: true,
      can_view_buyer_details: true, can_correct: true,
    },
    ...overrides,
  };
}

function engagement(overrides: Partial<DealEngagement> = {}): DealEngagement {
  return {
    id: 'e1', deal_id: 'd1', lead_id: 'lead1', buyer_id: 'b1', buyer_name: 'Buyer One',
    buyer_email: 'buyer1@example.test', buyer_phone: null, status: 'selected',
    status_label: 'Selected', channel: 'call', offer_amount: 120000, notes: 'Selected buyer',
    next_follow_up_at: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), closed_at: null,
    ...overrides,
  };
}

function detailFor(deal: DealRecord, engagements: DealEngagement[] = []): DealDetailResponse {
  return {
    lead: {
      id: deal.lead_id, address: deal.lead_address, owner_name: leadOwner(deal),
      city: deal.lead_city, state: deal.lead_state, kanban_stage: deal.lead_kanban_stage,
      offer_price: 10000000, contract_signed_at: deal.contract_signed_at,
    },
    deal,
    permissions: deal.permissions ?? {},
    receipts: [],
    engagements,
    email_replies: [],
    events: [],
    contributions: [],
  };
}

function leadOwner(deal: DealRecord): string | null {
  return deal.lead_owner_name ?? null;
}

function makeProps(detail: DealDetailResponse, overrides: Partial<DealsPresenterProps> = {}): DealsPresenterProps {
  return {
    list: { items: [], total: 0, page: 1, per_page: 25, pages: 1 },
    page: 1,
    setPage: vi.fn(),
    stageFilter: '',
    setStageFilter: vi.fn(),
    selectedLeadId: 'lead1',
    detail,
    buyers: [],
    operators: [{ id: 'tc1', display_name: 'Tara Coordinator' }],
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

describe('Phase 4 deal correction UI regressions', () => {
  it('keeps terminal deal editing behind an authorized audited correction action', async () => {
    const props = makeProps(detailFor(baseDeal()));
    render(<DealsPresenter {...props} />);
    expect(screen.getByText('Correct / reopen deal')).toBeTruthy();
    expect(screen.queryByText('Save deal')).toBeNull();
    fireEvent.click(screen.getByTestId('deal-open-correction'));
    await waitFor(() => expect(screen.getByText('Save audited correction')).toBeTruthy());
    const saveBtn = screen.getByText('Save audited correction').closest('button') as HTMLButtonElement;
    expect(saveBtn.disabled).toBe(true);
    fireEvent.input(screen.getByTestId('deal-correction-reason'), { target: { value: 'Title correction audit' } });
    await waitFor(() => expect(saveBtn.disabled).toBe(false));
  });

  it('hides terminal correction action when the user lacks correction permission', () => {
    const deal = baseDeal({
      permissions: { ...baseDeal().permissions, can_correct: false, can_write: false },
    });
    render(<DealsPresenter {...makeProps(detailFor(deal))} />);
    expect(screen.queryByText('Correct / reopen deal')).toBeNull();
    expect(screen.getByText(/Only a manager or administrator with correction permission/)).toBeTruthy();
  });

  it('locks the authoritative selected buyer engagement after assignment execution', () => {
    const engagements = [
      engagement(),
      engagement({ id: 'e2', buyer_id: 'b2', buyer_name: 'Buyer Two', status: 'interested', status_label: 'Interested' }),
    ];
    render(<DealsPresenter {...makeProps(detailFor(baseDeal(), engagements))} />);
    expect(screen.getAllByText(/Authoritative assignment buyer engagement is locked/).length).toBeGreaterThanOrEqual(1);
    const updateButtons = screen.getAllByText('Update').map((el) => el.closest('button') as HTMLButtonElement);
    expect(updateButtons.some((b) => b.disabled)).toBe(true);
    expect(screen.getByText(/The authoritative selected buyer is locked/)).toBeTruthy();
  });

  it('reuses the same receipt idempotency key on retries and rotates it after success', async () => {
    const deal = baseDeal({
      stage: 'buyer_interest', stage_label: 'Buyer Interest',
      assignment_buyer_id: null, assignment_buyer_name: null,
      assignment_signed_at: null, closed_at: null, actual_assignment_fee: null,
      funds_received: null, outstanding_receivables: null, deal_gross_profit: null,
    });
    const createReceipt = vi.fn()
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(true);
    render(<DealsPresenter {...makeProps(detailFor(deal), { createReceipt })} />);
    const amount = screen.getByTestId('receipt-amount');
    fireEvent.input(amount, { target: { value: '100' } });
    const add = screen.getByTestId('receipt-add-button');
    fireEvent.click(add);
    await waitFor(() => expect(createReceipt).toHaveBeenCalledTimes(1));
    const firstKey = createReceipt.mock.calls[0][0].idempotency_key;
    expect(firstKey).toBeTruthy();
    fireEvent.click(add); // retry after failure: same key reused
    await waitFor(() => expect(createReceipt).toHaveBeenCalledTimes(2));
    expect(createReceipt.mock.calls[1][0].idempotency_key).toBe(firstKey);
    fireEvent.click(add);
    await waitFor(() => expect(createReceipt).toHaveBeenCalledTimes(3));
    expect(createReceipt.mock.calls[2][0].idempotency_key).toBe(firstKey);
    // Success cleared form; fill again and submit => new key generated.
    fireEvent.input(screen.getByTestId('receipt-amount'), { target: { value: '200' } });
    fireEvent.click(screen.getByTestId('receipt-add-button'));
    await waitFor(() => expect(createReceipt).toHaveBeenCalledTimes(4));
    expect(createReceipt.mock.calls[3][0].idempotency_key).not.toBe(firstKey);
  });

  it('locks Phase 5D lifecycle/financial/engagement controls for general deal-write users while allowing note edits', async () => {
    const deal = baseDeal({
      stage: 'buyer_interest',
      stage_label: 'Buyer Interest',
      assignment_buyer_id: null,
      assignment_buyer_name: null,
      assignment_signed_at: null,
      closed_at: null,
      closing_coordinator_operator_id: null,
      closing_coordinator_name: null,
      notes: 'Original note',
      permissions: {
        can_read: true,
        can_write: true,
        phase5d: true,
        can_manage_engagements: false,
        can_sign_assignment: false,
        can_close: false,
        can_manage_financials: false,
        can_view_acquisition_price: true,
        can_view_disposition_financials: true,
        can_view_buyer_details: true,
        can_correct: false,
      },
    });
    const props = makeProps(detailFor(deal));
    render(<DealsPresenter {...props} />);
    expect((screen.getByTestId('deal-stage') as HTMLSelectElement).disabled).toBe(true);
    expect((screen.getByTestId('deal-transaction-type') as HTMLSelectElement).disabled).toBe(true);
    expect((screen.getByTestId('deal-assignment-buyer') as HTMLSelectElement).disabled).toBe(true);
    expect((screen.getByTestId('deal-closing-coordinator') as HTMLSelectElement).disabled).toBe(true);
    expect((screen.getByTestId('deal-buyer-assignment-price') as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByTestId('deal-add-engagement') as HTMLButtonElement).disabled).toBe(true);
    const notes = screen.getByTestId('deal-notes') as HTMLTextAreaElement;
    expect(notes.disabled).toBe(false);
    fireEvent.input(notes, { target: { value: 'Updated general note' } });
    fireEvent.click(screen.getByTestId('deal-save'));
    await waitFor(() => expect(props.saveDeal).toHaveBeenCalled());
    const payload = vi.mocked(props.saveDeal).mock.calls[0][0];
    expect(payload.notes).toBe('Updated general note');
    expect(payload.stage).toBeUndefined();
    expect(payload.transaction_type).toBeUndefined();
    expect(payload.assignment_buyer_id).toBeUndefined();
    expect(payload.closing_coordinator_operator_id).toBeUndefined();
    expect(payload.assignment_signed_at).toBeUndefined();
    expect(payload.buyer_assignment_price).toBeUndefined();
  });
});
