/**
 * frontend/src/pages/Leads.test.tsx
 *
 * Phase A1 vocabulary contract for the Leads pipeline page:
 *   1. LEAD_SOURCES carries the 'Facebook' marker (feeds the list-view Source
 *      column, the source filter, and analytics).
 *   2. The Facebook list ids are re-exported from the single definition in
 *      api/client.ts (no inline literals downstream).
 *   3. The source filter renders a 'Facebook' option once the list view is
 *      open (msw intercepts the single fetch gateway).
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/preact';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

import { Leads } from './Leads';
import {
  LEAD_SOURCES,
  FACEBOOK_LIST_ID,
  FACEBOOK_NO_ANSWER_LIST_ID,
} from '../hooks/useLeads';
import type { Lead } from '../lib/types';

function makeLead(overrides: Partial<Lead> = {}): Lead {
  return {
    id: 'lead-fb-1',
    source_url: null,
    address: '123 Main St',
    listed_price: 250000,
    arv_override: null,
    owner_name: 'John Smith',
    owner_phone: '+13145550111',
    owner_email: null,
    lead_source: 'Facebook',
    agent_id: null,
    list_id: 'prospect-facebook-list',
    facebook_ad_id: null,
    facebook_adset_id: null,
    facebook_adset_name: null,
    facebook_ad_name: null,
    ad_creative_media_type: null,
    ad_creative_label: null,
    beds: 3,
    baths: 2,
    sqft: 1500,
    year_built: 1990,
    dom: 5,
    price_cuts: null,
    raw_description: null,
    notes: null,
    kanban_stage: 'Ingested',
    estimated_repairs: null,
    hvac_condition: null,
    roof_condition: null,
    motivation_level: null,
    offer_type: null,
    loi_pdf_path: null,
    offer_submitted_at: null,
    contract_signed_at: null,
    verbal_offer_given_at: null,
    verbal_offer_given_by: null,
    next_follow_up_at: null,
    potential_contacts: null,
    last_inbound_call_at: null,
    created_at: '2026-09-15T00:00:00.000Z',
    updated_at: '2026-09-15T00:00:00.000Z',
    ...overrides,
  };
}

const server = setupServer(
  http.get('/api/leads', () =>
    HttpResponse.json({
      items: [makeLead()],
      total: 1,
      page: 1,
      per_page: 50,
      pages: 1,
    }),
  ),
);

beforeAll(() => server.listen());
afterAll(() => server.close());
afterEach(() => server.resetHandlers());

describe('Leads source vocabulary', () => {
  it('includes Facebook in LEAD_SOURCES', () => {
    expect(LEAD_SOURCES).toContain('Facebook');
  });

  it("includes Website in LEAD_SOURCES (website cash-offer signup)", () => {
    expect(LEAD_SOURCES).toContain('Website');
  });

  it('re-exports the Facebook list ids from the client definition', () => {
    expect(FACEBOOK_LIST_ID).toBe('prospect-facebook-list');
    expect(FACEBOOK_NO_ANSWER_LIST_ID).toBe('prospect-facebook-no-answer-list');
  });

  it('renders Facebook in the list-view source filter', async () => {
    render(<Leads />);

    fireEvent.click(await screen.findByTestId('view-mode-toggle'));

    expect(await screen.findByRole('option', { name: 'Facebook' })).toBeInTheDocument();
  });
});

describe('Facebook lead marker (A5 §2.1)', () => {
  it('badges a Facebook lead on its kanban card', async () => {
    render(<Leads />);

    const badge = await screen.findByTestId('facebook-source-badge');
    expect(badge).toHaveTextContent('Facebook');
  });

  it('does not badge leads from other sources', async () => {
    server.use(
      http.get('/api/leads', () =>
        HttpResponse.json({
          items: [makeLead({ lead_source: 'Zillow' })],
          total: 1,
          page: 1,
          per_page: 50,
          pages: 1,
        }),
      ),
    );

    render(<Leads />);
    await screen.findByText('123 Main St');

    expect(screen.queryByTestId('facebook-source-badge')).not.toBeInTheDocument();
  });
});

describe('Meta pending-address display', () => {
  it('titles a pending Meta lead by owner name instead of the sentinel address', async () => {
    server.use(
      http.get('/api/leads', () =>
        HttpResponse.json({
          items: [
            makeLead({
              address: '[Address Pending - Meta Lead]',
              owner_name: 'Theresa Clark',
            }),
          ],
          total: 1,
          page: 1,
          per_page: 100,
          pages: 1,
        }),
      ),
    );

    render(<Leads />);

    expect(await screen.findByText('Theresa Clark')).toBeInTheDocument();
    expect(screen.queryByText('[Address Pending - Meta Lead]')).not.toBeInTheDocument();
  });
});

describe('Leads pipeline pagination', () => {
  it('loads every API page so leads beyond the first page reach the board', async () => {
    server.use(
      http.get('/api/leads', ({ request }) => {
        const page = Number(new URL(request.url).searchParams.get('page') ?? '1');
        return HttpResponse.json({
          items: [
            makeLead({
              id: `lead-page-${page}`,
              address: `${page} Main St`,
              owner_name: null,
            }),
          ],
          total: 2,
          page,
          per_page: 100,
          pages: 2,
        });
      }),
    );

    render(<Leads />);

    expect(await screen.findByText('1 Main St')).toBeInTheDocument();
    expect(await screen.findByText('2 Main St')).toBeInTheDocument();
  });
});
