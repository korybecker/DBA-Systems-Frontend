/**
 * frontend/src/components/presenters/MessagesPresenter.test.tsx
 *
 * Integration tests for the SMS Messages surface through the real
 * useSmsThreads hook (msw intercepts the single fetch gateway):
 *
 *   1. The rail renders Prospect / Agent / Buyer kind labels (text, not
 *      just colors) plus icons, per the distinguishability requirement.
 *   2. Selecting a conversation loads its thread; the thread header and each
 *      bubble's meta line carry the kind label.
 *   3. A closed (opted-out) thread shows the DNC alert + re-consent action
 *      and disables the composer.
 *   4. Selecting a conversation fires POST /read and zeroes its unread badge.
 *   5. A /messages?contact= deep link resolves an outbound-only thread via
 *      the entity lookup even though the rail hides batch-only outreach, and
 *      opens a draft thread (composer reachable) when no thread exists yet.
 *   6. The batch composer shows the audience picker + template list and
 *      surfaces the queued/skipped result table.
 *
 * msw/node with relative request URLs (the OfferModal.test.tsx contract);
 * controlled responses use plain string bodies where a Blob would break
 * jsdom's stream() requirement (not needed here — all JSON).
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

import { MessagesPresenter, type MessagesPresenterProps } from './MessagesPresenter';
import { useSmsThreads, type UseSmsThreadsResult } from '../../hooks/useSmsThreads';
import type { SmsConversation, SmsMessage } from '../../lib/types';

// ── fixtures ────────────────────────────────────────────────────────────────

const convProspect: SmsConversation = {
  id: 'conv-1',
  entity_kind: 'prospect',
  entity_id: 'lead-1',
  contact_name: 'John Smith',
  contact_phone: '+13145550111',
  status: 'open',
  unread_count: 2,
  last_message_at: '2026-08-20T14:00:00.000Z',
  last_message_body: 'Hi, still available?',
  last_message_direction: 'inbound',
  opted_out_at: null,
};

const convAgent: SmsConversation = {
  id: 'conv-2',
  entity_kind: 'agent',
  entity_id: 'agent-1',
  contact_name: 'Jane Broker',
  contact_phone: '+13145550222',
  status: 'closed',
  unread_count: 0,
  last_message_at: '2026-08-19T10:00:00.000Z',
  last_message_body: 'STOP',
  last_message_direction: 'inbound',
  opted_out_at: '2026-08-19T10:00:00.000Z',
};

const convBuyer: SmsConversation = {
  id: 'conv-3',
  entity_kind: 'buyer',
  entity_id: 'buyer-1',
  contact_name: 'Mark Investor',
  contact_phone: '+13145550333',
  status: 'open',
  unread_count: 0,
  last_message_at: '2026-08-18T09:00:00.000Z',
  last_message_body: 'Send me deals in Nashville',
  last_message_direction: 'inbound',
  opted_out_at: null,
};

// An outbound-only thread from a batch blast: no reply yet, so the rail
// excludes it from the feed; the deep-link entity lookup resolves it.
const convProspectOutbound: SmsConversation = {
  id: 'conv-out',
  entity_kind: 'prospect',
  entity_id: 'lead-out',
  contact_name: 'Sarah Owner',
  contact_phone: '+13145550999',
  status: 'open',
  unread_count: 0,
  last_message_at: '2026-08-20T09:00:00.000Z',
  last_message_body: 'Hi Sarah, Driven By Assets checking in on your property.',
  last_message_direction: 'outbound',
  opted_out_at: null,
};

const msgsFor1: SmsMessage[] = [
  {
    id: 'm-1',
    conversation_id: 'conv-1',
    direction: 'inbound',
    body: 'Hi, still available?',
    status: 'sent',
    created_at: '2026-08-20T14:00:00.000Z',
    num_media: 0,
    media: [],
  },
];

const msgsForOut: SmsMessage[] = [
  {
    id: 'm-out-1',
    conversation_id: 'conv-out',
    direction: 'outbound',
    body: 'Hi Sarah, Driven By Assets checking in on your property.',
    status: 'sent',
    created_at: '2026-08-20T09:00:00.000Z',
    num_media: 0,
    media: [],
  },
];

// ── msw ────────────────────────────────────────────────────────────────────

let readCalls: string[] = [];
let batchCalls: any[] = [];
let sendCalls: any[] = [];

const server = setupServer(
  http.get('/api/sms/conversations', ({ request }) => {
    const url = new URL(request.url);
    const entityKind = url.searchParams.get('entity_kind');
    const entityId = url.searchParams.get('entity_id');
    if (entityKind && entityId) {
      // Deep-link entity lookup — resolves the outbound-only batch thread
      // that the rail intentionally excludes from the feed.
      const hit = entityId === 'lead-out';
      return HttpResponse.json({
        items: hit ? [convProspectOutbound] : [],
        total: hit ? 1 : 0,
        page: 1,
        per_page: 1,
        pages: hit ? 1 : 0,
      });
    }
    return HttpResponse.json({
      items: [convProspect, convAgent, convBuyer],
      total: 3,
      page: 1,
      per_page: 50,
      pages: 1,
    });
  }),
  http.get('/api/sms/unread-counts', () =>
    HttpResponse.json({
      total: 2,
      by_kind: { agent: 0, prospect: 2, buyer: 0, unknown: 0 },
    }),
  ),
  http.get('/api/sms/conversations/:id/messages', ({ params }) => {
    const id = params.id as string;
    return HttpResponse.json({
      items: id === 'conv-1' ? msgsFor1 : id === 'conv-out' ? msgsForOut : [],
      total: id === 'conv-1' || id === 'conv-out' ? 1 : 0,
      page: 1,
      per_page: 50,
      pages: 1,
    });
  }),
  http.post('/api/sms/conversations/:id/read', ({ params }) => {
    readCalls.push(params.id as string);
    return new HttpResponse(null, { status: 204 });
  }),
  http.post('/api/sms', async ({ request }) => {
    const payload = (await request.json()) as { body: string };
    sendCalls.push(payload);
    return HttpResponse.json({
      id: 'm-new',
      conversation_id: 'conv-new',
      direction: 'outbound',
      body: payload.body,
      status: 'sent',
      created_at: '2026-08-21T09:00:00.000Z',
    });
  }),
  http.post('/api/sms/batch', async ({ request }) => {
    const body = await request.json();
    batchCalls.push(body);
    return HttpResponse.json({
      queued_count: 2,
      skipped_count: 1,
      skipped: [{ entity_id: 'lead-9', kind: 'prospect', reason: 'dnc' }],
    });
  }),
  http.get('/api/buyers', () =>
    HttpResponse.json({
      items: [
        {
          id: 'buyer-1',
          organization_id: 'org-1',
          full_name: 'Mark Investor',
          phone: '+13145550333',
          email: 'mark@example.com',
          source: 'manual',
          markets: [{ id: 'm1', city: 'Nashville', state: 'TN' }],
          created_at: '2026-01-01T00:00:00.000Z',
          updated_at: '2026-01-01T00:00:00.000Z',
        },
      ],
      total: 1,
      page: 1,
      per_page: 1000,
      pages: 1,
    }),
  ),
  http.get('/api/prospects/lists', () => HttpResponse.json([])),
  http.get('/api/markets', () =>
    HttpResponse.json({ items: [{ id: 'mkt-1', city: 'Nashville', state: 'TN', median_price: 400000, is_active: true }], total: 1 }),
  ),
);

beforeAll(() => server.listen());
afterAll(() => server.close());

afterEach(() => {
  readCalls = [];
  batchCalls = [];
  sendCalls = [];
  vi.restoreAllMocks();
  // Deep-link tests push a ?contact= URL; reset so later tests start clean.
  window.history.pushState({}, '', '/');
});

// ── harness ────────────────────────────────────────────────────────────────

function PageHarness(_overrides: Partial<MessagesPresenterProps> = {}) {
  const hook = useSmsThreads() as UseSmsThreadsResult;
  return (
    <MessagesPresenter
      {...hook}
      onReconsent={hook.sendReconsent}
    />
  );
}

function renderPage() {
  return render(<PageHarness />);
}

// ── 6. demo mode ───────────────────────────────────────────────────────────

describe('MessagesPresenter demo mode', () => {
  it('hides batch text and locks the thread composer for the read-only demo account', async () => {
    function DemoHarness() {
      const hook = useSmsThreads() as UseSmsThreadsResult;
      return (
        <MessagesPresenter
          {...hook}
          isDemo
          onReconsent={hook.sendReconsent}
        />
      );
    }
    render(<DemoHarness />);

    await screen.findByText('John Smith');
    expect(screen.queryByTestId('open-batch-button')).not.toBeInTheDocument();

    const row = await screen.findByTestId('conversation-conv-1');
    fireEvent.click(row);

    const locked = await screen.findByTestId('sms-composer-disabled');
    expect(locked).toHaveTextContent(/disabled in the demo account/i);
    expect(screen.queryByTestId('sms-composer')).not.toBeInTheDocument();
    expect(screen.queryByTestId('send-button')).not.toBeInTheDocument();
  });
});

// ── 1. rail kind labels ────────────────────────────────────────────────────

describe('MessagesPresenter rail', () => {
  it('renders Prospect / Agent / Buyer labels with icons on the rail', async () => {
    renderPage();

    await screen.findByText('John Smith');
    // Kind labels render inside badges alongside the icons (never color
    // alone) — match on text content since icon + label are separate nodes.
    expect(screen.getAllByText((_, el) => el?.textContent?.includes('Prospect') ?? false).length).toBeGreaterThan(0);
    expect(screen.getAllByText((_, el) => el?.textContent?.includes('Agent') ?? false).length).toBeGreaterThan(0);
    expect(screen.getAllByText((_, el) => el?.textContent?.includes('Buyer') ?? false).length).toBeGreaterThan(0);

    // Icons render beside the labels (never color alone).
    expect(
      screen.getAllByText((_, el) => el?.textContent?.includes('🏠') ?? false).length,
    ).toBeGreaterThan(0);
    expect(
      screen.getAllByText((_, el) => el?.textContent?.includes('🤝') ?? false).length,
    ).toBeGreaterThan(0);
    expect(
      screen.getAllByText((_, el) => el?.textContent?.includes('💼') ?? false).length,
    ).toBeGreaterThan(0);
  });

  it('shows an unread badge for unread conversations', async () => {
    renderPage();
    await screen.findByText('John Smith');
    expect(screen.getByTestId('unread-conv-1')).toHaveTextContent('2');
  });
});

// ── 2. thread load + kind label in header and bubbles ──────────────────────

describe('MessagesPresenter thread', () => {
  it('loads messages on select and carries the kind label in header and bubble meta', async () => {
    renderPage();
    // Click the row (not the contact-name button, which opens details).
    const row = await screen.findByTestId('conversation-conv-1');

    fireEvent.click(row);

    // Wait for the thread to actually render a bubble (the rail also shows
    // the last-message preview, so wait on the bubble itself).
    const bubble = await screen.findByTestId('sms-bubble-inbound');
    expect(bubble.textContent).toContain('Hi, still available?');
    // Thread header kind badge (text content includes the label).
    expect(
      screen.getAllByText((_, el) => el?.textContent?.includes('Prospect') ?? false).length,
    ).toBeGreaterThan(0);
    // Bubble meta line carries the kind label prefix ("Prospect · …").
    expect(bubble.textContent).toContain('Prospect ·');
  });

  it('zeroes the unread badge and POSTs /read on select', async () => {
    renderPage();
    const row = await screen.findByTestId('conversation-conv-1');
    fireEvent.click(row);

    await waitFor(() => expect(readCalls).toContain('conv-1'));
    await waitFor(() => {
      expect(screen.queryByTestId('unread-conv-1')).not.toBeInTheDocument();
    });
  });

  it('closed thread shows the DNC alert + re-consent action and disables the composer', async () => {
    renderPage();
    const row = await screen.findByTestId('conversation-conv-2');
    fireEvent.click(row);

    await screen.findByTestId('dnc-alert');
    expect(screen.getByText(/opted out/)).toBeInTheDocument();
    expect(screen.getByTestId('reconsent-button')).toBeInTheDocument();
    // Composer is replaced by the DNC banner — no send button.
    expect(screen.queryByTestId('send-button')).not.toBeInTheDocument();
  });
});

// ── 2b. click-through to contact details ────────────────────────────────────

describe('MessagesPresenter contact details', () => {
  it('opens the prospect lead details page when the person is clicked', async () => {
    renderPage();
    await screen.findByText('John Smith');

    fireEvent.click(screen.getByTestId('open-contact-conv-1'));
    expect(window.location.pathname).toBe('/leads/lead-1');
  });

  it('opens the agent details page when the person is clicked', async () => {
    renderPage();
    await screen.findByText('Jane Broker');

    fireEvent.click(screen.getByTestId('open-contact-conv-2'));
    expect(window.location.pathname).toBe('/agents');
    expect(window.location.search).toContain('agent=agent-1');
  });

  it('opens the details page from the thread header too', async () => {
    renderPage();
    fireEvent.click(await screen.findByTestId('conversation-conv-1'));
    await screen.findByTestId('thread-open-contact');

    fireEvent.click(screen.getByTestId('thread-open-contact'));
    expect(window.location.pathname).toBe('/leads/lead-1');
  });

  it('opens the buyer profile page when a buyer contact is clicked', async () => {
    renderPage();
    await screen.findByText('Mark Investor');
    fireEvent.click(screen.getByTestId('open-contact-conv-3'));
    expect(window.location.pathname).toBe('/buyers/buyer-1');
  });
});

// ── 3. deep link ───────────────────────────────────────────────────────────

describe('MessagesPresenter deep link', () => {
  it('opens an outbound-only thread via the entity lookup', async () => {
    // The rail hides batch-only outreach, so conv-out (no reply yet) is not
    // in the feed; the deep link must still resolve it through the
    // entity_kind+entity_id lookup and open the thread with its sent message.
    window.history.pushState({}, '', '/?contact=prospect:lead-out');
    renderPage();

    const bubble = await screen.findByTestId('sms-bubble-outbound');
    expect(bubble.textContent).toContain('Hi Sarah, Driven By Assets checking in');
    // Header identity comes from the resolved conversation (the rail would
    // otherwise hide this unanswered thread).
    expect(
      screen.getAllByText((_, el) => el?.textContent?.includes('Sarah Owner') ?? false).length,
    ).toBeGreaterThan(0);
  });

  it('normalizes the legacy lead: deep-link label to prospect', async () => {
    // The retired prospect textTarget used contact=lead:<id>; the parser
    // maps the legacy label to the SMS entity kind so old links still work.
    window.history.pushState({}, '', '/?contact=lead:lead-out');
    renderPage();

    const bubble = await screen.findByTestId('sms-bubble-outbound');
    expect(bubble.textContent).toContain('Hi Sarah, Driven By Assets checking in');
  });

  it('opens a draft thread with a composer when no conversation exists yet', async () => {
    // The agent details modal's Text button deep-links a never-texted agent:
    // the entity lookup returns nothing, so the presenter must render a draft
    // thread (header identity from the URL + reachable composer) and the
    // first send must create the conversation.
    window.history.pushState(
      {},
      '',
      '/?contact=agent:agent-new&name=New%20Agent&phone=%2B13145550000',
    );
    renderPage();

    await screen.findByTestId('sms-composer');
    expect(
      screen.getAllByText((_, el) => el?.textContent?.includes('New Agent') ?? false).length,
    ).toBeGreaterThan(0);

    fireEvent.input(screen.getByTestId('sms-composer'), { target: { value: 'Hello there' } });
    fireEvent.click(screen.getByTestId('send-button'));

    await waitFor(() => expect(sendCalls.length).toBe(1));
    expect(sendCalls[0].entity_kind).toBe('agent');
    expect(sendCalls[0].entity_id).toBe('agent-new');
    expect(sendCalls[0].body).toBe('Hello there');
  });
});

// ── 4. batch composer ──────────────────────────────────────────────────────

describe('MessagesPresenter batch composer', () => {
  it('shows the audience picker + template list and surfaces the skipped table', async () => {
    renderPage();
    fireEvent.click(await screen.findByTestId('open-batch-button'));

    expect(screen.getByTestId('audience-prospect-toggle')).toBeInTheDocument();
    expect(screen.getByTestId('audience-agent-toggle')).toBeInTheDocument();
    expect(screen.getByTestId('audience-buyer-toggle')).toBeInTheDocument();
    expect(screen.getByTestId('batch-template-picker')).toBeInTheDocument();
    // The label appears in the select option AND the default-selected
    // template preview — assert occurrence, not exclusivity.
    expect(screen.getAllByText((_, el) => el?.textContent?.includes('Agent missed-call follow-up') ?? false).length).toBeGreaterThan(0);
    expect(screen.getAllByText((_, el) => el?.textContent?.includes('Homeowner offer inquiry') ?? false).length).toBeGreaterThan(0);
    expect(screen.getAllByText((_, el) => el?.textContent?.includes('Buyer network deal notification') ?? false).length).toBeGreaterThan(0);

    // Confirm & Send is disabled with no audience selected.
    expect(screen.getByTestId('batch-confirm-button')).toBeDisabled();

    // Select the buyer audience: the composer loads the mocked buyer and the
    // recipient count ticks to 1, enabling the send.
    fireEvent.click(screen.getByTestId('audience-buyer-toggle'));
    await waitFor(() => expect(screen.getByTestId('batch-confirm-button')).toBeEnabled());
    expect(screen.getByText(/1 recipient/)).toBeInTheDocument();

    // Confirm & Send posts the batch and surfaces the queued/skipped table.
    fireEvent.click(screen.getByTestId('batch-confirm-button'));
    await screen.findByTestId('batch-result');
    expect(screen.getByText(/Queued 2 texts/)).toBeInTheDocument();
    expect(screen.getByText(/1 skipped/)).toBeInTheDocument();
    expect(screen.getByText(/dnc/)).toBeInTheDocument();
    expect(batchCalls.length).toBe(1);
    // Selecting the buyer audience filters the picker to buyer copy, so the
    // default template falls through to the buyer template.
    expect(batchCalls[0].template_key).toBe('buyer_deal');
  });
});
