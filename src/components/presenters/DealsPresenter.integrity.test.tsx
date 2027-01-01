/**
 * frontend/src/components/presenters/DealsPresenter.integrity.test.tsx
 *
 * Phase 5F.2 integrity regressions: late mutation responses never reconcile
 * into another deal or clear its drafts/ownership; authorization-revocation
 * cleanup is preserved; and updates construct dirty-field-only payloads from
 * intentionally changed, currently authorized fields.
 */

import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/preact';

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
    saveDeal: vi.fn(async () => undefined),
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

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function nonexistentDetail(permissionOverrides: Record<string, boolean> = {}): DealDetailResponse {
  const deal = baseDeal({
    deal_id: null,
    lead_id: 'lead-new',
    deal_exists: false,
    stage: 'not_started',
    stage_label: 'Not Started',
    transaction_type: 'assignment',
    assignment_buyer_id: null,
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
  });
  return detailFor(deal, permissionOverrides);
}

describe('Phase 5F.2 deal mutation and dirty-field integrity', () => {
  it('never reconciles a late A response into deal B or clears B’s drafts and pending submission', async () => {
    const saveA = deferred<any>();
    const saveB = deferred<any>();
    const saveDeal = vi.fn()
      .mockImplementationOnce(() => saveA.promise)
      .mockImplementationOnce(() => saveB.promise);
    const firstDetail = detailFor(baseDeal());
    const props = makeProps(firstDetail, { saveDeal });
    const view = render(<DealsPresenter {...props} />);

    fireEvent.input(screen.getByTestId('deal-notes'), { target: { value: 'A draft' } });
    fireEvent.click(screen.getByTestId('deal-save'));
    await waitFor(() => expect(saveDeal).toHaveBeenCalledTimes(1));

    const secondDetail = detailFor(baseDeal({
      lead_id: 'lead2',
      deal_id: 'd2',
      notes: 'B notes',
      expected_assignment_fee: 9000,
      acquisition_purchase_price: 110000,
    }));
    view.rerender(<DealsPresenter {...props} selectedLeadId="lead2" detail={secondDetail} />);
    await waitFor(() => expect((screen.getByTestId('deal-notes') as HTMLTextAreaElement).value).toBe('B notes'));

    fireEvent.input(screen.getByTestId('deal-notes'), { target: { value: 'B draft' } });
    fireEvent.click(screen.getByTestId('deal-save'));
    await waitFor(() => expect(saveDeal).toHaveBeenCalledTimes(2));

    const persistedA = detailFor(baseDeal({
      notes: 'A persisted',
      expected_assignment_fee: 77777,
      acquisition_purchase_price: 444444,
    }));
    await act(async () => { saveA.resolve(persistedA); await saveA.promise; });
    await waitFor(() => expect((screen.getByTestId('deal-notes') as HTMLTextAreaElement).value).toBe('B draft'));
    expect(controlByLabel('Expected assignment fee ($)').value).toBe('9000');
    expect(controlByLabel('Acquisition contract price ($)').value).toBe('110000');

    const persistedB = detailFor(baseDeal({
      lead_id: 'lead2',
      deal_id: 'd2',
      notes: 'B persisted',
      expected_assignment_fee: 9500,
      acquisition_purchase_price: 110000,
    }));
    await act(async () => { saveB.resolve(persistedB); await saveB.promise; });
    await waitFor(() => expect((screen.getByTestId('deal-notes') as HTMLTextAreaElement).value).toBe('B persisted'));
    expect(controlByLabel('Expected assignment fee ($)').value).toBe('9500');
  });

  it('preserves authorization-revocation cleanup when a persisted response resolves after redaction', async () => {
    const pending = deferred<any>();
    const initial = detailFor(baseDeal(), { can_correct: false });
    const props = makeProps(initial, { saveDeal: vi.fn(() => pending.promise) });
    const view = render(<DealsPresenter {...props} />);

    fireEvent.input(screen.getByTestId('deal-buyer-assignment-price'), { target: { value: '130000' } });
    fireEvent.input(screen.getByTestId('deal-notes'), { target: { value: 'Pending edit' } });
    fireEvent.click(screen.getByTestId('deal-save'));
    await waitFor(() => expect(props.saveDeal).toHaveBeenCalledTimes(1));

    const revoked = detailFor(
      baseDeal({
        assignment_buyer_id: null,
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
        can_view_acquisition_price: false,
        can_view_disposition_financials: false,
        can_view_buyer_details: false,
        can_manage_engagements: false,
      },
    );
    view.rerender(<DealsPresenter {...props} detail={revoked} />);
    await waitFor(() => {
      expect((screen.getByTestId('deal-buyer-assignment-price') as HTMLInputElement).value).toBe('');
      expect((controlByLabel('Acquisition contract price ($)') as HTMLInputElement).value).toBe('');
      expect((controlByLabel('Assignment buyer') as HTMLSelectElement).value).toBe('');
    });

    const stalePersisted = detailFor(baseDeal({
      buyer_assignment_price: 130000,
      notes: 'Pending edit',
    }));
    await act(async () => { pending.resolve(stalePersisted); await pending.promise; });
    await waitFor(() => {
      expect((screen.getByTestId('deal-buyer-assignment-price') as HTMLInputElement).value).toBe('');
      expect((controlByLabel('Acquisition contract price ($)') as HTMLInputElement).value).toBe('');
      expect((controlByLabel('Assignment buyer') as HTMLSelectElement).value).toBe('');
    });
  });

  it('submits only the changed notes field for a legacy (non-Phase-5D) deal', async () => {
    const initial = detailFor(baseDeal(), { phase5d: false });
    const props = makeProps(initial);
    render(<DealsPresenter {...props} />);

    fireEvent.input(screen.getByTestId('deal-notes'), { target: { value: 'Only notes changed' } });
    fireEvent.click(screen.getByTestId('deal-save'));
    await waitFor(() => expect(props.saveDeal).toHaveBeenCalledTimes(1));

    const payload = vi.mocked(props.saveDeal).mock.calls[0][0];
    expect(payload).toEqual({ notes: 'Only notes changed' });
    expect(payload).not.toHaveProperty('stage');
    expect(payload).not.toHaveProperty('transaction_type');
    expect(payload).not.toHaveProperty('assignment_buyer_id');
    expect(payload).not.toHaveProperty('acquisition_purchase_price');
    expect(payload).not.toHaveProperty('buyer_assignment_price');
    expect(payload).not.toHaveProperty('expected_assignment_fee');
    expect(payload).not.toHaveProperty('actual_assignment_fee');
    expect(payload).not.toHaveProperty('actual_assignment_costs');
    expect(payload).not.toHaveProperty('financing_structure');
  });

  it('preserves explicit clearing, zero values and legitimate date changes while omitting untouched fields', async () => {
    const initial = detailFor(baseDeal({
      notes: 'Original notes',
      buyer_assignment_price: 120000,
    }));
    const props = makeProps(initial);
    render(<DealsPresenter {...props} />);

    fireEvent.input(screen.getByTestId('deal-notes'), { target: { value: '' } });
    fireEvent.input(screen.getByTestId('deal-buyer-assignment-price'), { target: { value: '0' } });
    fireEvent.input(controlByLabel('Closing target date'), { target: { value: '2027-02-01' } });
    fireEvent.click(screen.getByTestId('deal-save'));
    await waitFor(() => expect(props.saveDeal).toHaveBeenCalledTimes(1));

    const payload = vi.mocked(props.saveDeal).mock.calls[0][0];
    expect(payload).toEqual({
      notes: null,
      buyer_assignment_price: 0,
      closing_target_date: '2027-02-01',
    });
    expect(payload).not.toHaveProperty('stage');
    expect(payload).not.toHaveProperty('transaction_type');
    expect(payload).not.toHaveProperty('assignment_buyer_id');
    expect(payload).not.toHaveProperty('acquisition_purchase_price');
    expect(payload).not.toHaveProperty('expected_assignment_fee');
    expect(payload).not.toHaveProperty('actual_assignment_fee');
    expect(payload).not.toHaveProperty('actual_assignment_costs');
    expect(payload).not.toHaveProperty('closing_coordinator_operator_id');
    expect(payload).not.toHaveProperty('financing_structure');
  });

  it('reconciles the persisted response while preserving edits made while the mutation was pending', async () => {
    const pending = deferred<any>();
    const initial = detailFor(baseDeal());
    const props = makeProps(initial, { saveDeal: vi.fn(() => pending.promise) });
    render(<DealsPresenter {...props} />);

    fireEvent.input(screen.getByTestId('deal-notes'), { target: { value: 'Submitted notes' } });
    fireEvent.click(screen.getByTestId('deal-save'));
    await waitFor(() => expect(props.saveDeal).toHaveBeenCalledTimes(1));

    fireEvent.input(screen.getByTestId('deal-notes'), { target: { value: 'Edited while pending' } });
    fireEvent.input(controlByLabel('Closing target date'), { target: { value: '2027-03-03' } });

    const persisted = detailFor(baseDeal({
      notes: 'Persisted notes',
      expected_assignment_fee: 12345,
    }));
    await act(async () => { pending.resolve(persisted); await pending.promise; });

    await waitFor(() => {
      expect((screen.getByTestId('deal-notes') as HTMLTextAreaElement).value).toBe('Edited while pending');
      expect(controlByLabel('Closing target date').value).toBe('2027-03-03');
      expect(controlByLabel('Expected assignment fee ($)').value).toBe('12345');
    });
  });
});

describe('Phase 5F.2 deal creation and granular save authorization', () => {
  it('creates a deal with the authorized default stage when Start deal tracking is clicked', async () => {
    const detail = nonexistentDetail();
    const props = makeProps(detail);
    render(<DealsPresenter {...props} />);

    const save = screen.getByTestId('deal-save');
    expect(save.textContent).toContain('Start deal tracking');
    fireEvent.click(save);
    await waitFor(() => expect(props.saveDeal).toHaveBeenCalledTimes(1));

    const payload = vi.mocked(props.saveDeal).mock.calls[0][0];
    expect(payload).toEqual({ stage: 'buyer_interest' });
  });

  it('creates a deal with only authorized edited creation fields', async () => {
    const detail = nonexistentDetail();
    const props = makeProps(detail);
    render(<DealsPresenter {...props} />);

    fireEvent.change(screen.getByTestId('deal-transaction-type'), { target: { value: 'double_close' } });
    fireEvent.input(screen.getByTestId('deal-buyer-assignment-price'), { target: { value: '135000' } });
    fireEvent.input(screen.getByTestId('deal-notes'), { target: { value: 'Create with notes' } });
    fireEvent.click(screen.getByTestId('deal-save'));
    await waitFor(() => expect(props.saveDeal).toHaveBeenCalledTimes(1));

    const payload = vi.mocked(props.saveDeal).mock.calls[0][0];
    expect(payload).toEqual({
      stage: 'buyer_interest',
      transaction_type: 'double_close',
      buyer_assignment_price: 135000,
      notes: 'Create with notes',
    });
  });

  it('does not create a deal without write permission', async () => {
    const props = makeProps(nonexistentDetail({ can_write: false }));
    render(<DealsPresenter {...props} />);

    const save = screen.getByTestId('deal-save') as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.click(save);
    await waitFor(() => expect(props.saveDeal).not.toHaveBeenCalled());
  });

  it('does not submit a no-op update for an existing deal', async () => {
    const props = makeProps(detailFor(baseDeal()));
    render(<DealsPresenter {...props} />);

    fireEvent.click(screen.getByTestId('deal-save'));
    await waitFor(() => expect(props.saveDeal).not.toHaveBeenCalled());
    expect(screen.queryByText(/requires Phase 5D disposition management permission/)).toBeNull();
  });

  it('allows closing-only employees to perform authorized closing transitions', async () => {
    const detail = detailFor(
      baseDeal({
        stage: 'assignment_signed',
        stage_label: 'Assignment Signed',
        assignment_signed_at: new Date(Date.now() - 86400000).toISOString(),
        closed_at: null,
      }),
      {
        can_manage_engagements: false,
        can_close: true,
        can_correct: false,
      },
    );
    const props = makeProps(detail);
    render(<DealsPresenter {...props} />);

    const stage = screen.getByTestId('deal-stage') as HTMLSelectElement;
    const options = Array.from(stage.options).map((option) => option.value);
    expect(options).toEqual(expect.arrayContaining(['pending_closing', 'closed', 'fell_through']));
    fireEvent.change(stage, { target: { value: 'pending_closing' } });
    fireEvent.click(screen.getByTestId('deal-save'));
    await waitFor(() => expect(props.saveDeal).toHaveBeenCalledTimes(1));

    expect(vi.mocked(props.saveDeal).mock.calls[0][0]).toEqual({ stage: 'pending_closing' });
    expect(
      screen.queryByText('Advancing or changing disposition stages requires Phase 5D disposition management permission.'),
    ).toBeNull();
  });

  it('allows buyer-restricted employees to submit legitimate unrelated updates', async () => {
    const detail = detailFor(
      baseDeal({
        stage: 'pending_closing',
        stage_label: 'Pending Closing',
        assignment_buyer_id: null,
        assignment_buyer_name: null,
        buyer_details_restricted: true,
        notes: 'Original notes',
      }),
      {
        can_view_buyer_details: false,
        can_manage_engagements: false,
        can_close: false,
        can_correct: false,
        can_manage_financials: false,
      },
    );
    const props = makeProps(detail);
    render(<DealsPresenter {...props} />);

    fireEvent.input(screen.getByTestId('deal-notes'), { target: { value: 'Restricted buyer note update' } });
    fireEvent.click(screen.getByTestId('deal-save'));
    await waitFor(() => expect(props.saveDeal).toHaveBeenCalledTimes(1));

    expect(vi.mocked(props.saveDeal).mock.calls[0][0]).toEqual({
      notes: 'Restricted buyer note update',
    });
    expect(screen.queryByText(/Select the assignment buyer/)).toBeNull();
  });

  it('still blocks closing-stage updates when a genuinely missing buyer is visible', async () => {
    const detail = detailFor(
      baseDeal({
        stage: 'pending_closing',
        stage_label: 'Pending Closing',
        assignment_buyer_id: null,
        assignment_buyer_name: null,
        buyer_details_restricted: false,
        notes: 'Original notes',
      }),
      {
        can_view_buyer_details: true,
        can_manage_engagements: true,
        can_close: true,
      },
    );
    const props = makeProps(detail);
    render(<DealsPresenter {...props} />);

    fireEvent.input(screen.getByTestId('deal-notes'), { target: { value: 'Should not save' } });
    fireEvent.click(screen.getByTestId('deal-save'));
    await waitFor(() =>
      expect(screen.getByText(/Select the assignment buyer before signing the assignment or closing\./)).toBeTruthy(),
    );
    expect(props.saveDeal).not.toHaveBeenCalled();
  });

  it('allows financial-only employees to save only changed financial fields', async () => {
    const detail = detailFor(baseDeal(), {
      can_manage_engagements: false,
      can_close: false,
      can_correct: false,
      can_manage_financials: true,
    });
    const props = makeProps(detail);
    render(<DealsPresenter {...props} />);

    expect((screen.getByTestId('deal-stage') as HTMLSelectElement).disabled).toBe(true);
    fireEvent.input(screen.getByTestId('deal-buyer-assignment-price'), { target: { value: '135000' } });
    fireEvent.click(screen.getByTestId('deal-save'));
    await waitFor(() => expect(props.saveDeal).toHaveBeenCalledTimes(1));

    expect(vi.mocked(props.saveDeal).mock.calls[0][0]).toEqual({
      buyer_assignment_price: 135000,
    });
  });

  it('includes explicitly selected contribution attribution in sparse updates', async () => {
    const detail = detailFor(baseDeal(), {
      can_manage_engagements: false,
      can_close: false,
      can_correct: false,
      can_manage_financials: false,
    });
    const props = makeProps(detail);
    render(<DealsPresenter {...props} />);

    fireEvent.change(controlByLabel('Performed by (contribution credit)'), { target: { value: 'op1' } });
    fireEvent.input(screen.getByTestId('deal-notes'), { target: { value: 'Contribution note' } });
    fireEvent.click(screen.getByTestId('deal-save'));
    await waitFor(() => expect(props.saveDeal).toHaveBeenCalledTimes(1));

    expect(vi.mocked(props.saveDeal).mock.calls[0][0]).toEqual({
      performed_by_operator_id: 'op1',
      notes: 'Contribution note',
    });
  });

  it('allows disposition-authorized employees to advance active disposition stages', async () => {
    const detail = detailFor(
      baseDeal({
        stage: 'buyer_interest',
        stage_label: 'Buyer Interest',
        assignment_buyer_id: null,
        assignment_buyer_name: null,
        assignment_signed_at: null,
        closed_at: null,
      }),
      {
        can_manage_engagements: true,
        can_close: false,
        can_correct: false,
        can_manage_financials: false,
      },
    );
    const props = makeProps(detail);
    render(<DealsPresenter {...props} />);

    const stage = screen.getByTestId('deal-stage') as HTMLSelectElement;
    const options = Array.from(stage.options).map((option) => option.value);
    expect(options).toEqual(expect.arrayContaining(['negotiating', 'assignment_pending']));
    expect(options).not.toContain('pending_closing');
    fireEvent.change(stage, { target: { value: 'negotiating' } });
    fireEvent.click(screen.getByTestId('deal-save'));
    await waitFor(() => expect(props.saveDeal).toHaveBeenCalledTimes(1));

    expect(vi.mocked(props.saveDeal).mock.calls[0][0]).toEqual({ stage: 'negotiating' });
  });

  it('allows correction-authorized employees to reopen terminal deals with an audited reason', async () => {
    const detail = detailFor(
      baseDeal({
        stage: 'closed',
        stage_label: 'Closed',
        assignment_signed_at: new Date(Date.now() - 86400000 * 3).toISOString(),
        closed_at: new Date(Date.now() - 86400000 * 2).toISOString(),
      }),
      {
        can_manage_engagements: false,
        can_close: false,
        can_correct: true,
        can_manage_financials: false,
      },
    );
    const props = makeProps(detail);
    render(<DealsPresenter {...props} />);

    fireEvent.click(screen.getByTestId('deal-open-correction'));
    await waitFor(() => expect(screen.getByTestId('deal-correction-reason')).toBeTruthy());
    fireEvent.input(screen.getByTestId('deal-correction-reason'), { target: { value: 'Reopen audit reason' } });
    fireEvent.change(screen.getByTestId('deal-stage'), { target: { value: 'buyer_interest' } });
    fireEvent.click(screen.getByTestId('deal-save'));
    await waitFor(() => expect(props.saveDeal).toHaveBeenCalledTimes(1));

    expect(vi.mocked(props.saveDeal).mock.calls[0][0]).toEqual({
      stage: 'buyer_interest',
      correction_reason: 'Reopen audit reason',
    });
  });
});
