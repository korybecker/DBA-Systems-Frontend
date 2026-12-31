/**
 * frontend/src/pages/Leads.urlFilters.test.tsx
 *
 * Phase 5E.5 Leads URL-backed workspace filters: deep links, reloads and
 * back/forward state restore.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

import { Leads } from './Leads';

const lead = {
  id: 'lead-1',
  call_count: 0,
  answered_count: 0,
  source_url: null,
  address: '123 Main St',
  listed_price: 250000,
  arv_override: null,
  owner_name: 'John Smith',
  owner_phone: '+13145550111',
  owner_email: null,
  lead_source: 'Website',
  agent_id: null,
  list_id: null,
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
  kanban_stage: 'Under Contract',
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
} as any;

const server = setupServer(
  http.get('/api/leads/board', () => HttpResponse.json({ items: [], total: 0 })),
  http.get('/api/leads', () => HttpResponse.json({
    items: [lead], total: 1, page: 1, per_page: 50, pages: 1,
  })),
);

beforeAll(() => server.listen());
afterAll(() => server.close());
afterEach(() => server.resetHandlers());

describe('Leads URL-backed filters', () => {
  it('hydrates deep-linked filters on direct load and updates the URL on change', async () => {
    const requested: URL[] = [];
    server.use(
      http.get('/api/leads', ({ request }) => {
        requested.push(new URL(request.url));
        return HttpResponse.json({
          items: [lead], total: 1, page: 1, per_page: 50, pages: 1,
        });
      }),
    );
    window.history.replaceState(
      null,
      '',
      '/leads?view=list&opportunity_owner=mine&stage=Under%20Contract&source=Website&search=Main',
    );
    render(<Leads />);

    await screen.findByText('123 Main St');
    await waitFor(() => {
      expect(requested.length).toBeGreaterThan(0);
    });
    const first = requested[0];
    expect(first.searchParams.get('pipeline_only')).toBe('true');
    expect(first.searchParams.get('opportunity_owner')).toBe('mine');
    expect(first.searchParams.get('stage')).toBe('Under Contract');
    expect(first.searchParams.get('lead_source')).toBe('Website');
    expect(first.searchParams.get('search')).toBe('Main');

    fireEvent.change(screen.getByTestId('leads-opportunity-owner-filter'), {
      target: { value: 'unassigned' },
    });
    await waitFor(() => {
      expect(new URLSearchParams(window.location.search).get('opportunity_owner'))
        .toBe('unassigned');
    });
    expect(new URLSearchParams(window.location.search).get('stage')).toBe('Under Contract');
    expect(new URLSearchParams(window.location.search).get('source')).toBe('Website');
    expect(new URLSearchParams(window.location.search).get('search')).toBe('Main');

    window.history.replaceState(
      null,
      '',
      '/leads?view=list&opportunity_owner=mine&stage=Under%20Contract&source=Website&search=Main',
    );
    window.dispatchEvent(new PopStateEvent('popstate'));
    await waitFor(() => {
      const latest = requested[requested.length - 1];
      expect(latest.searchParams.get('opportunity_owner')).toBe('mine');
    });
  });
});
