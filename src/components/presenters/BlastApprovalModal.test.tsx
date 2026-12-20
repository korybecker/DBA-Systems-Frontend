/**
 * frontend/src/components/presenters/BlastApprovalModal.test.tsx
 *
 * Buyer-blast approval preview modal: shows exact subject/body/buyer-facing
 * price/recipient count/attachments/missing info, gates approval on saved
 * preview content, and sends buyer-facing terms edits as dollar payload values.
 */

import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/preact';

import { BlastApprovalModal, type BlastApprovalModalProps } from './BlastApprovalModal';
import type { BlastApprovalPreview, BuyerDistributionPayload } from '../../lib/types';

function makePreview(overrides: Partial<BlastApprovalPreview> = {}): BlastApprovalPreview {
  return {
    blast_id: 'blast-1',
    lead_id: 'lead-1',
    lead_addresses: ['123 Main St, Nashville, TN 37201'],
    status: 'awaiting_approval',
    recipient_count: 3,
    subject: 'New Deal Under Contract in Nashville, TN — $160,000',
    html_body: '<html><body><p>Asking $160,000</p></body></html>',
    buyer_asking_price: 160000,
    buyer_asking_price_display: '$160,000',
    selected_attachments: [
      { document_id: 'doc-1', title: 'Buyer Packet', filename: 'Buyer Packet.pdf', is_sensitive: false },
    ],
    missing_required_fields: [],
    can_approve: true,
    preview_hash: 'hash-1',
    distribution: {
      id: 'dist-1',
      organization_id: 'org-1',
      lead_id: 'lead-1',
      lead_ids: ['lead-1'],
      contract_document_id: 'contract-doc',
      contract_key: 'lead-1',
      buyer_asking_price: 160000,
      property_description: 'Nice brick ranch',
      estimated_arv: 240000,
      estimated_renovation_cost: 35000,
      buyer_earnest_money: 5000,
      closing_deadline: '21 days',
      property_information: 'Survey available',
      additional_terms: 'Buyer pays closing costs',
      sale_basis: 'assignable_contract',
      disclosure_text: null,
      effective_disclosure: 'Driven By Assets is marketing an assignable contractual interest.',
      version: 2,
      missing_required_fields: [],
      approved_documents: [
        { id: 'dd-1', document_id: 'doc-1', title: 'Buyer Packet', filename: 'Buyer Packet.pdf', is_sensitive: false },
      ],
      available_documents: [
        {
          id: 'doc-1', title: 'Buyer Packet', kind: 'draft', template_key: 'buyer_flyer',
          status: 'completed', has_pdf: true, sensitive: false,
        },
        {
          id: 'doc-signed', title: 'Executed Purchase Agreement', kind: 'envelope',
          template_key: 'cash_purchase_agreement', status: 'completed', has_pdf: true, sensitive: true,
        },
      ],
      created_at: '2026-12-20T00:00:00+00:00',
      updated_at: '2026-12-20T00:00:00+00:00',
    },
    available_documents: [],
    ...overrides,
  };
}

function baseProps(overrides: Partial<BlastApprovalModalProps> = {}): BlastApprovalModalProps {
  return {
    preview: makePreview(),
    loading: false,
    error: null,
    saving: false,
    approving: false,
    onClose: vi.fn(),
    onSaveDistribution: vi.fn(async (_leadId: string, _payload: BuyerDistributionPayload) => {}),
    onConfirmApprove: vi.fn(async () => {}),
    ...overrides,
  };
}

