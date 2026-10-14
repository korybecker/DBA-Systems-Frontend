/**
 * frontend/src/components/presenters/MarketingWizard.test.tsx
 *
 * The Marketing create form is multi-step with typed parameter inputs — the old
 * single-page JSON textarea is gone. This pins:
 *  - the buyer-broadcast flow: step navigation, required-field validation, and
 *    structured-param serialization;
 *  - the picker regressions: the AGENT picker searches like the lead picker
 *    (it used to clear its own input on every keystroke), and picking a result
 *    in either picker does NOT fire a second, redundant debounced search.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

import { MarketingWizard } from './MarketingWizard';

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

function renderWizard(
  defaultKind: 'buyer_broadcast' | 'agent_offer' = 'buyer_broadcast',
  onSave = vi.fn().mockResolvedValue(undefined),
) {
  render(
    <MarketingWizard
      entry={null}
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
    expect(await screen.findByText('Cash Offer Terms')).toBeTruthy();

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
