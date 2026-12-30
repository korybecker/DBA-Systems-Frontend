/**
 * frontend/src/components/presenters/DealAssignmentLifecyclePanel.test.tsx
 *
 * Phase 5D.4 focused presenter tests: selected buyer/terms context, missing
 * template blocker, preview, explicit permission-gated dispatch, uncertain
 * dispatch state, external execution recording, failed-assignment vs
 * acquisition preservation messaging, renewed marketing action, and
 * non-assignment transaction compatibility.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/preact';

const apiMocks = vi.hoisted(() => ({
  apiGetDealAssignmentOverview: vi.fn(),
  apiPreviewDealAssignment: vi.fn(),
  apiDispatchDealAssignment: vi.fn(),
  apiRecordExternalDealAssignment: vi.fn(),
  apiRecordDealAgreementExecution: vi.fn(),
  apiStallDeal: vi.fn(),
  apiRecordDealBuyerOutcome: vi.fn(),
  apiRecordDealAssignmentFailed: vi.fn(),
  apiRecordDealClosingOutcome: vi.fn(),
  apiRenewDealMarketing: vi.fn(),
  apiRegisterDealAssignmentTemplate: vi.fn(),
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

import { DealAssignmentLifecyclePanel } from './DealAssignmentLifecyclePanel';
import { APIError } from '../../api/client';

function makeOverview(overrides: Record<string, any> = {}) {
  return {
    deal_id: 'deal-1',
    lead_id: 'lead-1',
    organization_id: 'org-1',
    address: '123 Main St',
    stage: 'assignment_pending',
    transaction_type: 'assignment',
    is_assignment_transaction: true,
    acquisition_contract_executed: true,
    acquisition_contract_valid: true,
    contract_evidence: {},
    selected_buyer: {
      id: 'buyer-1',
      name: 'Buyer One',
      email: 'buyer1@example.test',
      engagement_id: 'eng-1',
      engagement_status: 'selected',
      next_follow_up_at: null,
    },
    selected_buyer_id: 'buyer-1',
    buyer_assignment_price_cents: 15000000,
    buyer_assignment_price: '$150,000.00',
    acquisition_purchase_price_cents: 10000000,
    acquisition_purchase_price: '$100,000.00',
    expected_assignment_fee_cents: 5000000,
    closing_target_date: null,
    assignment_signed_at: null,
    assignment_execution_evidence: { type: null, document_id: null, reference: null, recorded_by_operator_id: null, recorded_at: null },
    template: { id: 'tpl-1', name: 'Company Assignment Agreement', version: 1, is_active: true, signatory_name: 'Jordan Signatory', signatory_email: 'signatory@example.test', approved_by_operator_id: 'op-admin', approved_at: '2026-12-30T10:00:00Z', notes: null, created_at: '2026-12-30T10:00:00Z', updated_at: '2026-12-30T10:00:00Z' },
    missing_template: false,
    missing_template_message: 'No approved company assignment agreement template is registered.',
    preview_blockers: [],
    warnings: [],
    agreements: [],
    engagements: [
      { id: 'eng-1', buyer_id: 'buyer-1', buyer_name: 'Buyer One', buyer_email: 'buyer1@example.test', status: 'selected', status_reason: null, offer_amount_cents: 15000000, notes: null, next_follow_up_at: null, created_at: '2026-12-30T10:00:00Z', updated_at: '2026-12-30T10:00:00Z', is_selected: true },
    ],
    marketing_cycles: [],
    active_marketing_cycle: null,
    active_marketing_cycle_number: null,
    marketing_renewal_count: 0,
    lifecycle: {
      stalled_at: null, stalled_reason: null, stalled_follow_up_at: null, stalled_by_operator_id: null,
      assignment_failed_at: null, assignment_failure_reason: null, assignment_failed_by_operator_id: null,
      closing_failed_at: null, closing_failure_reason: null, closing_delayed_at: null, closing_delay_reason: null,
      reopened_at: null, reopened_by_operator_id: null, reopen_reason: null,
      ready_for_dispositions_at: '2026-12-30T10:00:00Z', ready_for_marketing_at: null,
      fell_through_at: null, fell_through_reason: null, closed_at: null,
    },
    history: [],
    permissions: {
      can_preview: true, can_dispatch: true, can_dispatch_capability: true,
      can_record_execution: true, can_record_external: true,
      can_stall: true, can_fail_assignment: true, can_fail_closing: true,
      can_renew_marketing: true, can_manage_templates: false,
    },
    ...overrides,
  };
}

const PREVIEW = {
  deal_id: 'deal-1',
  lead_id: 'lead-1',
  address: '123 Main St',
  transaction_type: 'assignment',
  stage: 'assignment_pending',
  buyer: { id: 'buyer-1', name: 'Buyer One', email: 'buyer1@example.test', engagement_id: 'eng-1', engagement_status: 'selected' },
  template: { id: 'tpl-1', name: 'Company Assignment Agreement', version: 1, is_active: true, signatory_name: 'Jordan Signatory', signatory_email: 'signatory@example.test', approved_by_operator_id: null, approved_at: null, notes: null, created_at: '', updated_at: '' },
  missing_template_message: 'No approved template.',
  rendered_html: '<p>Property: 123 Main St</p><p>Assignee: Buyer One</p><p>Price: $150,000.00</p>',
  payload: {},
  payload_hash: 'hash-1',
  blockers: [],
  warnings: [],
  ready_to_dispatch: true,
};

describe('DealAssignmentLifecyclePanel (Phase 5D.4)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiMocks.apiGetDealAssignmentOverview.mockResolvedValue(makeOverview());
    apiMocks.apiPreviewDealAssignment.mockResolvedValue(PREVIEW);
    apiMocks.apiDispatchDealAssignment.mockResolvedValue({ agreement: { id: 'agr-1', status: 'dispatched', buyer_id: 'buyer-1', source_type: 'generated', created_at: '2026-12-30T10:00:00Z' }, already_dispatched: false, mock: true });
    apiMocks.apiRecordExternalDealAssignment.mockResolvedValue({ agreement: { id: 'agr-2' }, already_recorded: false, deal_stage: 'assignment_signed' });
    apiMocks.apiRecordDealAssignmentFailed.mockResolvedValue(makeOverview());
    apiMocks.apiRenewDealMarketing.mockResolvedValue(makeOverview());
  });

  it('shows selected buyer/terms, previews, and requires explicit authorization before dispatch', async () => {
    render(<DealAssignmentLifecyclePanel dealId="deal-1" />);
    await waitFor(() => expect(screen.getByTestId('assignment-selected-buyer')).toBeTruthy());
    expect(screen.getAllByText('Buyer One').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/\$150,000\.00/).length).toBeGreaterThan(0);
    expect(screen.getByTestId('assignment-template-status').textContent).toContain('Version 1');

    fireEvent.click(screen.getByTestId('assignment-preview-btn'));
    await waitFor(() => expect(screen.getByTestId('assignment-preview-content')).toBeTruthy());
    expect(screen.getByTestId('assignment-preview-content').textContent).toContain('123 Main St');

    const dispatchBtn = screen.getByTestId('assignment-dispatch-btn') as HTMLButtonElement;
    expect(dispatchBtn.disabled).toBe(true);
    fireEvent.click(screen.getByTestId('assignment-authorize-dispatch'));
    expect((screen.getByTestId('assignment-dispatch-btn') as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByTestId('assignment-dispatch-btn'));
    await waitFor(() => expect(apiMocks.apiDispatchDealAssignment).toHaveBeenCalled());
    const [dealId, payload, idem] = apiMocks.apiDispatchDealAssignment.mock.calls[0];
    expect(dealId).toBe('deal-1');
    expect(payload.buyer_id).toBe('buyer-1');
    expect(idem).toBe('assignment-dispatch:deal-1:hash-1');
  });

  it('surfaces uncertain dispatch without pretending execution', async () => {
    apiMocks.apiDispatchDealAssignment.mockRejectedValue(
      new APIError('The assignment agreement dispatch outcome is uncertain. Reconcile before retrying.', 409),
    );
    render(<DealAssignmentLifecyclePanel dealId="deal-1" />);
    await waitFor(() => expect(screen.getByTestId('assignment-preview-btn')).toBeTruthy());
    fireEvent.click(screen.getByTestId('assignment-preview-btn'));
    await waitFor(() => expect(screen.getByTestId('assignment-authorize-dispatch')).toBeTruthy());
    fireEvent.click(screen.getByTestId('assignment-authorize-dispatch'));
    fireEvent.click(screen.getByTestId('assignment-dispatch-btn'));
    await waitFor(() => expect(screen.getByTestId('assignment-dispatch-uncertain')).toBeTruthy());
  });

  it('shows missing-template blocker and blocks dispatch controls', async () => {
    apiMocks.apiGetDealAssignmentOverview.mockResolvedValue(makeOverview({
      template: null,
      missing_template: true,
      preview_blockers: [{ code: 'missing_template', message: 'No approved company assignment agreement template is registered.' }],
      permissions: { ...makeOverview().permissions, can_dispatch: false, can_manage_templates: true },
    }));
    render(<DealAssignmentLifecyclePanel dealId="deal-1" />);
    await waitFor(() => expect(screen.getByTestId('assignment-missing-template')).toBeTruthy());
    expect(screen.getByTestId('assignment-blockers').textContent).toContain('No approved company assignment agreement template');
    expect(screen.getByTestId('assignment-template-form')).toBeTruthy();
  });

  it('records externally executed agreement evidence without a template', async () => {
    apiMocks.apiGetDealAssignmentOverview.mockResolvedValue(makeOverview({
      template: null, missing_template: true,
      preview_blockers: [{ code: 'missing_template', message: 'No approved template.' }],
    }));
    render(<DealAssignmentLifecyclePanel dealId="deal-1" />);
    await waitFor(() => expect(screen.getByTestId('assignment-external')).toBeTruthy());
    fireEvent.input(screen.getByTestId('assignment-external-at'), { target: { value: '2026-12-30T12:00' } });
    fireEvent.input(screen.getByTestId('assignment-external-reference'), { target: { value: 'signed-external.pdf' } });
    fireEvent.click(screen.getByTestId('assignment-external-submit'));
    await waitFor(() => expect(apiMocks.apiRecordExternalDealAssignment).toHaveBeenCalled());
    const [, payload] = apiMocks.apiRecordExternalDealAssignment.mock.calls[0];
    expect(payload.reference).toBe('signed-external.pdf');
    expect(payload.executed_at).toMatch(/^2026-12-30T/);
  });

  it('distinguishes failed assignment from acquisition termination and supports renewed marketing', async () => {
    render(<DealAssignmentLifecyclePanel dealId="deal-1" />);
    await waitFor(() => expect(screen.getByTestId('assignment-outcome-forms')).toBeTruthy());
    fireEvent.input(screen.getByTestId('assignment-outcome-reason'), { target: { value: 'Buyer could not close' } });
    fireEvent.click(screen.getByTestId('assignment-failed-submit'));
    await waitFor(() => expect(apiMocks.apiRecordDealAssignmentFailed).toHaveBeenCalledWith('deal-1', { reason: 'Buyer could not close' }));
    expect(screen.getByTestId('assignment-outcome-forms').textContent).toContain('not termination of the underlying acquisition contract');

    fireEvent.input(screen.getByTestId('assignment-renew-reason'), { target: { value: 'Find replacement buyer' } });
    fireEvent.click(screen.getByTestId('assignment-renew-ack-executed'));
    fireEvent.click(screen.getByTestId('assignment-renew-submit'));
    await waitFor(() => expect(apiMocks.apiRenewDealMarketing).toHaveBeenCalledWith('deal-1', {
      reason: 'Find replacement buyer',
      release_buyer_selection: true,
      acknowledge_executed_agreement: true,
    }));
  });

  it('hides assignment preparation for non-assignment transaction structures', async () => {
    apiMocks.apiGetDealAssignmentOverview.mockResolvedValue(makeOverview({
      transaction_type: 'double_close',
      is_assignment_transaction: false,
      buyer_assignment_price: null,
      preview_blockers: [{ code: 'non_assignment_structure', message: 'Assignment agreements apply only to assignment transactions.' }],
    }));
    render(<DealAssignmentLifecyclePanel dealId="deal-1" />);
    await waitFor(() => expect(screen.getByTestId('assignment-non-assignment-notice')).toBeTruthy());
    expect(screen.queryByTestId('assignment-preview-btn')).toBeNull();
    expect(screen.getByTestId('assignment-non-assignment-notice').textContent).toContain('never fabricated');
  });

  it('hides dispatch and renewal controls when permissions are absent', async () => {
    apiMocks.apiGetDealAssignmentOverview.mockResolvedValue(makeOverview({
      permissions: {
        can_preview: true, can_dispatch: false, can_dispatch_capability: false,
        can_record_execution: false, can_record_external: false,
        can_stall: false, can_fail_assignment: false, can_fail_closing: false,
        can_renew_marketing: false, can_manage_templates: false,
      },
    }));
    render(<DealAssignmentLifecyclePanel dealId="deal-1" />);
    await waitFor(() => expect(screen.getByTestId('assignment-preview-btn')).toBeTruthy());
    fireEvent.click(screen.getByTestId('assignment-preview-btn'));
    await waitFor(() => expect(screen.getByTestId('assignment-preview')).toBeTruthy());
    expect(screen.queryByTestId('assignment-dispatch-btn')).toBeNull();
    expect(screen.queryByTestId('assignment-renew-marketing')).toBeNull();
    expect(screen.queryByTestId('assignment-external')).toBeNull();
  });
});