describe('BlastApprovalModal', () => {
  it('shows subject, email body, buyer-facing price, recipients, attachments, and approves', async () => {
    const props = baseProps();
    render(<BlastApprovalModal {...props} />);

    expect(screen.getByTestId('blast-preview-subject').textContent).toContain('$160,000');
    expect(screen.getByTestId('blast-preview-price').textContent).toContain('$160,000');
    expect(screen.getByTestId('blast-preview-recipients').textContent).toContain('3');
    expect(screen.getByTestId('blast-preview-attachments').textContent).toContain('Buyer Packet.pdf');
    const body = screen.getByTestId('blast-preview-body') as HTMLIFrameElement;
    expect(body.getAttribute('srcdoc') ?? body.srcdoc).toContain('$160,000');
    expect(body.getAttribute('sandbox')).toBe('');

    const approve = screen.getByTestId('blast-approve-confirm');
    expect(approve).not.toBeDisabled();
    fireEvent.click(approve);
    await waitFor(() => expect(props.onConfirmApprove).toHaveBeenCalledTimes(1));
  });

  it('shows missing required information and disables approval until terms are saved', async () => {
    const preview = makePreview({
      buyer_asking_price: null,
      buyer_asking_price_display: 'Not set',
      can_approve: false,
      missing_required_fields: ['buyer_asking_price'],
      distribution: {
        ...makePreview().distribution!,
        buyer_asking_price: null,
        approved_documents: [],
        version: 1,
      },
    });
    const onSaveDistribution = vi.fn(
      async (_leadId: string, _payload: BuyerDistributionPayload) => {},
    );
    const props = baseProps({ preview, onSaveDistribution });
    render(<BlastApprovalModal {...props} />);

    expect(screen.getByTestId('blast-preview-missing').textContent)
      .toContain('Buyer-facing asking price is required');
    expect(screen.getByTestId('blast-preview-price').textContent).toContain('Not set');
    expect(screen.getByTestId('blast-approve-confirm')).toBeDisabled();

    fireEvent.input(screen.getByTestId('blast-input-asking-price'), { target: { value: '160000' } });
    expect(screen.getByTestId('blast-preview-dirty')).toBeTruthy();
    expect(screen.getByTestId('blast-approve-confirm')).toBeDisabled();

    fireEvent.click(screen.getByTestId('blast-distribution-save'));
    await waitFor(() => expect(onSaveDistribution).toHaveBeenCalledTimes(1));
    const [leadId, payload] = onSaveDistribution.mock.calls[0];
    expect(leadId).toBe('lead-1');
    expect(payload).toMatchObject({
      buyer_asking_price: 160000,
      property_description: 'Nice brick ranch',
      estimated_arv: 240000,
      estimated_renovation_cost: 35000,
      buyer_earnest_money: 5000,
      closing_deadline: '21 days',
      property_information: 'Survey available',
      additional_terms: 'Buyer pays closing costs',
      sale_basis: 'assignable_contract',
      disclosure_text: null,
      approved_document_ids: [],
      allow_sensitive_documents: false,
    });
  });

  it('requires explicit authorization before selecting an original signed contract', async () => {
    const preview = makePreview({
      distribution: {
        ...makePreview().distribution!,
        approved_documents: [],
      },
    });
    const onSaveDistribution = vi.fn(
      async (_leadId: string, _payload: BuyerDistributionPayload) => {},
    );
    const props = baseProps({ preview, onSaveDistribution });
    render(<BlastApprovalModal {...props} />);

    const sensitive = screen.getByTestId('blast-doc-doc-signed') as HTMLInputElement;
    fireEvent.click(sensitive);
    expect(screen.getByTestId('blast-approve-confirm')).toBeDisabled();
    expect(screen.getByTestId('blast-distribution-save')).toBeDisabled();
    expect(screen.getByTestId('blast-allow-sensitive')).toBeTruthy();

    fireEvent.click(screen.getByTestId('blast-allow-sensitive'));
    expect(screen.getByTestId('blast-distribution-save')).not.toBeDisabled();
    fireEvent.click(screen.getByTestId('blast-distribution-save'));
    await waitFor(() => expect(onSaveDistribution).toHaveBeenCalledTimes(1));
    const [, payload] = onSaveDistribution.mock.calls[0];
    expect(payload.approved_document_ids).toEqual(['doc-signed']);
    expect(payload.allow_sensitive_documents).toBe(true);
  });

  it('renders snapshot preview read-only for approved/pending blasts', () => {
    const preview = makePreview({
      status: 'completed',
      can_approve: false,
    });
    render(<BlastApprovalModal {...baseProps({ preview })} />);
    expect(screen.getByTestId('blast-preview-snapshot-notice')).toBeTruthy();
    expect(screen.queryByTestId('blast-approve-confirm')).toBeNull();
    expect(screen.queryByTestId('blast-input-asking-price')).toBeNull();
  });

  it('shows errors and loading state', () => {
    render(<BlastApprovalModal {...baseProps({ preview: null, loading: true })} />);
    expect(screen.getByTestId('blast-preview-loading')).toBeTruthy();
    render(<BlastApprovalModal {...baseProps({ preview: null, error: 'Terms changed' })} />);
    expect(screen.getByTestId('blast-preview-error').textContent).toContain('Terms changed');
  });
});
