/**
 * frontend/src/components/presenters/OfferModal.entity.test.tsx
 *
 * Documents-page mode contract tests for OfferModal:
 *
 *   1. entity-selector mode requires an entity OR manual entry before the
 *      action can fire (inline validation, no request dispatched).
 *   2. Manual entry sends no prospect_or_lead_id and forwards property_address.
 *   3. The per-generation document editor loads the UNTOUCHED base template
 *      (via POST /api/documenso/template-source), accepts edits, and forwards
 *      them as custom_html on the next request — without saving anything.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

import { OfferModal } from './OfferModal';

let capturedPreview: any = null;
let capturedSource: any = null;

const server = setupServer(
  http.post('/api/documenso/preview-offer', async ({ request }) => {
    capturedPreview = await request.json();
    return new HttpResponse('%PDF-1.4 preview bytes', {
      status: 200,
      headers: { 'Content-Type': 'application/pdf' },
    });
  }),
  http.post('/api/documenso/template-source', async ({ request }) => {
    capturedSource = await request.json();
    return HttpResponse.json({
      template_key: 'dts_purchase_agreement',
      html_content: '<html><body>BASE TEMPLATE</body></html>',
    });
  }),
);

beforeAll(() => server.listen());
afterAll(() => server.close());

beforeEach(() => {
  capturedPreview = null;
  capturedSource = null;
  // jsdom does not implement object URLs; install them without replacing the
  // URL constructor (msw resolves relative request URLs with `new URL(...)`).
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
  fireEvent.input(screen.getByPlaceholderText('John & Jane Smith'), { target: { value: 'Manual Seller' } });
  fireEvent.input(screen.getByPlaceholderText('seller@example.com'), { target: { value: 'manual@example.com' } });
}

describe('OfferModal documents-page entity selection', () => {
  it('blocks the action until an entity is selected or manual entry is chosen', () => {
    render(<OfferModal isOpen entitySelector onClose={vi.fn()} />);
    fillPrice();

    fireEvent.click(screen.getByRole('button', { name: /Preview/i }));

    expect(screen.getByText('Select a lead or agent, or switch to manual entry.')).toBeInTheDocument();
    expect(capturedPreview).toBeNull();
  });

  it('manual entry sends no entity id and forwards the property address', async () => {
    render(<OfferModal isOpen entitySelector onClose={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: /manual entry/i }));
    fillPrice();
    fillOfficialFields();
    fireEvent.input(screen.getByPlaceholderText('123 Main St, Nashville, TN 37201'), {
      target: { value: '789 Manual Rd, Nashville, TN 37201' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Preview/i }));

    await waitFor(() => expect(capturedPreview).not.toBeNull());
    expect(capturedPreview.prospect_or_lead_id).toBeUndefined();
    expect(capturedPreview.property_address).toBe('789 Manual Rd, Nashville, TN 37201');
    expect(capturedPreview.dialer_source).toBe('prospects');
  });
});

describe('OfferModal document editor', () => {
  it('loads the base template, captures edits, and sends them as custom_html', async () => {
    render(
      <OfferModal
        isOpen
        canEditDocument
        prospectOrLeadId="lead-1"
        dialerSource="prospects"
        onClose={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Customize for this document/i }));

    await waitFor(() => expect(screen.getByTestId('document-content-editor')).toBeInTheDocument());
    expect(capturedSource).toMatchObject({ dialer_source: 'prospects' });
    // The editor seeds with the untouched base body (head styles are hidden).
    expect((screen.getByTestId('document-content-editor') as HTMLTextAreaElement).value).toContain('BASE TEMPLATE');

    const editedBody = 'MY EDITED CLAUSE {{signature, r1}}';
    fireEvent.input(screen.getByTestId('document-content-editor'), { target: { value: editedBody } });

    fillPrice();
    fillOfficialFields();
    fireEvent.click(screen.getByRole('button', { name: /Preview/i }));

    await waitFor(() => expect(capturedPreview).not.toBeNull());
    // The static head/tail are re-attached verbatim around the edited body.
    expect(capturedPreview.custom_html).toBe(`<html><body>${editedBody}</body></html>`);
  });
});
