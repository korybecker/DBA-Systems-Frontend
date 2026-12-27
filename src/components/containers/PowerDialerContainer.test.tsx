/**
 * frontend/src/components/containers/PowerDialerContainer.test.tsx
 *
 * A4 §3/§4/§2 contract for the power dialer's Facebook prospect queue:
 *
 *   1. The Facebook queues omit the stage='Prospect' filter (Ingested leads
 *      still load); every other list keeps it.
 *   2. No Answer on a Facebook-list lead PATCHes it onto the DIALABLE
 *      prospect-facebook-no-answer-list; a normal prospect list keeps the
 *      generic No Answer list.
 *   3. Second No Answer on a lead already on the Facebook list keeps it there.
 *   4. "Qualify to Lead" on an already-Ingested Facebook lead cleanly advances
 *      the queue pointer (the stage re-set is a backend no-op).
 *
 * useVoice is mocked (the container otherwise requires the TwilioVoice
 * provider); msw intercepts the single fetch gateway.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

import { PowerDialerContainer } from './PowerDialerContainer';
import {
  FACEBOOK_NO_ANSWER_LIST_ID,
  NO_ANSWER_LIST_ID,
  PROSPECT_CALL_AGAIN_LIST_ID,
  PROSPECT_NURTURE_LIST_ID,
} from '../../api/client';
import { authState } from '../../lib/auth';
import type { Lead } from '../../lib/types';

const voice = vi.hoisted(() => ({
  makeCall: vi.fn(),
  hangup: vi.fn(),
  toggleMute: vi.fn(),
  tagDisposition: vi.fn(),
  sendDTMF: vi.fn(),
  clearSentDigits: vi.fn(),
  sentDigits: [] as string[],
  // Mutable so tests can simulate an active call: the DTMF keypad and the
  // physical-keyboard mirror are only live while a call is
  // dialing/ringing/connected.
  status: 'ready',
}));

vi.mock('../../hooks/useVoice', () => ({
  useVoice: () => ({
    isMuted: false,
    ...voice,
  }),
}));

function makeLead(overrides: Partial<Lead> = {}): Lead {
  return {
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

let leads: Lead[] = [];
let agents: any[] = [];
let buyers: any[] = [];
let agentEvents: any[] = [];
let leadRequestUrls: string[] = [];
let agentRequestUrls: string[] = [];
let buyerRequestUrls: string[] = [];
let queueRequestBodies: any[] = [];
let queueReservationsByEntity: Map<string, string> = new Map();
let releasedReservationIds: string[] = [];
let patches: Array<{ path: string; body: any }> = [];
let buyerPosts: string[] = [];
let buyerMovePosts: Array<{ path: string; body: any }> = [];
let noAnswerPosts: Array<{ path: string; body: any }> = [];
let personalPhonePosts: Array<{ path: string; body: any }> = [];
let eventPosts: any[] = [];

function makeAgent(overrides: Record<string, any> = {}) {
  return {
    id: 'agent-1',
    full_name: 'Pat Broker',
    phone: '+13145559999',
    email: 'pat@example.com',
    connection_status: 'Cold',
    list_id: 'agent-active-deals-list',
    property_address: '10 Pine St',
    property_price: 25000000,
    property_source_url: null,
    ...overrides,
  };
}

function makeBuyer(overrides: Record<string, any> = {}) {
  return {
    id: 'buyer-1',
    full_name: 'Bailey Buyer',
    phone: '+13145550000',
    email: 'buyer@example.com',
    is_nationwide: false,
    markets: [{ city: 'Nashville', state: 'TN' }],
    facebook_url: null,
    source: 'Propwire',
    list_id: 'buyer-active-deals-list',
    notes: null,
    no_answer_count: 0,
    created_at: '2026-10-01T00:00:00.000Z',
    updated_at: '2026-10-01T00:00:00.000Z',
    ...overrides,
  };
}

const server = setupServer(
  http.post('/api/dialer/queue/next', async ({ request }) => {
    const body: any = await request.json();
    queueRequestBodies.push(body);
    const pool =
      body.entity_type === 'lead'
        ? leads
        : body.entity_type === 'agent'
          ? agents
          : buyers;
    const excluded = new Set<string>([
      ...(body.exclude_ids || []),
      ...queueReservationsByEntity.values(),
    ]);
    let filtered = pool.filter((item: any) => !excluded.has(item.id));
    if (body.list_id) {
      const byList = filtered.filter((item: any) => item.list_id === body.list_id);
      // Agent fixture lists historically didn't filter by list in this mock.
      filtered = byList.length > 0 || body.entity_type !== 'agent' ? byList : filtered;
    }
    if (body.mode === 'mine') {
      filtered = filtered.filter(
        (item: any) =>
          item.owner_operator_id === 'op-1' ||
          item.assigned_representative_id === 'op-1',
      );
    } else if (body.mode === 'shared' && body.entity_type !== 'lead') {
      filtered = filtered.filter(
        (item: any) =>
          !item.owner_operator_id && !item.assigned_representative_id,
      );
    }
    const contact = filtered[0];
    if (!contact) {
      return HttpResponse.json({
        entity_type: body.entity_type,
        contact: null,
        reservation: null,
      });
    }
    const reservation = {
      id: `res-${contact.id}`,
      entity_type: body.entity_type,
      entity_id: contact.id,
      operator_id: 'op-1',
      list_id: body.list_id ?? null,
      acquired_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + 180000).toISOString(),
    };
    queueReservationsByEntity.set(reservation.id, contact.id);
    return HttpResponse.json({
      entity_type: body.entity_type,
      contact,
      reservation,
    });
  }),
  http.post('/api/dialer/reservations/:id/release', ({ params }) => {
    releasedReservationIds.push(String(params.id));
    queueReservationsByEntity.delete(String(params.id));
    return HttpResponse.json({ released: true });
  }),
  http.post('/api/dialer/reservations/:id/renew', () =>
    HttpResponse.json({ renewed: true, expires_at: new Date().toISOString() }),
  ),
  http.get('/api/leads', ({ request }) => {
    const url = new URL(request.url);
    leadRequestUrls.push(url.toString());
    const listId = url.searchParams.get('list_id');
    const items = listId ? leads.filter((l) => l.list_id === listId) : leads;
    return HttpResponse.json({ items, total: items.length, page: 1, per_page: 50, pages: 1 });
  }),
  http.get('/api/agents', ({ request }) => {
    const url = new URL(request.url);
    agentRequestUrls.push(url.toString());
    return HttpResponse.json({ items: agents, total: agents.length, page: 1, per_page: 50, pages: 1 });
  }),
  http.get('/api/buyers', ({ request }) => {
    const url = new URL(request.url);
    buyerRequestUrls.push(url.toString());
    return HttpResponse.json({ items: buyers, total: buyers.length, page: 1, per_page: 50, pages: 1 });
  }),
  http.get('/api/buyers/:id/buy-boxes', () =>
    HttpResponse.json({ items: [], total: 0 }),
  ),
  http.get('/api/buyers/:id/buy-boxes/history', () => HttpResponse.json([])),
  http.get('/api/buyers/:id/market-attribution', ({ params }) =>
    HttpResponse.json({
      buyer_id: params.id,
      source: 'unspecified',
      nationwide: false,
      markets: [],
      preferred_zip_codes: [],
      excluded_zip_codes: [],
      counties: [],
      existing_markets: [],
      shadowed_inferred_markets: [],
    }),
  ),
  http.get('/api/prospects/lists', () =>
    HttpResponse.json([
      { id: 'agent-custom-list', name: 'Nashville Investors', list_type: 'AGENT', created_at: '2026-10-01T00:00:00.000Z' },
      { id: 'agent-custom-list-2', name: 'Follow Ups', list_type: 'AGENT', created_at: '2026-10-01T00:00:00.000Z' },
    ]),
  ),
  http.patch('/api/agents/:id', async ({ request, params }) => {
    const body: any = await request.json();
    patches.push({ path: `/api/agents/${params.id}`, body });
    const agent = agents.find((a) => a.id === params.id) ?? {};
    return HttpResponse.json({ ...agent, ...body });
  }),
  http.patch('/api/agents/:id/relationship', async ({ request, params }) => {
    const body: any = await request.json();
    patches.push({ path: `/api/agents/${params.id}/relationship`, body });
    const agent = agents.find((a) => a.id === params.id) ?? {};
    const status = body.status === 'Active Deals' ? 'Active' : body.status;
    return HttpResponse.json({
      ...agent,
      connection_status: status,
      relationship_status: status,
      list_id:
        status === 'Nurture'
          ? 'agent-nurture-list'
          : status === 'Active'
            ? 'agent-active-deals-list'
            : agent.list_id,
    });
  }),
  http.patch('/api/buyers/:id', async ({ request, params }) => {
    const body: any = await request.json();
    buyerMovePosts.push({ path: `/api/buyers/${params.id}`, body });
    const b = buyers.find((x) => x.id === params.id) ?? {};
    return HttpResponse.json({ ...b, ...body });
  }),
  http.patch('/api/buyers/:id/relationship', async ({ request, params }) => {
    const body: any = await request.json();
    buyerMovePosts.push({ path: `/api/buyers/${params.id}/relationship`, body });
    const b = buyers.find((x) => x.id === params.id) ?? {};
    return HttpResponse.json({
      ...b,
      relationship_status: body.status,
      list_id:
        body.status === 'Nurture'
          ? 'buyer-nurture-list'
          : body.status === 'Active'
            ? 'buyer-active-deals-list'
            : b.list_id,
    });
  }),
  http.get('/api/events', () => HttpResponse.json({ items: agentEvents })),
  http.get('/api/auth/operators', () => HttpResponse.json([])),
  http.post('/api/events', async ({ request }) => {
    eventPosts.push(await request.json());
    return HttpResponse.json({ id: 'event-1' }, { status: 201 });
  }),
  http.patch('/api/leads/:id/stage', async ({ request, params }) => {
    patches.push({ path: `/api/leads/${params.id}/stage`, body: await request.json() });
    return HttpResponse.json(leads.find((l) => l.id === params.id) ?? {});
  }),
  http.patch('/api/leads/:id', async ({ request, params }) => {
    patches.push({ path: `/api/leads/${params.id}`, body: await request.json() });
    return HttpResponse.json(leads.find((l) => l.id === params.id) ?? {});
  }),
  http.post('/api/buyers/from-lead/:id', ({ params }) => {
    buyerPosts.push(`/api/buyers/from-lead/${params.id}`);
    return HttpResponse.json({ id: 'buyer-1', full_name: 'John Smith' }, { status: 201 });
  }),
  http.post('/api/agents/:id/no-answer', async ({ request, params }) => {
    const body: any = await request.json();
    noAnswerPosts.push({ path: `/api/agents/${params.id}/no-answer`, body });
    const a = agents.find((x) => x.id === params.id) ?? {};
    return HttpResponse.json({
      ...a,
      list_id: 'agent-no-answer-list',
      no_answer_count: (a.no_answer_count ?? 0) + 1,
      description: body.description,
    });
  }),
  http.post('/api/agents/:id/personal-phone', async ({ request, params }) => {
    const body: any = await request.json();
    personalPhonePosts.push({ path: `/api/agents/${params.id}/personal-phone`, body });
    const a = agents.find((x) => x.id === params.id) ?? {};
    return HttpResponse.json({
      ...a,
      phone: body.phone,
      phone_type: 'direct',
      phone_secondary: a.phone_secondary ?? a.phone ?? null,
    });
  }),
  http.post('/api/buyers/:id/list', async ({ request, params }) => {
    const body: any = await request.json();
    buyerMovePosts.push({ path: `/api/buyers/${params.id}/list`, body });
    const b = buyers.find((x) => x.id === params.id) ?? {};
    return HttpResponse.json({
      ...b,
      id: params.id,
      list_id: body.list_id,
      notes: body.notes !== undefined ? body.notes : (b.notes ?? null),
      last_contacted_at: '2026-12-18T00:00:00.000Z',
    });
  }),
  http.post('/api/buyers/:id/no-answer', async ({ request, params }) => {
    const body: any = await request.json();
    buyerMovePosts.push({ path: `/api/buyers/${params.id}/no-answer`, body });
    const b = buyers.find((x) => x.id === params.id) ?? {};
    return HttpResponse.json({
      ...b,
      id: params.id,
      list_id: 'buyer-no-answer-list',
      no_answer_count: (b.no_answer_count ?? 0) + 1,
      notes: body.notes !== undefined ? body.notes : (b.notes ?? null),
      last_contacted_at: '2026-12-18T00:00:00.000Z',
    });
  }),
);

beforeAll(() => server.listen());
afterAll(() => server.close());
afterEach(() => {
  server.resetHandlers();
  leads = [];
  agents = [];
  buyers = [];
  agentEvents = [];
  leadRequestUrls = [];
  agentRequestUrls = [];
  buyerRequestUrls = [];
  queueRequestBodies = [];
  queueReservationsByEntity = new Map();
  releasedReservationIds = [];
  patches = [];
  buyerPosts = [];
  buyerMovePosts = [];
  noAnswerPosts = [];
  personalPhonePosts = [];
  eventPosts = [];
  voice.status = 'ready';
  voice.sentDigits = [];
  authState.value = {
    isAuthenticated: false,
    token: null,
    username: null,
    profile: null,
  };
  vi.clearAllMocks();
});

describe('PowerDialerContainer Facebook queue', () => {
  it('allocates the Facebook inbound queue without a stage filter', async () => {
    leads = [makeLead()];
    render(<PowerDialerContainer listId="prospect-facebook-list" />);

    await screen.findByTestId('dialer-address');
    const body = queueRequestBodies[queueRequestBodies.length - 1];
    expect(body.entity_type).toBe('lead');
    expect(body.list_id).toBe('prospect-facebook-list');
    expect(body.ad_hoc).toBe(false);
  });

  it('allocates other prospect queues through the backend shared queue', async () => {
    leads = [makeLead({ list_id: 'prospect-callbacks-list' })];
    render(<PowerDialerContainer listId="prospect-callbacks-list" />);

    await screen.findByTestId('dialer-address');
    const body = queueRequestBodies[queueRequestBodies.length - 1];
    expect(body.entity_type).toBe('lead');
    expect(body.list_id).toBe('prospect-callbacks-list');
    expect(body.mode).toBe('shared');
  });

  it('routes No Answer on a Facebook lead to the dialable Facebook list', async () => {
    leads = [makeLead({ list_id: 'prospect-facebook-list' })];
    render(<PowerDialerContainer listId="prospect-facebook-list" />);

    fireEvent.click(await screen.findByRole('button', { name: 'No Answer' }));

    await waitFor(() => expect(patches.length).toBe(1));
    expect(patches[0].path).toBe('/api/leads/lead-1');
    expect(patches[0].body).toEqual({ list_id: FACEBOOK_NO_ANSWER_LIST_ID });
  });

  it('routes No Answer on a normal prospect list to the generic list', async () => {
    leads = [makeLead({ id: 'lead-2', list_id: 'prospect-callbacks-list', address: '9 Elm St' })];
    render(<PowerDialerContainer listId="prospect-callbacks-list" />);

    fireEvent.click(await screen.findByRole('button', { name: 'No Answer' }));

    await waitFor(() => expect(patches.length).toBe(1));
    expect(patches[0].body).toEqual({ list_id: NO_ANSWER_LIST_ID });
  });

  it('keeps a second No Answer on the Facebook no-answer list', async () => {
    leads = [makeLead({ list_id: FACEBOOK_NO_ANSWER_LIST_ID, address: '55 Oak Ave' })];
    render(<PowerDialerContainer listId={FACEBOOK_NO_ANSWER_LIST_ID} />);

    fireEvent.click(await screen.findByRole('button', { name: 'No Answer' }));

    await waitFor(() => expect(patches.length).toBe(1));
    expect(patches[0].body).toEqual({ list_id: FACEBOOK_NO_ANSWER_LIST_ID });
  });

  it('Qualify to Lead advances the queue for an already-Ingested Facebook lead', async () => {
    leads = [
      makeLead({ id: 'lead-1', address: '123 Main St' }),
      makeLead({ id: 'lead-2', address: '9 Elm St' }),
    ];
    render(<PowerDialerContainer listId="prospect-facebook-list" />);

    expect(await screen.findByTestId('dialer-address')).toHaveTextContent('123 Main St');
    fireEvent.click(screen.getByRole('button', { name: 'Qualify to Lead' }));

    // The queue pointer advances even though the stage re-set is a no-op.
    expect(await screen.findByText('2 of 2')).toBeInTheDocument();
    expect(screen.getByTestId('dialer-address')).toHaveTextContent('9 Elm St');
    // The stage call still fires with the already-current stage, exercising
    // the backend no-op path that must not throw.
    await waitFor(() =>
      expect(
        patches.some(
          (p) => p.path === '/api/leads/lead-1/stage' && p.body.kanban_stage === 'Ingested',
        ),
      ).toBe(true),
    );
  });

  it('shows Qualify to Buyer on a buyer list and posts to /api/buyers/from-lead', async () => {
    leads = [makeLead({ id: 'lead-9', list_id: 'buyers-list', address: '5 Buyer Way' })];
    render(<PowerDialerContainer listId="buyers-list" isBuyerList={true} />);

    expect(await screen.findByTestId('dialer-address')).toHaveTextContent('5 Buyer Way');
    // Buyer lists swap the lead action for the buyer action.
    expect(screen.queryByRole('button', { name: 'Qualify to Lead' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Qualify to Buyer' }));

    await waitFor(() => expect(buyerPosts).toEqual(['/api/buyers/from-lead/lead-9']));
    expect(await screen.findByText(/Buyer qualified and sent to the Buyers page/)).toBeInTheDocument();
  });
  it('keeps Qualify to Buyer for a buyer-intent lead after a list move', async () => {
    // The lead left its buyer list for Nurture, so the route no longer carries
    // is_buyer_list; buyer_intent on the lead must still drive the action.
    leads = [
      makeLead({
        id: 'lead-10',
        list_id: PROSPECT_NURTURE_LIST_ID,
        buyer_intent: true,
        address: '7 Nurture Ln',
      }),
    ];
    render(<PowerDialerContainer listId={PROSPECT_NURTURE_LIST_ID} />);

    expect(await screen.findByTestId('dialer-address')).toHaveTextContent('7 Nurture Ln');
    expect(screen.getByRole('button', { name: 'Qualify to Buyer' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Send Cash Offer' })).toBeNull();
  });

  it('lets an employee qualify a buyer while seller offers stay hidden', async () => {
    authState.value = {
      isAuthenticated: true,
      token: 'token',
      username: 'employee',
      profile: { role: 'employee' } as any,
    };
    leads = [
      makeLead({
        id: 'lead-11',
        list_id: 'buyers-list',
        buyer_intent: true,
        address: '11 Employee Way',
      }),
    ];
    render(<PowerDialerContainer listId="buyers-list" isBuyerList={true} />);

    expect(await screen.findByTestId('dialer-address')).toHaveTextContent('11 Employee Way');
    expect(screen.getByRole('button', { name: 'Qualify to Buyer' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Send Cash Offer' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Qualify to Lead' })).toBeNull();
  });
});

describe('PowerDialerContainer prospect workflow moves', () => {
  it('moves a prospect to Nurture without creating an event', async () => {
    leads = [
      makeLead({
        id: 'lead-20',
        list_id: 'buyers-list',
        address: '20 Park Ave',
        kanban_stage: 'Prospect',
      }),
    ];
    render(<PowerDialerContainer listId="buyers-list" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Nurture' }));

    await waitFor(() => expect(patches.length).toBe(1));
    expect(patches[0]).toMatchObject({
      path: '/api/leads/lead-20',
      body: { list_id: PROSPECT_NURTURE_LIST_ID },
    });
    expect(eventPosts).toHaveLength(0);
  });

  it('does not demote an active-pipeline lead to Nurture', async () => {
    leads = [
      makeLead({
        id: 'lead-22',
        list_id: 'buyers-list',
        address: '22 Park Ave',
        kanban_stage: 'Ingested',
      }),
    ];
    render(<PowerDialerContainer listId="buyers-list" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Nurture' }));

    await waitFor(() => expect(patches.length).toBe(1));
    expect(patches[0]).toMatchObject({
      path: '/api/leads/lead-22',
      body: { notes: '' },
    });
    expect(patches[0].body.list_id).toBeUndefined();
    expect(eventPosts).toHaveLength(0);
  });

  it('moves a prospect to Call Again without creating an event', async () => {
    leads = [makeLead({ id: 'lead-21', list_id: 'buyers-list', address: '21 Park Ave' })];
    render(<PowerDialerContainer listId="buyers-list" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Call Again' }));

    await waitFor(() => expect(patches.length).toBe(1));
    expect(patches[0]).toMatchObject({
      path: '/api/leads/lead-21',
      body: { list_id: PROSPECT_CALL_AGAIN_LIST_ID },
    });
    expect(eventPosts).toHaveLength(0);
  });
});

describe('PowerDialerContainer agent qualify to Lead', () => {
  it('prompts for pocket listings, sends the selected ones to Leads, and promotes the agent', async () => {
    agents = [makeAgent()];
    leads = [
      makeLead({ id: 'listing-1', address: '10 Pine St', list_id: null, agent_id: 'agent-1', kanban_stage: 'Agent Listing' }),
      makeLead({ id: 'listing-2', address: '20 Cedar St', list_id: null, agent_id: 'agent-1', kanban_stage: 'Agent Listing' }),
    ];
    render(<PowerDialerContainer listId="agent-active-deals-list" isAgentList={true} />);

    // Wait for the agent's pocket listings to load before qualifying.
    await screen.findByText('10 Pine St');
    fireEvent.click(screen.getByRole('button', { name: 'Qualify to Lead' }));

    // The picker lists every pocket listing, all pre-selected.
    const modal = await screen.findByTestId('qualify-leads-modal');
    expect(within(modal).getByText('10 Pine St')).toBeInTheDocument();
    expect(within(modal).getByText('20 Cedar St')).toBeInTheDocument();

    // Deselect the second listing — only the first should be sent.
    const secondCheckbox = within(modal).getByText('20 Cedar St').closest('label')!.querySelector('input')!;
    fireEvent.click(secondCheckbox);

    fireEvent.click(within(modal).getByRole('button', { name: /Send 1 to Leads/ }));

    await waitFor(() =>
      expect(
        patches.some(
          (p) => p.path === '/api/leads/listing-1/stage' && p.body.kanban_stage === 'Ingested',
        ),
      ).toBe(true),
    );
    expect(patches.some((p) => p.path === '/api/leads/listing-2/stage')).toBe(false);
    // The agent is still moved to Active Deals.
    await waitFor(() =>
      expect(
        patches.some(
          (p) => p.path === '/api/agents/agent-1/relationship' && p.body.status === 'Active',
        ),
      ).toBe(true),
    );
    expect(await screen.findByText(/1 listing sent to Leads!/)).toBeInTheDocument();
  });

  it('falls back to the plain agent disposition when there are no pocket listings', async () => {
    agents = [makeAgent()];
    leads = [];
    render(<PowerDialerContainer listId="agent-active-deals-list" isAgentList={true} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Qualify to Lead' }));

    expect(screen.queryByTestId('qualify-leads-modal')).toBeNull();
    await waitFor(() =>
      expect(
        patches.some(
          (p) => p.path === '/api/agents/agent-1/relationship' && p.body.status === 'Active',
        ),
      ).toBe(true),
    );
  });
});

describe('PowerDialerContainer agent follow-up split', () => {
  it('moves the agent to Nurture without creating a calendar event', async () => {
    agents = [makeAgent({ connection_status: 'Cold', list_id: null })];
    render(<PowerDialerContainer listId="agent-active-deals-list" isAgentList={true} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Nurture' }));

    await waitFor(() =>
      expect(
        patches.some(
          (p) =>
            p.path === '/api/agents/agent-1/relationship' &&
            p.body.status === 'Nurture',
        ),
      ).toBe(true),
    );
    expect(eventPosts).toHaveLength(0);
  });

  it('explicitly sets Nurture even for a relationship that was Active', async () => {
    agents = [
      makeAgent({ connection_status: 'Active', relationship_status: 'Active', list_id: 'agent-active-deals-list' }),
    ];
    render(<PowerDialerContainer listId="agent-active-deals-list" isAgentList={true} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Nurture' }));

    await waitFor(() =>
      expect(
        patches.some(
          (p) =>
            p.path === '/api/agents/agent-1/relationship' &&
            p.body.status === 'Nurture',
        ),
      ).toBe(true),
    );
    expect(eventPosts).toHaveLength(0);
  });

  it('moves the agent to Call Again without changing its status or creating an event', async () => {
    agents = [makeAgent()];
    render(<PowerDialerContainer listId="agent-active-deals-list" isAgentList={true} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Call Again' }));

    await waitFor(() =>
      expect(
        patches.some(
          (p) =>
            p.path === '/api/agents/agent-1' &&
            p.body.list_id === 'agent-call-again-list' &&
            p.body.connection_status === undefined,
        ),
      ).toBe(true),
    );
    expect(eventPosts).toHaveLength(0);
  });

  it('keeps Nurture enabled when the agent already has a Pending follow-up', async () => {
    agents = [makeAgent()];
    agentEvents = [{ id: 'event-1', status: 'Pending' }];
    render(<PowerDialerContainer listId="agent-active-deals-list" isAgentList={true} />);

    const nurture = await screen.findByRole('button', { name: 'Nurture' });
    await waitFor(() => expect(nurture).not.toBeDisabled());
  });

  it('keeps Nurture enabled when the only event is completed', async () => {
    agents = [makeAgent()];
    agentEvents = [{ id: 'event-1', status: 'Completed' }];
    render(<PowerDialerContainer listId="agent-active-deals-list" isAgentList={true} />);

    const nurture = await screen.findByRole('button', { name: 'Nurture' });
    await waitFor(() => expect(nurture).not.toBeDisabled());
  });
});

describe('PowerDialerContainer agent No Answer', () => {
  it('records No Answer through the dedicated endpoint (never a list PATCH)', async () => {
    agents = [makeAgent({ list_id: 'agent-active-deals-list', no_answer_count: 0 })];
    render(<PowerDialerContainer listId="agent-active-deals-list" isAgentList={true} />);

    fireEvent.click(await screen.findByRole('button', { name: 'No Answer' }));

    await waitFor(() => expect(noAnswerPosts.length).toBe(1));
    expect(noAnswerPosts[0].path).toBe('/api/agents/agent-1/no-answer');
    // The counter increment is server-side; the dialer must not PATCH the list.
    expect(patches.filter((p) => p.path === '/api/agents/agent-1')).toHaveLength(0);
  });

  it('hides the No Answer action at the monotonic attempt cap', async () => {
    agents = [makeAgent({ list_id: 'agent-no-answer-list', no_answer_count: 2 })];
    render(<PowerDialerContainer listId="agent-no-answer-list" isAgentList={true} />);

    await screen.findByTestId('dialer-address');
    expect(screen.queryByRole('button', { name: 'No Answer' })).toBeNull();
    // The caller is forced to resolve via follow-up or trash.
    expect(screen.getByRole('button', { name: 'Follow-up' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Dead' })).toBeInTheDocument();
  });
});

describe('PowerDialerContainer agent custom campaign list', () => {
  it('moves the dialed agent into the selected custom list', async () => {
    agents = [makeAgent({ list_id: 'agent-custom-list' })];
    render(<PowerDialerContainer listId="agent-custom-list" isAgentList={true} />);

    const select = await screen.findByTestId('dialer-custom-list-picker');
    // The picker mounts before the list fetch settles; wait for the option.
    await screen.findByRole('option', { name: 'Follow Ups' });
    fireEvent.change(select, { target: { value: 'agent-custom-list-2' } });

    await waitFor(() =>
      expect(
        patches.some(
          (p) => p.path === '/api/agents/agent-1' && p.body.list_id === 'agent-custom-list-2',
        ),
      ).toBe(true),
    );
    expect(await screen.findByText(/Moved to Follow Ups/)).toBeInTheDocument();
  });
});

describe('PowerDialerContainer directory agent personal phone', () => {
  it('saves a directory agent personal phone and switches the dial target', async () => {
    server.use(
      http.get('/api/prospects/lists', () =>
        HttpResponse.json([
          {
            id: 'dir-list-1',
            name: 'Nashville, TN',
            list_type: 'AGENT',
            is_directory: true,
            created_at: '2026-10-01T00:00:00.000Z',
          },
        ]),
      ),
    );
    agents = [
      makeAgent({
        id: 'agent-dir-1',
        full_name: 'Dana Directory',
        phone: '+13145550000',
        phone_type: 'directory',
        list_id: 'dir-list-1',
      }),
    ];
    render(<PowerDialerContainer listId="dir-list-1" isAgentList={true} />);

    const input = await screen.findByTestId('agent-personal-phone-input');
    // Flush the queue draft-sync effect so typing is not overwritten by the
    // initial directory-agent phoneDraft reset.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    fireEvent.input(input, { target: { value: '(615) 555-0199' } });
    await waitFor(() => expect((input as HTMLInputElement).value).toBe('(615) 555-0199'));
    fireEvent.click(screen.getByTestId('save-personal-phone-button'));

    await waitFor(() => expect(personalPhonePosts.length).toBe(1));
    expect(personalPhonePosts[0]).toEqual({
      path: '/api/agents/agent-dir-1/personal-phone',
      body: { phone: '(615) 555-0199' },
    });
    expect(await screen.findByTestId('personal-phone-save-message')).toHaveTextContent(
      'Personal phone saved.',
    );
    // The queue entity is patched so the dial button uses the personal number.
    expect(
      screen.getByRole('button', { name: /Call \(615\) 555-0199/ }),
    ).toBeInTheDocument();
  });

  it('shows the personal phone editor when the agent belongs to a directory list', async () => {
    server.use(
      http.get('/api/prospects/lists', () =>
        HttpResponse.json([
          {
            id: 'dir-list-2',
            name: 'Saint Louis, MO',
            list_type: 'AGENT',
            is_directory: true,
            created_at: '2026-10-01T00:00:00.000Z',
          },
        ]),
      ),
    );
    agents = [
      makeAgent({
        id: 'agent-dir-2',
        phone: '+13145550000',
        phone_type: null,
        list_id: 'dir-list-2',
      }),
    ];
    render(<PowerDialerContainer listId="dir-list-2" isAgentList={true} />);

    expect(await screen.findByTestId('agent-personal-phone-input')).toBeInTheDocument();
  });

  it('hides the personal phone editor for regular agents', async () => {
    agents = [
      makeAgent({
        id: 'agent-reg-1',
        phone_type: 'direct',
        list_id: 'agent-custom-list',
      }),
    ];
    render(<PowerDialerContainer listId="agent-custom-list" isAgentList={true} />);

    await screen.findByTestId('dialer-address');
    await screen.findByRole('option', { name: 'Follow Ups' });
    expect(screen.queryByTestId('agent-personal-phone-input')).toBeNull();
  });
});

describe('PowerDialerContainer filtered All (ad-hoc) queue', () => {
  it('loads agents by market with no list_id and excludes City/State lists', async () => {
    agents = [makeAgent({ connection_status: 'Cold', list_id: null })];
    render(
      <PowerDialerContainer
        listId="all"
        isAgentList={true}
        adHoc={true}
        market="Nashville, TN"
      />,
    );

    await screen.findByTestId('dialer-address');
    const body = queueRequestBodies[queueRequestBodies.length - 1];
    expect(body.entity_type).toBe('agent');
    expect(body.ad_hoc).toBe(true);
    expect(body.market).toBe('Nashville, TN');
    expect(body.list_id).toBeNull();
    expect(body.mode).toBe('shared');
  });

  it('hides No Answer and Call Again in ad-hoc mode', async () => {
    agents = [makeAgent({ connection_status: 'Cold', list_id: null })];
    render(
      <PowerDialerContainer
        listId="all"
        isAgentList={true}
        adHoc={true}
        market="Nashville, TN"
      />,
    );

    await screen.findByTestId('dialer-address');
    expect(screen.queryByRole('button', { name: 'No Answer' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Call Again' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Nurture' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Follow-up' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Qualify to Lead' })).toBeInTheDocument();
  });

  it('loads buyers with every All-view filter and no list_id', async () => {
    buyers = [makeBuyer()];
    render(
      <PowerDialerContainer
        listId="all"
        isBuyerEntity={true}
        adHoc={true}
        market="Nashville, TN"
        search="Bailey"
        buyerType="cash"
        buyerSource="Propwire"
      />,
    );

    await screen.findByTestId('dialer-address');
    const body = queueRequestBodies[queueRequestBodies.length - 1];
    expect(body.entity_type).toBe('buyer');
    expect(body.ad_hoc).toBe(true);
    expect(body.market).toBe('Nashville, TN');
    expect(body.list_id).toBeNull();
    expect(body.filters.search).toBe('Bailey');
    expect(body.filters.buyer_type).toBe('cash');
    expect(body.filters.source).toBe('Propwire');
  });

  it('loads prospects by market, stage and seller intent with no list_id', async () => {
    leads = [
      makeLead({
        id: 'lead-adhoc-1',
        list_id: null,
        address: '1 Music Row',
        kanban_stage: 'Prospect',
      }),
    ];
    render(
      <PowerDialerContainer listId="all" adHoc={true} market="Nashville, TN" />,
    );

    await screen.findByTestId('dialer-address');
    const body = queueRequestBodies[queueRequestBodies.length - 1];
    expect(body.entity_type).toBe('lead');
    expect(body.ad_hoc).toBe(true);
    expect(body.market).toBe('Nashville, TN');
    expect(body.list_id).toBeNull();
  });

  it('refuses to load an ad-hoc queue with no filter', async () => {
    render(<PowerDialerContainer listId="all" isAgentList={true} adHoc={true} />);

    expect(
      await screen.findByText(/Select at least one filter on the All view/),
    ).toBeInTheDocument();
    expect(queueRequestBodies).toHaveLength(0);
  });

  it('loads the next batch incrementally instead of stopping at the first batch', async () => {
    leads = [
      makeLead({ id: 'p1', address: '1 First St', kanban_stage: 'Prospect' }),
      makeLead({ id: 'p2', address: '2 First St', kanban_stage: 'Prospect' }),
      makeLead({ id: 'p3', address: '3 Second St', kanban_stage: 'Prospect' }),
      makeLead({ id: 'p4', address: '4 Second St', kanban_stage: 'Prospect' }),
    ];

    render(
      <PowerDialerContainer listId="all" adHoc={true} market="Nashville, TN" />,
    );

    expect(await screen.findByTestId('dialer-address')).toHaveTextContent('1 First St');
    await waitFor(() => expect(screen.getByText('1 of 3')).toBeInTheDocument());
    // Advancing into the prefetch threshold acquires the next reserved batch.
    fireEvent.click(screen.getByTestId('dialer-forward-button'));
    await waitFor(() => expect(screen.getByText('2 of 4')).toBeInTheDocument());
  });
});

describe('PowerDialerContainer buyer dialer notes and Active Deals', () => {
  it('shows persisted buyer notes and sends the buyer to Active Deals with the notes draft', async () => {
    buyers = [
      makeBuyer({
        id: 'buyer-7',
        list_id: 'buyer-nurture-list',
        notes: 'Original note',
      }),
    ];
    render(<PowerDialerContainer listId="buyer-nurture-list" isBuyerEntity={true} />);

    expect(await screen.findByTestId('dialer-address')).toHaveTextContent('Bailey Buyer');
    const notes = screen.getByPlaceholderText('Notes during the call…') as HTMLTextAreaElement;
    await waitFor(() => expect(notes.value).toBe('Original note'));

    fireEvent.input(notes, { target: { value: 'Qualified — cash buyer in Nashville' } });
    await waitFor(() => expect(notes.value).toBe('Qualified — cash buyer in Nashville'));
    fireEvent.click(screen.getByTestId('send-to-active-deals-btn'));

    await waitFor(() => expect(buyerMovePosts).toHaveLength(2));
    expect(buyerMovePosts[0].path).toBe('/api/buyers/buyer-7');
    expect(buyerMovePosts[0].body.notes.length).toBeGreaterThan(0);
    expect(buyerMovePosts[1].path).toBe('/api/buyers/buyer-7/relationship');
    expect(buyerMovePosts[1].body).toEqual({ status: 'Active' });
    expect(await screen.findByText(/Buyer relationship set to Active/)).toBeInTheDocument();
  });

  it('disables Set Relationship Active when the buyer relationship is already Active', async () => {
    buyers = [makeBuyer({ id: 'buyer-8', list_id: 'buyer-active-deals-list', relationship_status: 'Active' })];
    render(<PowerDialerContainer listId="buyer-active-deals-list" isBuyerEntity={true} />);

    await screen.findByTestId('dialer-address');
    const btn = screen.getByTestId('send-to-active-deals-btn') as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    expect(btn).toHaveTextContent('Relationship Active');
  });

  it('persists buyer notes with Nurture/Call Again moves', async () => {
    buyers = [makeBuyer({ id: 'buyer-9', list_id: 'buyer-nurture-list' })];
    render(<PowerDialerContainer listId="buyer-nurture-list" isBuyerEntity={true} />);

    await screen.findByTestId('dialer-address');
    // Flush the queue notes effect so the draft starts from the loaded entity.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    const notes = screen.getByPlaceholderText('Notes during the call…') as HTMLTextAreaElement;
    fireEvent.input(notes, { target: { value: 'Call next week' } });
    await waitFor(() => expect(notes.value).toBe('Call next week'));
    fireEvent.click(screen.getByRole('button', { name: 'Call Again' }));

    await waitFor(() => expect(buyerMovePosts).toHaveLength(1));
    expect(buyerMovePosts[0].path).toBe('/api/buyers/buyer-9/list');
    expect(buyerMovePosts[0].body).toEqual({
      list_id: 'buyer-call-again-list',
      notes: 'Call next week',
    });
  });

  it('persists buyer notes with No Answer', async () => {
    buyers = [makeBuyer({ id: 'buyer-10', list_id: 'buyer-nurture-list' })];
    render(<PowerDialerContainer listId="buyer-nurture-list" isBuyerEntity={true} />);

    await screen.findByTestId('dialer-address');
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    const notes = screen.getByPlaceholderText('Notes during the call…') as HTMLTextAreaElement;
    fireEvent.input(notes, { target: { value: 'Left voicemail' } });
    await waitFor(() => expect(notes.value).toBe('Left voicemail'));
    fireEvent.click(screen.getByRole('button', { name: 'No Answer' }));

    await waitFor(() => expect(buyerMovePosts).toHaveLength(1));
    expect(buyerMovePosts[0].path).toBe('/api/buyers/buyer-10/no-answer');
    expect(buyerMovePosts[0].body.notes).toBe('Left voicemail');
  });
});

describe('PowerDialerContainer in-call DTMF keypad', () => {
  it('sends DTMF when a keypad key is pressed during a call', async () => {
    leads = [makeLead({ list_id: 'prospect-callbacks-list' })];
    voice.status = 'connected';
    render(<PowerDialerContainer listId="prospect-callbacks-list" />);

    await screen.findByTestId('dialer-address');
    fireEvent.click(screen.getByTestId('dialer-keypad-toggle'));
    fireEvent.click(await screen.findByTestId('dialer-keypad-1'));
    fireEvent.click(screen.getByTestId('dialer-keypad-hash'));

    expect(voice.sendDTMF).toHaveBeenNthCalledWith(1, '1');
    expect(voice.sendDTMF).toHaveBeenNthCalledWith(2, '#');
  });

  it('maps physical keyboard digits to DTMF while on a call (Shift allowed)', async () => {
    leads = [makeLead({ list_id: 'prospect-callbacks-list' })];
    voice.status = 'connected';
    render(<PowerDialerContainer listId="prospect-callbacks-list" />);
    await screen.findByTestId('dialer-address');

    fireEvent.keyDown(window, { key: '5' });
    fireEvent.keyDown(window, { key: '*', shiftKey: true });
    fireEvent.keyDown(window, { key: '#' });

    expect(voice.sendDTMF).toHaveBeenNthCalledWith(1, '5');
    expect(voice.sendDTMF).toHaveBeenNthCalledWith(2, '*');
    expect(voice.sendDTMF).toHaveBeenNthCalledWith(3, '#');
  });

  it('does not send DTMF while the operator is typing in a field', async () => {
    leads = [makeLead({ list_id: 'prospect-callbacks-list' })];
    voice.status = 'connected';
    render(<PowerDialerContainer listId="prospect-callbacks-list" />);
    await screen.findByTestId('dialer-address');

    const notes = screen.getByPlaceholderText('Notes during the call…');
    (notes as HTMLTextAreaElement).focus();
    fireEvent.keyDown(notes, { key: '9' });

    expect(voice.sendDTMF).not.toHaveBeenCalled();
  });

  it('does not send DTMF when no call is active', async () => {
    leads = [makeLead({ list_id: 'prospect-callbacks-list' })];
    voice.status = 'ready';
    render(<PowerDialerContainer listId="prospect-callbacks-list" />);
    await screen.findByTestId('dialer-address');

    fireEvent.keyDown(window, { key: '1' });

    expect(voice.sendDTMF).not.toHaveBeenCalled();
  });
});

describe('PowerDialerContainer buyer follow-ups (Task 0.6)', () => {
  it('shows Follow-up on the buyer dialer and schedules a callback without losing notes or queue position', async () => {
    buyers = [
      makeBuyer({
        id: 'buyer-11',
        full_name: 'Bailey Buyer',
        list_id: 'buyer-nurture-list',
        notes: 'Old note',
      }),
      makeBuyer({
        id: 'buyer-12',
        full_name: 'Second Buyer',
        list_id: 'buyer-nurture-list',
      }),
    ];
    render(<PowerDialerContainer listId="buyer-nurture-list" isBuyerEntity={true} />);

    expect(await screen.findByTestId('dialer-address')).toHaveTextContent('Bailey Buyer');
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });

    const notes = screen.getByPlaceholderText(/Notes during the call/) as HTMLTextAreaElement;
    fireEvent.input(notes, { target: { value: 'Call Friday about financing' } });
    await waitFor(() => expect(notes.value).toBe('Call Friday about financing'));

    // Buyers now get first-class Follow-up (previously hidden via showFollowUp).
    fireEvent.click(screen.getByRole('button', { name: 'Follow-up' }));
    await screen.findByTestId('follow-up-modal');

    fireEvent.input(screen.getByTestId('follow-up-date-input'), {
      target: { value: '2026-12-25' },
    });
    fireEvent.input(screen.getByTestId('follow-up-time-input'), {
      target: { value: '10:30' },
    });
    fireEvent.input(screen.getByTestId('follow-up-notes-textarea'), {
      target: { value: 'Buyer callback notes' },
    });
    fireEvent.click(screen.getByTestId('follow-up-confirm-btn'));

    await waitFor(() => expect(eventPosts).toHaveLength(1));
    expect(eventPosts[0]).toEqual({
      lead_id: null,
      agent_id: null,
      buyer_id: 'buyer-11',
      event_time: '2026-12-25T10:30:00',
      notes: 'Buyer callback notes',
      assigned_operator_id: null,
    });

    // Phase 1: scheduling a follow-up saves the dialer notes but does NOT
    // change relationship status, ownership, or list/campaign membership.
    await waitFor(() => expect(buyerMovePosts).toHaveLength(1));
    expect(buyerMovePosts[0].path).toBe('/api/buyers/buyer-11');
    expect(buyerMovePosts[0].body).toEqual({
      notes: 'Call Friday about financing',
    });
    expect(
      buyerMovePosts.some((p) => p.path.endsWith('/list') || p.path.endsWith('/relationship')),
    ).toBe(false);

    // Queue navigation preserved: still on the same buyer, notes kept, success
    // banner + Next Lead available instead of auto-advancing.
    expect(await screen.findByText(/Follow-up Scheduled Successfully!/)).toBeInTheDocument();
    expect(screen.getByTestId('dialer-address')).toHaveTextContent('Bailey Buyer');
    expect(notes.value).toBe('Call Friday about financing');
    expect(screen.getByRole('button', { name: /Next Lead/ })).toBeInTheDocument();
  });
});

describe('PowerDialerContainer shared-queue reservations and modes (migration 089)', () => {
  it('releases the previous contact reservation when advancing and excludes allocated ids', async () => {
    agents = [
      makeAgent({ id: 'agent-1', list_id: 'agent-active-deals-list' }),
      makeAgent({ id: 'agent-2', list_id: 'agent-active-deals-list' }),
    ];
    render(<PowerDialerContainer listId="agent-active-deals-list" isAgentList={true} />);

    await screen.findByTestId('dialer-address');
    expect(queueRequestBodies[0]).toMatchObject({
      entity_type: 'agent',
      list_id: 'agent-active-deals-list',
      mode: 'shared',
    });
    fireEvent.click(screen.getByTestId('dialer-forward-button'));
    await waitFor(() => expect(screen.getByText('2 of 2')).toBeInTheDocument());
    await waitFor(() =>
      expect(releasedReservationIds).toContain('res-agent-1'),
    );
  });

  it('sends mine and coverage queue modes to the backend allocator', async () => {
    authState.value = {
      ...authState.value,
      isAuthenticated: true,
      token: 'token',
      username: 'mgr',
      profile: {
        id: 'op-1',
        username: 'mgr',
        role: 'manager',
        first_name: 'Manny',
        last_name: 'Manager',
        organization_id: 'org-1',
      } as any,
    };
    server.use(
      http.get('/api/auth/operators', () =>
        HttpResponse.json([
          { id: 'op-1', username: 'mgr', display_name: 'Manny Manager', role: 'manager' },
          { id: 'op-2', username: 'rita', display_name: 'Rita Rep', role: 'employee' },
        ]),
      ),
    );
    agents = [
      makeAgent({ id: 'agent-1', list_id: 'agent-active-deals-list' }),
      makeAgent({ id: 'agent-2', list_id: 'agent-active-deals-list', owner_operator_id: 'op-1' }),
      makeAgent({ id: 'agent-3', list_id: 'agent-active-deals-list', owner_operator_id: 'op-2' }),
    ];
    render(<PowerDialerContainer listId="agent-active-deals-list" isAgentList={true} />);

    await screen.findByTestId('dialer-queue-mode-select');
    fireEvent.change(screen.getByTestId('dialer-queue-mode-select'), {
      target: { value: 'mine' },
    });
    await waitFor(() =>
      expect(queueRequestBodies.some((b) => b.mode === 'mine')).toBe(true),
    );

    fireEvent.change(screen.getByTestId('dialer-queue-mode-select'), {
      target: { value: 'owner' },
    });
    await screen.findByTestId('dialer-owner-queue-select');
    fireEvent.change(screen.getByTestId('dialer-owner-queue-select'), {
      target: { value: 'op-2' },
    });
    await waitFor(() =>
      expect(
        queueRequestBodies.some(
          (b) => b.mode === 'owner' && b.owner_operator_id === 'op-2',
        ),
      ).toBe(true),
    );
  });
});
