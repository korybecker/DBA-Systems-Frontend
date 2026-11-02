/**
 * frontend/src/components/presenters/MarketingPresenter.send.test.tsx
 *
 * Send-modal contract selection for agent offers:
 *   - only the current documents supplied by the hook are listed;
 *   - every current contract starts selected (select-all default);
 *   - each row shows its address(es) and version;
 *   - changing the selection updates the subject preview and the sent ids.
 */
import { fireEvent, render, screen } from '@testing-library/preact';
import { describe, expect, it, vi } from 'vitest';

import type { MarketingEntry, MarketingEntryDocument } from '../../lib/types';
import { SendModal } from './MarketingPresenter';

const ENTRY: MarketingEntry = {
  id: 'entry-1',
  organization_id: 'org-1',
  kind: 'agent_offer',
  title: null,
  lead_id: null,
  lead_address: null,
  agent_id: 'a1',
  agent_name: 'Tee Young',
  agent_email: 'teeyoung60@gmail.com',
  market_city: null,
  market_state: null,
  market_id: null,
  offer_type: 'Cash',
  params: null,
  has_document: true,
  document_filename: 'contract.pdf',
  status: 'active',
  created_by: 'admin',
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  buyer_count: null,
};

function doc(
  id: string,
  version: number,
  addresses: string[],
): MarketingEntryDocument {
  return {
    id,
    entry_id: ENTRY.id,
    lead_id: null,
    lead_ids: [],
    property_addresses: addresses,
    contract_key: id,
    lead_address: addresses[0] ?? null,
    version,
    is_current: true,
    filename: `${id}.pdf`,
    title: null,
    source: 'generated',
    created_by: 'admin',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    contract_options: {
      include_emd: true,
      buyer_pays_agent_fees: true,
      include_included_items: true,
      seller_belongings_days: null,
    },
    purchase_price: 175000,
  };
}

function renderModal(documents: MarketingEntryDocument[]) {
  const onConfirm = vi.fn().mockResolvedValue(undefined);
  render(
    <SendModal
      entry={ENTRY}
      isOpen
      recipients={[]}
      recipientsLoading={false}
      recipientsError={null}
      isSending={false}
      sendError={null}
      sendNotice={null}
      subject="Offer: fallback"
      documents={documents}
      documentsLoading={false}
      documentsError={null}
      onConfirm={onConfirm}
      onClose={vi.fn()}
    />,
  );
  return onConfirm;
}

describe('SendModal contract selection', () => {
  const docs = [
    doc('d1', 2, ['1 A St, Dallas, TX 75201']),
    doc('d2', 1, ['2 B St, Dallas, TX 75201']),
    doc('d3', 1, ['3 C St, Dallas, TX 75201', '4 D St, Dallas, TX 75201']),
  ];

  it('lists current addresses and versions and selects all by default', async () => {
    renderModal(docs);

    expect(screen.getByText('1 A St, Dallas, TX 75201')).toBeTruthy();
    expect(screen.getByText('2 B St, Dallas, TX 75201')).toBeTruthy();
    expect(screen.getByText('Version 2')).toBeTruthy();
    expect(screen.getAllByText('Version 1')).toHaveLength(2);
    expect((screen.getByTestId('marketing-send-contract-d1') as HTMLInputElement).checked).toBe(true);
    expect((screen.getByTestId('marketing-send-contract-d2') as HTMLInputElement).checked).toBe(true);
    expect((screen.getByTestId('marketing-send-contract-d3') as HTMLInputElement).checked).toBe(true);
    expect(screen.getByTestId('marketing-send-agent').textContent).toContain('Send 3 contracts');
  });

  it('sends only the checked contract ids and updates the subject preview', async () => {
    const onConfirm = renderModal(docs);

    fireEvent.click(screen.getByTestId('marketing-send-contract-d2'));
    fireEvent.click(screen.getByTestId('marketing-send-contract-d3'));

    expect(screen.getByTestId('marketing-send-agent').textContent).toContain('Send 1 contract');
    expect(screen.getByText('Offer: 1 A St')).toBeTruthy();

    fireEvent.click(screen.getByTestId('marketing-send-agent'));
    expect(onConfirm).toHaveBeenCalledWith(null, ['d1']);
  });
});
