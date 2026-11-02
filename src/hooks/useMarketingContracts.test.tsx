/**
 * frontend/src/hooks/useMarketingContracts.test.tsx
 *
 * Contract-generator tests for the ADMIN Marketing page:
 *
 *   1. opening the modal loads the entry's generated documents and the agent's
 *      listings;
 *   2. generate normalizes the form (per-listing asking price, offer_type ->
 *      deal flags) into the backend MarketingContractGenerateRequest shape;
 *   3. revert posts to the revert endpoint and refreshes the version list;
 *   4. generate notifies the owner (onDocumentsChanged) so the worklist row's
 *      stale has_document flag is refreshed and the send gates unlock.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, render, waitFor } from '@testing-library/preact';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

import { useMarketingContracts, type UseMarketingContractsOptions, type UseMarketingContractsResult } from './useMarketingContracts';
import type { MarketingEntry } from '../lib/types';

let capturedGenerate: any = null;
let capturedRevert: { url: string } | null = null;
let capturedEnvelope: any = null;

const server = setupServer(
  http.get('/api/leads', () =>
    HttpResponse.json({
      items: [
        { id: 'l1', address: '1 A St, Dallas, TX 75201' },
        { id: 'l2', address: '2 B St, Dallas, TX 75201' },
      ],
      total: 2,
      page: 1,
      per_page: 100,
      pages: 1,
    }),
  ),
  http.get('/api/marketing/entries/entry-1/documents', () =>
    HttpResponse.json({ items: [], total: 0 }),
  ),
  http.post('/api/marketing/entries/entry-1/documents/generate', async ({ request }) => {
    capturedGenerate = await request.json();
    return HttpResponse.json(
      {
        items: [
          {
            id: 'doc-1',
            entry_id: 'entry-1',
            lead_id: 'l1',
            lead_ids: ['l1'],
            property_addresses: ['1 A St, Dallas, TX 75201'],
            contract_key: 'l1',
            lead_address: '1 A St, Dallas, TX 75201',
            version: 1,
            is_current: true,
            filename: 'Agent_Purchase_Agreement.pdf',
            title: null,
            source: 'generated',
            created_by: 'admin',
            created_at: '2026-01-01T00:00:00Z',
            updated_at: '2026-01-01T00:00:00Z',
            contract_options: {
              include_emd: true,
              buyer_pays_agent_fees: true,
              include_included_items: true,
              seller_belongings_days: 30,
            },
            purchase_price: 175000,
          },
        ],
        total: 1,
      },
      { status: 201 },
    );
  }),
  http.post('/api/marketing/entries/entry-1/documents/doc-1/revert', ({ request }) => {
    capturedRevert = { url: request.url };
    return HttpResponse.json({ items: [], total: 0 });
  }),
  http.post(
    '/api/marketing/entries/entry-1/documents/doc-1/send-envelope',
    async ({ request }) => {
      capturedEnvelope = await request.json();
      return HttpResponse.json({
        status: 'success',
        entry_id: 'entry-1',
        marketing_document_id: 'doc-1',
        document_id: 'env-1',
        mock: false,
        contract_type: 'agent',
      });
    },
  ),
);

beforeAll(() => server.listen());
afterAll(() => server.close());
afterEach(() => {
  capturedGenerate = null;
  capturedRevert = null;
  capturedEnvelope = null;
  server.resetHandlers();
  vi.restoreAllMocks();
});

const ENTRY: MarketingEntry = {
  id: 'entry-1',
  organization_id: 'org-1',
  kind: 'agent_offer',
  title: 'Offer — Ann Agent',
  lead_id: null,
  lead_address: null,
  agent_id: 'a1',
  agent_name: 'Ann Agent',
  agent_email: 'ann@x.com',
  market_city: null,
  market_state: null,
  market_id: null,
  offer_type: 'Cash',
  params: null,
  has_document: false,
  document_filename: null,
  status: 'active',
  created_by: 'admin',
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  buyer_count: null,
};

function renderHook(options?: UseMarketingContractsOptions) {
  const ref: { current: UseMarketingContractsResult | null } = { current: null };
  function Harness() {
    ref.current = useMarketingContracts(options);
    return null;
  }
  render(<Harness />);
  return ref;
}

describe('useMarketingContracts', () => {
  it('loads documents and the agent listings when opened', async () => {
    const hook = renderHook();
    await act(async () => {
      hook.current!.openContractsModal(ENTRY);
    });

    await waitFor(() => expect(hook.current!.agentListings.listings).toHaveLength(2));
    expect(hook.current!.contractsEntry?.id).toBe('entry-1');
    expect(hook.current!.isContractsOpen).toBe(true);
    expect(hook.current!.documents).toEqual([]);
  });

  it('generates a Cash offer with per-listing price and no deal flags', async () => {
    const hook = renderHook();
    await act(async () => {
      hook.current!.openContractsModal(ENTRY);
    });
    await waitFor(() => expect(hook.current!.agentListings.listings).toHaveLength(2));

    act(() => {
      hook.current!.agentListings.toggleListing('l1');
      hook.current!.setPrice('l1', '175000');
    });
    await act(async () => {
      await hook.current!.generateContracts();
    });

    expect(capturedGenerate).toEqual({
      items: [{ lead_ids: ['l1'], purchase_price: 175000 }],
      include_emd: true,
      buyer_pays_agent_fees: true,
      include_included_items: true,
      seller_belongings_days: 30,
    });
    expect(hook.current!.documents).toHaveLength(1);
    expect(hook.current!.generateNotice).toContain('Generated 1');
  });

  it('combines selected listings into one joint contract', async () => {
    const hook = renderHook();
    await act(async () => {
      hook.current!.openContractsModal(ENTRY);
    });
    await waitFor(() => expect(hook.current!.agentListings.listings).toHaveLength(2));

    act(() => {
      hook.current!.agentListings.toggleListing('l1');
      hook.current!.agentListings.toggleListing('l2');
    });
    act(() => {
      hook.current!.groupSelected();
    });

    expect(hook.current!.groups).toHaveLength(1);
    expect(hook.current!.groups[0].leadIds).toEqual(['l1', 'l2']);
    expect(hook.current!.agentListings.selectedIds).toEqual([]);

    act(() => {
      hook.current!.setGroupPrice(hook.current!.groups[0].id, '450000');
    });
    await act(async () => {
      await hook.current!.generateContracts();
    });

    expect(capturedGenerate).toEqual({
      items: [{ lead_ids: ['l1', 'l2'], purchase_price: 450000 }],
      include_emd: true,
      buyer_pays_agent_fees: true,
      include_included_items: true,
      seller_belongings_days: 30,
    });
    expect(hook.current!.generateNotice).toContain('Generated 1');
  });

  it('passes the contract-language toggles through on regenerate', async () => {
    const hook = renderHook();
    await act(async () => {
      hook.current!.openContractsModal(ENTRY);
    });
    await waitFor(() => expect(hook.current!.agentListings.listings).toHaveLength(2));

    act(() => {
      hook.current!.agentListings.toggleListing('l1');
      hook.current!.setPrice('l1', '175000');
      hook.current!.setIncludeEmd(false);
      hook.current!.setBuyerPaysAgentFees(false);
      hook.current!.setIncludeIncludedItems(false);
      hook.current!.setSellerBelongingsDays('45');
    });
    await act(async () => {
      await hook.current!.generateContracts();
    });

    expect(capturedGenerate).toEqual({
      items: [{ lead_ids: ['l1'], purchase_price: 175000 }],
      include_emd: false,
      buyer_pays_agent_fees: false,
      include_included_items: false,
      seller_belongings_days: 45,
    });
  });

  it('notifies the owner after a successful generate', async () => {
    const onDocumentsChanged = vi.fn();
    const hook = renderHook({ onDocumentsChanged });
    await act(async () => {
      hook.current!.openContractsModal(ENTRY);
    });
    await waitFor(() => expect(hook.current!.agentListings.listings).toHaveLength(2));

    act(() => {
      hook.current!.agentListings.toggleListing('l1');
      hook.current!.setPrice('l1', '175000');
    });
    await act(async () => {
      await hook.current!.generateContracts();
    });

    expect(onDocumentsChanged).toHaveBeenCalledWith('entry-1');
  });

  it('blocks generate until a price is entered', async () => {
    const hook = renderHook();
    await act(async () => {
      hook.current!.openContractsModal(ENTRY);
    });
    await waitFor(() => expect(hook.current!.agentListings.listings).toHaveLength(2));

    act(() => hook.current!.agentListings.toggleListing('l1'));
    await act(async () => {
      await hook.current!.generateContracts();
    });

    expect(capturedGenerate).toBeNull();
    expect(hook.current!.generateError).toMatch(/valid asking price/i);
  });

  it('reverts a version through the revert endpoint', async () => {
    const hook = renderHook();
    await act(async () => {
      hook.current!.openContractsModal(ENTRY);
    });
    await waitFor(() => expect(hook.current!.agentListings.listings).toHaveLength(2));

    act(() => {
      hook.current!.agentListings.toggleListing('l1');
      hook.current!.setPrice('l1', '200000');
    });
    await act(async () => {
      await hook.current!.generateContracts();
    });
    const doc = hook.current!.documents[0];

    await act(async () => {
      await hook.current!.revertDocument(doc);
    });

    expect(capturedRevert?.url).toContain('/api/marketing/entries/entry-1/documents/doc-1/revert');
  });

  it('sends an official envelope for a generated contract with seller identity', async () => {
    const hook = renderHook();
    await act(async () => {
      hook.current!.openContractsModal(ENTRY);
    });
    await waitFor(() => expect(hook.current!.agentListings.listings).toHaveLength(2));

    act(() => {
      hook.current!.agentListings.toggleListing('l1');
      hook.current!.setPrice('l1', '175000');
    });
    await act(async () => {
      await hook.current!.generateContracts();
    });
    const doc = hook.current!.documents[0];

    act(() => {
      hook.current!.openEnvelopeModal(doc);
      hook.current!.setEnvelopeSellerName('John Smith');
      hook.current!.setEnvelopeSellerEmail('seller@example.com');
      hook.current!.setEnvelopeRequireAgentSignature(true);
    });
    await act(async () => {
      await hook.current!.sendEnvelope();
    });

    expect(capturedEnvelope).toEqual({
      seller_name: 'John Smith',
      seller_email: 'seller@example.com',
      require_agent_signature: true,
    });
    expect(hook.current!.envelopeNotice).toContain('Official envelope sent');
    expect(hook.current!.envelopeTarget).toBeNull();
  });

  it('validates the seller identity before sending an envelope', async () => {
    const hook = renderHook();
    await act(async () => {
      hook.current!.openContractsModal(ENTRY);
    });
    await waitFor(() => expect(hook.current!.agentListings.listings).toHaveLength(2));

    act(() => {
      hook.current!.agentListings.toggleListing('l1');
      hook.current!.setPrice('l1', '175000');
    });
    await act(async () => {
      await hook.current!.generateContracts();
    });
    act(() => {
      hook.current!.openEnvelopeModal(hook.current!.documents[0]);
    });
    await act(async () => {
      await hook.current!.sendEnvelope();
    });

    expect(capturedEnvelope).toBeNull();
    expect(hook.current!.envelopeError).toMatch(/seller name/i);
  });
});
