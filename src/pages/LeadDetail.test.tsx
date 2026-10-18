/**
 * frontend/src/pages/LeadDetail.test.tsx
 *
 * Owner-vs-Agent contract for the Lead Detail page. Off-market leads
 * (Meta/Facebook ad leads and prospects) have no listing agent, so the
 * Agent / Broker card must be replaced by the Owner card showing the seller's
 * name + phone. Agent listings keep the Agent / Broker card.
 *
 * useVoice is mocked (CallButton renders inside both cards); msw intercepts the
 * single fetch gateway.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/preact';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { Router } from 'wouter-preact';

vi.mock('../hooks/useVoice', () => ({
  useVoice: () => ({
    status: 'ready',
    isMuted: false,
    activeContact: null,
    makeCall: vi.fn(),
    hangup: vi.fn(),
    toggleMute: vi.fn(),
  }),
}));

// Mock only the ad-creative gateway so the media-render assertion is
// deterministic in CI — the real function returns a blob via msw +
// URL.createObjectURL, which is not reliably serialized across environments.
// Everything else in the client stays real (msw still serves the lead/agent).
vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client')>();
  return {
    ...actual,
    apiCreateLeadAdCreativeUrl: vi.fn(async () => 'blob:ad-creative'),
  };
});

import { LeadDetail } from './LeadDetail';
import type { Agent, Lead } from '../lib/types';

function makeLead(overrides: Partial<Lead> = {}): Lead {
  return {
    id: 'lead-1',
    call_count: 0,
    answered_count: 0,
    source_url: null,
    address: '[Address Pending - Meta Lead]',
    listed_price: null,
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
    beds: null,
    baths: null,
    sqft: null,
    year_built: null,
    dom: null,
    price_cuts: null,
    raw_description: null,
    notes: 'Condition: needs_minor_cosmetic_updates',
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

function makeAgent(): Agent {
  return {
    id: 'agent-1',
    full_name: 'Pat Broker',
    phone: '+13145559999',
    email: 'pat@example.com',
    state_licensed: true,
    license_number: 'MO-123',
    connection_status: 'Cold',
    last_contacted_at: null,
    source: 'Zillow',
    created_at: '2026-09-15T00:00:00.000Z',
    updated_at: '2026-09-15T00:00:00.000Z',
  };
}

const server = setupServer(
  http.get('/api/documents/lead/:id', () =>
    HttpResponse.json({ items: [], timelines: {} }),
  ),
  http.get('/api/twilio/call-logs', () => HttpResponse.json([])),
);

beforeAll(() => {
  server.listen();
  // jsdom does not implement object URLs; the mocked ad-creative helper does
  // not create one, but the hook revokes it on unmount.
  Object.defineProperty(URL, 'revokeObjectURL', {
    value: vi.fn(),
    configurable: true,
  });
});
afterAll(() => server.close());
afterEach(() => server.resetHandlers());

function renderDetail(lead: Lead) {
  server.use(
    http.get('/api/leads/:id', () => HttpResponse.json(lead)),
    http.get('/api/agents/:id', () => HttpResponse.json(makeAgent())),
  );
  return render(
    <Router>
      <LeadDetail params={{ id: lead.id }} />
    </Router>,
  );
}

describe('LeadDetail owner vs agent card', () => {
  it('shows the Owner card (not Agent / Broker) for a Facebook lead', async () => {
    renderDetail(makeLead({ lead_source: 'Facebook', agent_id: null }));

    expect(await screen.findByTestId('owner-card')).toBeInTheDocument();
    expect(screen.getByTestId('owner-name')).toHaveTextContent('John Smith');
    expect(
      screen.getByRole('button', { name: /\+13145550111/ }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Agent / Broker')).not.toBeInTheDocument();
  });

  it('shows the Owner card (not Agent / Broker) for a prospect', async () => {
    renderDetail(
      makeLead({
        lead_source: 'Drive for Dollars',
        kanban_stage: 'Prospect',
        agent_id: null,
      }),
    );

    expect(await screen.findByTestId('owner-card')).toBeInTheDocument();
    expect(screen.getByTestId('owner-name')).toHaveTextContent('John Smith');
    expect(screen.queryByText('Agent / Broker')).not.toBeInTheDocument();
  });

  it('keeps the Agent / Broker card for an agent listing', async () => {
    renderDetail(
      makeLead({
        lead_source: 'Zillow',
        kanban_stage: 'Agent Listing',
        agent_id: 'agent-1',
      }),
    );

    expect(await screen.findByText('Agent / Broker')).toBeInTheDocument();
    expect(screen.queryByTestId('owner-card')).not.toBeInTheDocument();
    // Non-Facebook leads never show an ad copy card.
    expect(screen.queryByTestId('ad-creative-card')).not.toBeInTheDocument();
  });

  it('renders the Meta ad copy card for an attributed Facebook lead', async () => {
    renderDetail(
      makeLead({
        lead_source: 'Facebook',
        facebook_adset_id: '1639231707800150',
        facebook_adset_name: 'AL/GA Videos - WW General',
        facebook_ad_name: 'WW Gen A',
        ad_creative_media_type: 'video',
        ad_creative_label: 'WW Gen A · AL/GA Videos - WW General',
      }),
    );

    expect(await screen.findByTestId('ad-creative-card')).toBeInTheDocument();
    expect(screen.getByTestId('ad-creative-label')).toHaveTextContent('WW Gen A');
    expect(await screen.findByTestId('ad-creative-video')).toBeInTheDocument();
  });

  it('hides the ad copy card for an unattributed Facebook lead', async () => {
    renderDetail(makeLead({ lead_source: 'Facebook', ad_creative_media_type: null }));

    expect(await screen.findByTestId('owner-card')).toBeInTheDocument();
    expect(screen.queryByTestId('ad-creative-card')).not.toBeInTheDocument();
  });

  it('opens the shared Offer modal from Send Official Offer with the lead prefilled', async () => {
    renderDetail(makeLead({ lead_source: 'Facebook', agent_id: null }));

    fireEvent.click(await screen.findByTestId('submit-offer-btn'));

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toBeInTheDocument();
    // Off-market lead → the Direct Cash flow, seller identity prefilled.
    expect(screen.getByText(/Send Direct Cash Offer/)).toBeInTheDocument();
    expect((screen.getByPlaceholderText('John & Jane Smith') as HTMLInputElement).value).toBe('John Smith');
    // Official-only mode: the draft action is a separate lead-detail button.
    expect(screen.queryByRole('button', { name: /Email Draft Offer/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Send Official Envelope/i })).toBeInTheDocument();
  });

  it('opens the draft-only Offer modal from Submit Draft Offer', async () => {
    renderDetail(makeLead({ lead_source: 'Facebook', agent_id: null, owner_email: 'seller@example.com' }));

    fireEvent.click(await screen.findByTestId('submit-draft-offer-btn'));

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toBeInTheDocument();
    // Draft-only mode: the official envelope is its own lead-detail button.
    expect(screen.getByRole('button', { name: /Email Draft Offer/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Send Official Envelope/i })).not.toBeInTheDocument();
  });
});
