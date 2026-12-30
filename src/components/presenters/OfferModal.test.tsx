/**
 * frontend/src/components/presenters/OfferModal.test.tsx
 *
 * Preview-button contract tests for the OfferModal:
 *
 *   1. Validation blocks the preview fetch — a missing price shows the field
 *      error and no request is dispatched.
 *   2. Official preview: the PDF blob opens in a new tab, the modal neither
 *      closes nor reports success, and the send actions are disabled while
 *      the render is in flight (single-transaction modal).
 *   3. Draft preview sends preview_mode='draft' and never forwards the agent
 *      signature flag (the server forces it off anyway).
 *   4. Official preview forwards require_agent_signature when toggled on.
 *
 * msw intercepts POST /api/documenso/preview-offer (the single fetch gateway):
 * the blob contract is asserted on the request body and the response.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

import { OfferModal } from './OfferModal';
import { authState } from '../../lib/auth';

// ── msw: intercept the preview endpoint, resolve on demand ─────────────────

let capturedBody: any = null;
let capturedSend: any = null;
let resolvePreview: (() => void) | null = null;

const server = setupServer(
  http.post('/api/documenso/send-offer', async ({ request }) => {
    capturedSend = await request.json();
    return HttpResponse.json({ document_id: 'env-1', mock: false });
  }),
  http.post('/api/documenso/preview-offer', async ({ request }) => {
    capturedBody = await request.json();
    return new Promise<HttpResponse<BodyInit>>((resolve) => {
      // Use a string body: jsdom Blob objects lack the stream interface MSW's
      // Node interceptor requires, while the client still receives a Blob.
      resolvePreview = () => resolve(new HttpResponse('%PDF-1.4 preview bytes', {
        status: 200,
        headers: { 'Content-Type': 'application/pdf' },
      }));
    });
  }),
);

beforeAll(() => server.listen());
afterAll(() => server.close());

beforeEach(() => {
  capturedBody = null;
  capturedSend = null;
  resolvePreview = null;
  // OfferModal tests exercise offer dispatch as an authorized admin session.
  authState.value = {
    isAuthenticated: true,
    token: 'test',
    username: 'admin',
    profile: { id: 'admin-1', role: 'admin', username: 'admin' } as any,
  };
  // jsdom does not implement object URLs; hand them to the viewer WITHOUT
  // replacing the URL constructor (msw's interceptor resolves relative
  // request URLs with `new URL(...)`).
  if (typeof URL.createObjectURL !== 'function') {
    (URL as any).createObjectURL = () => 'blob:mock-url';
    (URL as any).revokeObjectURL = () => {};
  }
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-url');
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

// ── helpers ────────────────────────────────────────────────────────────────

function openSpy() {
  const fakeWin = { location: {} as { href?: string }, close: vi.fn() };
  const spy = vi.spyOn(window, 'open').mockReturnValue(fakeWin as any);
  return { fakeWin, spy };
}

function renderModal(onClose = vi.fn(), onSuccess = vi.fn()) {
  render(
    <OfferModal
      isOpen
      prospectOrLeadId="lead-1"
      dialerSource="prospects"
      defaultSellerName="John Smith"
      defaultEmail="seller@example.com"
      onClose={onClose}
      onSuccess={onSuccess}
    />,
  );
  return { onClose, onSuccess };
}

function fillPrice(value = '150000') {
  fireEvent.input(screen.getByPlaceholderText('e.g. 150000'), { target: { value } });
}

function fillOfficialFields() {
  fireEvent.input(screen.getByPlaceholderText('John & Jane Smith'), { target: { value: 'John Smith' } });
  fireEvent.input(screen.getByPlaceholderText('seller@example.com'), { target: { value: 'seller@example.com' } });
}

function fillAgentFields() {
  fireEvent.input(screen.getByPlaceholderText('Listing agent name'), { target: { value: 'Jane Agent' } });
  fireEvent.input(screen.getByPlaceholderText('agent@brokerage.com'), { target: { value: 'agent@brokerage.com' } });
}

// ── tests ──────────────────────────────────────────────────────────────────

describe('OfferModal preview', () => {
  it('blocks the preview with a validation error when the price is missing', () => {
    renderModal();
    const { spy } = openSpy();

    fireEvent.click(screen.getByRole('button', { name: /Preview/i }));

    expect(screen.getByText('Enter a valid purchase price.')).toBeInTheDocument();
    expect(spy).not.toHaveBeenCalled();
    expect(capturedBody).toBeNull();
  });


  it('opens the official PDF in a new tab without closing or reporting success', async () => {
    const { onClose, onSuccess } = renderModal();
    const { fakeWin, spy } = openSpy();

    fillPrice();
    fillOfficialFields();
    fireEvent.click(screen.getByRole('button', { name: /Preview/i }));

    // the tab opens synchronously (user gesture)
    expect(spy).toHaveBeenCalledWith('', '_blank');

    // single-transaction modal: send actions are locked while rendering
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Email Draft Offer/i })).toBeDisabled();
      expect(screen.getByRole('button', { name: /Send Official Envelope/i })).toBeDisabled();
    });

    // the request reaches msw (delivery can lag a beat behind the click);
    // only resolve once the controlled promise exists
    await waitFor(() => expect(resolvePreview).not.toBeNull());
    resolvePreview?.();

    await waitFor(() => {
      expect(fakeWin.location.href).toMatch(/^blob:/);
    });
    expect(capturedBody).toMatchObject({
      prospect_or_lead_id: 'lead-1',
      dialer_source: 'prospects',
      purchase_price: 150000,
      preview_mode: 'official',
    });
    expect(onClose).not.toHaveBeenCalled();
    expect(onSuccess).not.toHaveBeenCalled();

    // preview resolves -> the modal unlocks again
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Email Draft Offer/i })).toBeEnabled();
    });
  });

  it('draft preview sends preview_mode=draft and never forwards the agent signature flag', async () => {
    renderModal();
    openSpy();

    fillPrice();
    // turn the agent-signature toggle on — the draft preview must still send false
    fireEvent.click(screen.getByLabelText(/Require listing agent signature/));
    // switch the preview mode to draft
    fireEvent.click(screen.getByLabelText('Preview mode'));
    expect(screen.getByLabelText('Preview mode')).not.toBeChecked();

    fireEvent.click(screen.getByRole('button', { name: /Preview/i }));
    resolvePreview?.();

    await waitFor(() => {
      expect(capturedBody).toMatchObject({ preview_mode: 'draft' });
    });
    expect(capturedBody.require_agent_signature).toBe(false);
  });

  it('official preview forwards require_agent_signature when toggled on', async () => {
    renderModal();
    openSpy();

    fillPrice();
    fillOfficialFields();
    fireEvent.click(screen.getByLabelText(/Require listing agent signature/));
    fillAgentFields();

    fireEvent.click(screen.getByRole('button', { name: /Preview/i }));
    resolvePreview?.();

    await waitFor(() => {
      expect(capturedBody).toMatchObject({
        preview_mode: 'official',
        require_agent_signature: true,
      });
    });
  });

  it('sends the contract-language modifiers on an agent official envelope', async () => {
    render(
      <OfferModal
        isOpen
        prospectOrLeadId="agent-1"
        dialerSource="agents"
        defaultSellerName="John Smith"
        defaultEmail="seller@example.com"
        onClose={vi.fn()}
      />,
    );

    fillPrice();
    fireEvent.click(screen.getByLabelText(/Include earnest money \(EMD\)/));
    fireEvent.click(screen.getByLabelText(/Buyer pays agent fees/));
    fireEvent.click(screen.getByLabelText(/Included Items & Seller Belongings section/));

    fireEvent.click(screen.getByRole('button', { name: /Send Official Envelope/i }));

    await waitFor(() => expect(capturedSend).not.toBeNull());
    expect(capturedSend).toMatchObject({
      prospect_or_lead_id: 'agent-1',
      dialer_source: 'agents',
      purchase_price: 150000,
      seller_name: 'John Smith',
      seller_email: 'seller@example.com',
      include_emd: false,
      buyer_pays_agent_fees: false,
      include_included_items: false,
    });
    expect(capturedSend).not.toHaveProperty('seller_belongings_days');
  });

  it('sends seller belongings days when the included-items section is on', async () => {
    render(
      <OfferModal
        isOpen
        prospectOrLeadId="agent-1"
        dialerSource="agents"
        defaultSellerName="John Smith"
        defaultEmail="seller@example.com"
        onClose={vi.fn()}
      />,
    );

    fillPrice();
    fireEvent.input(screen.getByDisplayValue('30'), { target: { value: '45' } });
    fireEvent.click(screen.getByRole('button', { name: /Send Official Envelope/i }));

    await waitFor(() => expect(capturedSend).not.toBeNull());
    expect(capturedSend).toMatchObject({
      include_included_items: true,
      seller_belongings_days: 45,
    });
  });
});
