/**
 * frontend/src/components/presenters/OfferModal.subto.test.tsx
 *
 * Subject-To + agent-listings contract tests for the OfferModal:
 *
 *   1. The "Subject-To deal" toggle reveals the existing-mortgage fields and
 *      blocks the action until the required economics are entered (no request).
 *   2. Filled subject-to terms are forwarded on the request (subto_deal + the
 *      cash-to-seller / balance / rate / PITI fields).
 *   3. When an agent is selected, the modal loads that agent's listings, offers
 *      them in a property-address dropdown, and forwards the chosen listing as
 *      property_address.
 *
 * msw intercepts the single fetch gateway (client.ts).
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

import { OfferModal } from './OfferModal';

let capturedPreview: any = null;

const server = setupServer(
  http.post('/api/documenso/preview-offer', async ({ request }) => {
    capturedPreview = await request.json();
    return new HttpResponse('%PDF-1.4 preview bytes', {
      status: 200,
      headers: { 'Content-Type': 'application/pdf' },
    });
  }),
  http.get('/api/agents', () =>
    HttpResponse.json({
      items: [{ id: 'agent-1', full_name: 'Jane Agent', email: 'agent@brokerage.com' }],
    }),
  ),
  http.get('/api/leads', ({ request }) => {
    const url = new URL(request.url);
    if (url.searchParams.get('agent_id')) {
      return HttpResponse.json({
        items: [{ id: 'listing-1', address: '10 Pine St, Nashville, TN 37201' }],
        total: 1, page: 1, per_page: 100, pages: 1,
      });
    }
    return HttpResponse.json({ items: [], total: 0, page: 1, per_page: 10, pages: 0 });
  }),
);

beforeAll(() => server.listen());
afterAll(() => server.close());

beforeEach(() => {
  capturedPreview = null;
  if (typeof URL.createObjectURL !== 'function') {
    (URL as any).createObjectURL = () => 'blob:mock-url';
    (URL as any).revokeObjectURL = () => {};
  }
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-url');
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  vi.spyOn(window, 'open').mockReturnValue({ location: {}, close: vi.fn() } as any);
});

afterEach(() => {
  vi.restoreAllMocks();
});

function fillPrice(value = '150000') {
  fireEvent.input(screen.getByPlaceholderText('e.g. 150000'), { target: { value } });
}

function fillOfficialFields() {
  fireEvent.input(screen.getByPlaceholderText('John & Jane Smith'), { target: { value: 'John Smith' } });
  fireEvent.input(screen.getByPlaceholderText('seller@example.com'), { target: { value: 'seller@example.com' } });
}

describe('OfferModal subject-to terms', () => {
  it('blocks the action until the required existing-mortgage economics are entered', () => {
    render(
      <OfferModal isOpen prospectOrLeadId="lead-1" dialerSource="prospects" onClose={vi.fn()} />,
    );
    fillPrice();
    fireEvent.click(screen.getByLabelText(/Subject-To deal/));
    expect(screen.getByPlaceholderText('e.g. 180000')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Preview/i }));

    expect(screen.getByText('Enter the existing mortgage balance.')).toBeInTheDocument();
    expect(capturedPreview).toBeNull();
  });

  it('forwards the subject-to terms on the request', async () => {
    render(
      <OfferModal isOpen prospectOrLeadId="lead-1" dialerSource="prospects" onClose={vi.fn()} />,
    );
    fillOfficialFields();
    fireEvent.click(screen.getByLabelText(/Subject-To deal/));

    fillPrice();
    fireEvent.input(screen.getByPlaceholderText('e.g. 10000'), { target: { value: '10000' } });
    fireEvent.input(screen.getByPlaceholderText('e.g. 180000'), { target: { value: '180000' } });
    fireEvent.input(screen.getByPlaceholderText('e.g. 3.5'), { target: { value: '3.5' } });
    fireEvent.input(screen.getByPlaceholderText('e.g. 1400'), { target: { value: '1400' } });
    fireEvent.input(screen.getByPlaceholderText('e.g. 2500'), { target: { value: '2500' } });

    fireEvent.click(screen.getByRole('button', { name: /Preview/i }));

    await waitFor(() => expect(capturedPreview).not.toBeNull());
    expect(capturedPreview).toMatchObject({
      subto_deal: true,
      cash_to_seller: 10000,
      loan_balance: 180000,
      existing_interest_rate: 3.5,
      monthly_payment: 1400,
      arrears_amount: 2500,
    });
  });
});

describe('OfferModal agent listings address', () => {
  it('loads the selected agent\u2019s listings and forwards the chosen address', async () => {
    render(<OfferModal isOpen entitySelector onClose={vi.fn()} />);

    fireEvent.click(screen.getByLabelText('Agent'));
    fireEvent.input(screen.getByPlaceholderText('Search agents by name…'), { target: { value: 'jane' } });

    await waitFor(() => expect(screen.getByText('Jane Agent')).toBeInTheDocument());
    fireEvent.click(screen.getByText('Jane Agent'));

    // The listings load and seed the property-address field.
    await waitFor(() => {
      const addr = screen.getByPlaceholderText('123 Main St, Nashville, TN 37201') as HTMLInputElement;
      expect(addr.value).toBe('10 Pine St, Nashville, TN 37201');
    });

    fillPrice();
    fillOfficialFields();
    fireEvent.click(screen.getByRole('button', { name: /Preview/i }));

    await waitFor(() => expect(capturedPreview).not.toBeNull());
    expect(capturedPreview).toMatchObject({
      prospect_or_lead_id: 'agent-1',
      dialer_source: 'agents',
      property_address: '10 Pine St, Nashville, TN 37201',
    });
  });
});
