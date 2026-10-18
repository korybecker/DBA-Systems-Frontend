/**
 * frontend/src/components/presenters/MarketingWizard.test.tsx
 *
 * The Marketing create form is multi-step with typed parameter inputs — the old
 * single-page JSON textarea is gone. This pins:
 *  - the buyer-broadcast flow: step navigation, required-field validation, and
 *    structured-param serialization;
 *  - the agent-offer flow: two steps only (Agent & Property → Attach Offer),
 *    no offer-terms step, `params: null` on create and preservation on edit;
 *  - the picker regressions: the AGENT picker searches like the lead picker
 *    (it used to clear its own input on every keystroke), and picking a result
 *    in either picker does NOT fire a second, redundant debounced search.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

import { MarketingWizard } from './MarketingWizard';
import type { MarketingEntry } from '../../lib/types';

const agentRequestUrls: string[] = [];
const leadRequestUrls: string[] = [];

const server = setupServer(
  http.get('/api/agents', ({ request }) => {
    agentRequestUrls.push(request.url);
    return HttpResponse.json({
      items: [{ id: 'agent-1', full_name: 'Playwright Agent', email: 'agent@example.com' }],
    });
  }),
  http.get('/api/leads', ({ request }) => {
    leadRequestUrls.push(request.url);
    return HttpResponse.json({
      items: [{ id: 'lead-1', address: '123 Main St, Nashville, TN 37201', owner_name: 'Owner One' }],
    });
  }),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterAll(() => server.close());
afterEach(() => {
  server.resetHandlers();
  agentRequestUrls.length = 0;
  leadRequestUrls.length = 0;
});

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function makeEntry(overrides: Partial<MarketingEntry> = {}): MarketingEntry {
  return {
    id: 'entry-1',
    organization_id: 'org-1',
    kind: 'agent_offer',
    title: 'Test entry',
    lead_id: null,
    lead_address: null,
    agent_id: null,
    agent_name: null,
    agent_email: null,
    market_city: null,
    market_state: null,
    market_id: null,
    offer_type: null,
    params: null,
    has_document: false,
    document_filename: null,
    status: 'active',
    created_by: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    buyer_count: null,
    ...overrides,
  };
}

function renderWizard(
  defaultKind: 'buyer_broadcast' | 'agent_offer' = 'buyer_broadcast',
  onSave = vi.fn().mockResolvedValue(undefined),
  entry: MarketingEntry | null = null,
) {
  render(
    <MarketingWizard
      entry={entry}
      defaultKind={defaultKind}
      isSaving={false}
      saveError={null}
      onSave={onSave}
      onClose={vi.fn()}
    />,
  );
  return onSave;
}

describe('MarketingWizard — buyer broadcast', () => {
  it('walks the steps and serializes structured flier params', async () => {
    const onSave = renderWizard('buyer_broadcast');

    // Step 1: Property & Market. No free-form JSON params control anywhere.
    expect(screen.getByText('Property & Market')).toBeTruthy();
    expect(screen.queryByTestId('marketing-params-input')).toBeNull();

    // Next -> Step 2: Flier Details.
    fireEvent.click(screen.getByTestId('marketing-wizard-next'));
    expect(await screen.findByText('Offering')).toBeTruthy();
    expect(screen.getByTestId('marketing-param-asking_price')).toBeTruthy();

    // Advancing without the required asking price surfaces a field error.
    fireEvent.click(screen.getByTestId('marketing-wizard-next'));
    expect(await screen.findByText(/Asking price is required/i)).toBeTruthy();

    // Fill the required number + a text field, then advance.
    fireEvent.input(screen.getByTestId('marketing-param-asking_price'), { target: { value: '525000' } });
    fireEvent.input(screen.getByTestId('marketing-param-zoning_code'), { target: { value: 'RM15A' } });
    fireEvent.click(screen.getByTestId('marketing-wizard-next'));
    expect(await screen.findByText(/Attach the flier/i)).toBeTruthy();

    // Submit -> onSave receives the structured params.
    fireEvent.click(screen.getByTestId('marketing-wizard-submit'));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));

    const [payload, editingId, file] = onSave.mock.calls[0];
    expect(editingId).toBeNull();
    expect(file).toBeNull();
    expect(payload.kind).toBe('buyer_broadcast');
    expect(payload.params).toEqual({ asking_price: 525000, zoning_code: 'RM15A' });
  });

  it('returns to step 1 when going Back', async () => {
    renderWizard('buyer_broadcast');
    fireEvent.click(screen.getByTestId('marketing-wizard-next'));
    expect(await screen.findByText('Offering')).toBeTruthy();
    fireEvent.click(screen.getByText('Back'));
    expect(await screen.findByText('Property & Market')).toBeTruthy();
  });
});

describe('MarketingWizard — agent offer', () => {
  it('renders exactly two steps: Agent & Property → Attach Offer', () => {
    renderWizard('agent_offer');
    expect(screen.getByText('Agent & Property')).toBeTruthy();
    expect(screen.getByText('Attach Offer')).toBeTruthy();
    expect(screen.queryByText('Offer Terms')).toBeNull();
    expect(screen.queryByTestId('marketing-step-2')).toBeNull();
  });

  it('keeps three steps for buyer broadcasts', () => {
    renderWizard('buyer_broadcast');
    expect(screen.getByTestId('marketing-step-2')).toBeTruthy();
    expect(screen.getByText('Flier Details')).toBeTruthy();
  });

  it('creates an agent offer without an offer-terms step or params', async () => {
    const onSave = renderWizard('agent_offer');

    // Step 0: pick the agent and offer type.
    const input = screen.getByTestId('marketing-agent-search') as HTMLInputElement;
    fireEvent.input(input, { target: { value: 'Play' } });
    fireEvent.click(await screen.findByText('Playwright Agent'));
    fireEvent.change(screen.getByTestId('marketing-offer-type'), { target: { value: 'Cash' } });

    fireEvent.click(screen.getByTestId('marketing-wizard-next'));
    expect(await screen.findByText(/Attach the offer \/ contract PDF/i)).toBeTruthy();
    expect(screen.queryByText('Cash Offer Terms')).toBeNull();

    fireEvent.click(screen.getByTestId('marketing-wizard-submit'));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));

    const [payload] = onSave.mock.calls[0];
    expect(payload.kind).toBe('agent_offer');
    expect(payload.offer_type).toBe('Cash');
    expect(payload.agent_id).toBe('agent-1');
    expect(payload.params).toBeNull();
    expect(payload.params).not.toEqual(expect.objectContaining({ due_diligence_days: 30 }));
  });

  it('preserves stored params when editing an older agent offer', async () => {
    const stored = { purchase_price: 300000, earnest_money_deposit: 5000, due_diligence_days: 21 };
    const onSave = renderWizard(
      'agent_offer',
      vi.fn().mockResolvedValue(undefined),
      makeEntry({
        agent_id: 'agent-1',
        agent_name: 'Playwright Agent',
        offer_type: 'Cash',
        params: stored,
      }),
    );

    fireEvent.click(screen.getByTestId('marketing-wizard-next'));
    expect(await screen.findByText(/Attach the offer \/ contract PDF/i)).toBeTruthy();
    fireEvent.click(screen.getByTestId('marketing-wizard-submit'));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));

    const [payload, editingId] = onSave.mock.calls[0];
    expect(editingId).toBe('entry-1');
    expect(payload.params).toBe(stored);
  });
});

describe('MarketingWizard — pickers', () => {
  it('searches agents (like leads) and does not re-search the picked value', async () => {
    renderWizard('agent_offer');
    const input = screen.getByTestId('marketing-agent-search') as HTMLInputElement;

    fireEvent.input(input, { target: { value: 'Play' } });
    const option = await screen.findByText('Playwright Agent');
    expect(agentRequestUrls.length).toBe(1);

    fireEvent.click(option);
    expect(input.value).toBe('Playwright Agent');

    // Choosing an offer type lets the wizard advance (agent + type are set).
    fireEvent.change(screen.getByTestId('marketing-offer-type'), { target: { value: 'Cash' } });
    fireEvent.click(screen.getByTestId('marketing-wizard-next'));
    expect(await screen.findByText(/Attach the offer \/ contract PDF/i)).toBeTruthy();
    expect(screen.queryByText('Cash Offer Terms')).toBeNull();
    expect(screen.queryByTestId('marketing-param-purchase_price')).toBeNull();

    // The picked name was filled programmatically — no second search fires.
    await sleep(500);
    expect(agentRequestUrls.length).toBe(1);
  });

  it('does not re-search a picked lead address (no double search)', async () => {
    renderWizard('buyer_broadcast');
    const input = screen.getByTestId('marketing-lead-search') as HTMLInputElement;

    fireEvent.input(input, { target: { value: '123 Main' } });
    const option = await screen.findByText('123 Main St, Nashville, TN 37201');
    expect(leadRequestUrls.length).toBe(1);

    fireEvent.click(option);
    expect(input.value).toBe('123 Main St, Nashville, TN 37201');

    await sleep(500);
    expect(leadRequestUrls.length).toBe(1);
  });
});
