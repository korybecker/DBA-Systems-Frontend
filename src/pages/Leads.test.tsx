/**
 * frontend/src/pages/Leads.test.tsx
 *
 * Contracts for the Leads pipeline page:
 *   1. LEAD_SOURCES carries the 'Facebook' marker (feeds the list-view Source
 *      column, the source filter, and analytics).
 *   2. The Facebook list ids are re-exported from the single definition in
 *      api/client.ts (no inline literals downstream).
 *   3. The board is fed by the dedicated GET /api/leads/board endpoint (one
 *      slim request), NOT by paging through /api/leads.
 *   4. The list view paginates server-side via /api/leads (pipeline_only).
 *   5. Meta pending-address display + Facebook badge still render.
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
import type { BoardLead, Lead } from '../lib/types';

function makeLead(overrides: Partial<Lead> = {}): Lead {
  return {
    id: 'lead-fb-1',
    call_count: 0,
    answered_count: 0,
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

/** Slim board card — mirrors the backend BoardLeadCard projection. */
function makeBoardCard(overrides: Partial<BoardLead> = {}): BoardLead {
  return {
    id: 'lead-fb-1',
    address: '123 Main St',
    owner_name: 'John Smith',
    listed_price: 250000,
    lead_source: 'Facebook',
    kanban_stage: 'Ingested',
    created_at: '2026-09-15T00:00:00.000Z',
    agent_id: null,
    agent_name: null,
    verbal_offer_given_at: null,
    ...overrides,
  };
}

function boardResponse(items: BoardLead[]) {
  return HttpResponse.json({ items, total: items.length });
}

function listResponse(items: Lead[]) {
  return HttpResponse.json({
    items,
    total: items.length,
    page: 1,
    per_page: 50,
    pages: 1,
  });
}

const server = setupServer(
  http.get('/api/leads/board', () => boardResponse([makeBoardCard()])),
  http.get('/api/leads', () => listResponse([makeLead()])),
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

describe('Board data source', () => {
  it('loads the board from the dedicated board endpoint without paging /api/leads', async () => {
    let listCalls = 0;
    server.use(
      http.get('/api/leads/board', () =>
        boardResponse([
          makeBoardCard({ id: 'b1', address: '1 Board St', owner_name: null }),
          makeBoardCard({ id: 'b2', address: '2 Board St', owner_name: null, kanban_stage: 'Under Contract' }),
        ]),
      ),
      http.get('/api/leads', () => {
        listCalls += 1;
        return listResponse([makeLead()]);
      }),
    );

    render(<Leads />);

    expect(await screen.findByText('1 Board St')).toBeInTheDocument();
    expect(await screen.findByText('2 Board St')).toBeInTheDocument();
    expect(listCalls).toBe(0);
  });

  it('server-paginates the list view via /api/leads with pipeline_only', async () => {
    const requested: URL[] = [];
    server.use(
      http.get('/api/leads', ({ request }) => {
        requested.push(new URL(request.url));
        return listResponse([makeLead()]);
      }),
    );

    render(<Leads />);
    fireEvent.click(await screen.findByTestId('view-mode-toggle'));
    await screen.findByText('123 Main St');

    expect(requested.length).toBeGreaterThan(0);
    expect(requested[0].searchParams.get('pipeline_only')).toBe('true');
    expect(requested[0].searchParams.get('per_page')).toBe('50');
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
      http.get('/api/leads/board', () => boardResponse([makeBoardCard({ lead_source: 'Zillow' })])),
    );

    render(<Leads />);
    await screen.findByText('123 Main St');

    expect(screen.queryByTestId('facebook-source-badge')).not.toBeInTheDocument();
  });
});

describe('Meta pending-address display', () => {
  it('titles a pending Meta lead by owner name instead of the sentinel address', async () => {
    server.use(
      http.get('/api/leads/board', () =>
        boardResponse([
          makeBoardCard({
            address: '[Address Pending - Meta Lead]',
            owner_name: 'Theresa Clark',
          }),
        ]),
      ),
    );

    render(<Leads />);

    expect(await screen.findByText('Theresa Clark')).toBeInTheDocument();
    expect(screen.queryByText('[Address Pending - Meta Lead]')).not.toBeInTheDocument();
  });
});

describe('Board agent grouping (one agent per stage)', () => {
  it('collapses an agent\'s multiple properties into one expandable card', async () => {
    server.use(
      http.get('/api/leads/board', () =>
        boardResponse([
          makeBoardCard({ id: 'd1', address: '10 Pine St', agent_id: 'agent-1', agent_name: 'Ann Agent', kanban_stage: 'Draft Sent' }),
          makeBoardCard({ id: 'd2', address: '20 Oak St', agent_id: 'agent-1', agent_name: 'Ann Agent', kanban_stage: 'Draft Sent' }),
          makeBoardCard({ id: 'd3', address: '30 Elm St', agent_id: 'agent-1', agent_name: 'Ann Agent', kanban_stage: 'Draft Sent' }),
        ]),
      ),
    );

    render(<Leads />);

    // One agent card (not three property cards), showing the property count.
    const cards = await screen.findAllByTestId('agent-group-card');
    expect(cards).toHaveLength(1);
    expect(screen.getByText('Ann Agent')).toBeInTheDocument();
    expect(screen.getByText('3 properties')).toBeInTheDocument();
    // Collapsed: the individual property titles are hidden.
    expect(screen.queryByText('10 Pine St')).not.toBeInTheDocument();

    // Expanding reveals each property, so no info is lost.
    fireEvent.click(screen.getByTestId('agent-group-toggle'));
    expect(await screen.findByText('10 Pine St')).toBeInTheDocument();
    expect(screen.getByText('20 Oak St')).toBeInTheDocument();
    expect(screen.getByText('30 Elm St')).toBeInTheDocument();
  });

  it('keeps agentless leads as individual cards', async () => {
    server.use(
      http.get('/api/leads/board', () =>
        boardResponse([
          makeBoardCard({ id: 'l1', address: '1 Solo St', agent_id: null, kanban_stage: 'Ingested' }),
          makeBoardCard({ id: 'l2', address: '2 Solo St', agent_id: null, kanban_stage: 'Ingested' }),
        ]),
      ),
    );

    render(<Leads />);

    expect(await screen.findByText('1 Solo St')).toBeInTheDocument();
    expect(screen.getByText('2 Solo St')).toBeInTheDocument();
    expect(screen.queryByTestId('agent-group-card')).not.toBeInTheDocument();
  });
});

describe('Verbal-offer badge (migration 054 retired its stage)', () => {
  it('badges a card whose lead has a verbal offer', async () => {
    server.use(
      http.get('/api/leads/board', () =>
        boardResponse([
          makeBoardCard({
            id: 'v1',
            address: '5 Verbal Way',
            kanban_stage: 'Ingested',
            verbal_offer_given_at: '2026-09-16T00:00:00.000Z',
          }),
        ]),
      ),
    );

    render(<Leads />);

    const badge = await screen.findByTestId('verbal-offer-badge');
    expect(badge).toHaveTextContent('Verbal');
  });

  it('does not badge a lead without a verbal offer', async () => {
    server.use(
      http.get('/api/leads/board', () =>
        boardResponse([makeBoardCard({ id: 'v2', address: '6 Quiet Rd', verbal_offer_given_at: null })]),
      ),
    );

    render(<Leads />);
    await screen.findByText('6 Quiet Rd');

    expect(screen.queryByTestId('verbal-offer-badge')).not.toBeInTheDocument();
  });
});
