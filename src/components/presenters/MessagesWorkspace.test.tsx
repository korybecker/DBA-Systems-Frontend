/**
 * frontend/src/components/presenters/MessagesWorkspace.test.tsx
 *
 * Phase 2E Messages workspace integration tests through the real
 * useMessagesWorkspace hook (msw intercepts the API client):
 * - operational views/counts and list rendering
 * - thread attribution (sender, delivery, company number), failed retry
 * - context panel and draft preservation across conversation switches
 * - internal notes never call the customer-message endpoint
 * - resolve action posts the response obligation API
 */

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

vi.mock('../common/CallButton', () => ({
  CallButton: ({ phoneNumber }: { phoneNumber: string }) => (
    <button type="button" data-testid="mock-call-button">Call {phoneNumber}</button>
  ),
}));

import { MessagesWorkspacePresenter } from './MessagesWorkspacePresenter';
import { useMessagesWorkspace } from '../../hooks/useMessagesWorkspace';

const NOW = '2026-12-28T15:00:00.000Z';
const SETTINGS = {
  organization_id: 'org-1',
  overdue_monitoring_enabled: true,
  timezone: 'America/New_York',
  business_days: [1, 2, 3, 4, 5],
  business_start_minutes: 540,
  business_end_minutes: 1020,
  response_threshold_minutes: 120,
};
const COUNTS = {
  needs_response: 1, mine: 1, unassigned: 1, awaiting: 1, scheduled: 0,
  overdue: 1, all: 2, unread: 1, unknown: 0, resolved: 0, dismissed: 0,
  restricted: 0, badge: 1, unread_messages: 1, unread_conversations: 1,
  overdue_total: 1,
};
const CONV_1 = {
  id: 'conv-1',
  organization_id: 'org-1',
  entity_kind: 'prospect',
  entity_id: 'lead-1',
  contact_name: 'QA Seller Alpha',
  contact_phone: '+13145550111',
  status: 'open',
  unread_count: 1,
  last_message_at: NOW,
  last_message_body: 'Can you call me today?',
  last_message_direction: 'inbound',
  response_state: 'needs_response',
  has_open_obligation: true,
  obligation_id: 'ob-1',
  due_at: '2026-12-28T14:00:00.000Z',
  is_overdue: true,
  is_scheduled: false,
  is_restricted: false,
  is_unknown: false,
  assigned_operator_id: 'op-rep',
  assigned_operator_name: 'Rita Rep',
  assignment_source: 'relationship',
  relationship_owner_operator_id: 'op-rep',
  relationship_owner_name: 'Rita Rep',
  cycle_started_at: '2026-12-28T13:00:00.000Z',
  latest_inbound_contact_phone: '+13145550111',
  latest_outbound_company_number: '+15551110001',
  preferred_reply_phone: '+13145550111',
  preferred_from_number: '+15551110001',
};
const CONV_2 = {
  ...CONV_1,
  id: 'conv-2',
  entity_id: 'lead-2',
  contact_name: 'QA Seller Beta',
  contact_phone: '+13145550222',
  last_message_body: 'Thanks!',
  response_state: 'awaiting_reply',
  has_open_obligation: true,
  obligation_id: 'ob-2',
  due_at: null,
  is_overdue: false,
  assigned_operator_name: 'Rita Rep',
  unread_count: 0,
};
const MSGS_1 = [
  {
    id: 'msg-1a', conversation_id: 'conv-1', direction: 'inbound',
    body: 'Can you call me today?', status: 'sent', created_at: '2026-12-28T14:58:00.000Z',
    num_media: 0, media: [], to_phone: '+15551110001', origin: 'inbound', classification: 'human',
  },
  {
    id: 'msg-1b', conversation_id: 'conv-1', direction: 'outbound',
    body: 'Trying now.', status: 'failed', provider_status: 'undelivered', error_code: 'provider_http_500',
    created_at: '2026-12-28T14:59:00.000Z', num_media: 0, media: [],
    operator_id: 'rep', operator_name: 'Rita Rep', from_phone: '+15551110001',
    to_phone: '+13145550111', company_number: '+15551110001', origin: 'manual',
  },
];
const MSGS_2 = [
  {
    id: 'msg-2a', conversation_id: 'conv-2', direction: 'inbound',
    body: 'Thanks!', status: 'sent', created_at: '2026-12-28T14:00:00.000Z',
    num_media: 0, media: [], origin: 'inbound',
  },
];

function makeContext(id: string) {
  const conv = id === 'conv-1' ? CONV_1 : CONV_2;
  return {
    conversation: conv,
    contact: {
      type: conv.entity_kind, id: conv.entity_id, name: conv.contact_name,
      phone: conv.contact_phone,
      phones: [{ label: 'Primary', phone: conv.contact_phone }, { label: 'Alternate', phone: '+13145550999' }],
      relationship_status: 'Prospect',
      owner_operator_id: 'op-rep', owner_name: 'Rita Rep',
      property_address: '123 QA Way, Nashville, TN',
      opportunity_summary: '123 QA Way — Prospect',
    },
    obligations: [{ id: id === 'conv-1' ? 'ob-1' : 'ob-2', state: conv.response_state }],
    obligation: { id: id === 'conv-1' ? 'ob-1' : 'ob-2', state: conv.response_state },
    commitments: [],
    notes: id === 'conv-1'
      ? [{ id: 'note-1', body: 'Existing internal note', author_name: 'Rita Rep', created_at: NOW }]
      : [],
    recent_calls: id === 'conv-1'
      ? [{
          id: 'call-1', direction: 'outbound', disposition: 'Interested',
          duration: 180, answered_at: NOW, meaningful_interaction: 1,
          created_at: NOW,
        }]
      : [],
    permissions: { can_view: true, can_reply: true, can_assign: true, can_resolve: true, can_manage_identity: true },
  };
}

const server = setupServer(
  http.get('/api/sms/workspace/conversations', ({ request }) => {
    const url = new URL(request.url);
    const view = url.searchParams.get('view') || 'needs_response';
    const items = view === 'awaiting' ? [CONV_2] : [CONV_1, CONV_2];
    return HttpResponse.json({
      items: view === 'resolved' ? [] : items,
      total: items.length, page: 1, per_page: 30, pages: 1,
      counts: COUNTS, settings: SETTINGS, workflow_enabled: true,
    });
  }),
  http.get('/api/sms/workspace/summary', () =>
    HttpResponse.json({ counts: COUNTS, settings: SETTINGS, workflow_enabled: true }),
  ),
  http.get('/api/sms/response-settings', () => HttpResponse.json(SETTINGS)),
  http.get('/api/auth/operators', () =>
    HttpResponse.json([
      { id: 'op-rep', username: 'rita', display_name: 'Rita Rep', role: 'employee', manager_id: null },
      { id: 'op-admin', username: 'admin', display_name: 'Admin', role: 'admin', manager_id: null },
    ]),
  ),
  http.get('/api/sms/conversations/:id/messages', ({ params }) =>
    HttpResponse.json({
      items: params.id === 'conv-1' ? MSGS_1 : MSGS_2,
      total: params.id === 'conv-1' ? 2 : 1, page: 1, per_page: 50, pages: 1,
    }),
  ),
  http.get('/api/sms/workspace/conversations/:id/context', ({ params }) =>
    HttpResponse.json(makeContext(params.id as string)),
  ),
  http.get('/api/sms/contacts/search', ({ request }) => {
    const url = new URL(request.url);
    const q = (url.searchParams.get('q') || '').toLowerCase();
    const items = [
      {
        entity_kind: 'agent', entity_id: 'agent-77', name: 'QA Broker Picker',
        subtitle: 'Evergreen Brokerage', phone: '+16155550077',
        phones: [{ label: 'Primary', phone: '+16155550077' }],
        suggested: true, existing_conversation_id: null,
      },
    ].filter((i) => !q || i.name.toLowerCase().includes(q) || i.subtitle.toLowerCase().includes(q));
    return HttpResponse.json({ items, total: items.length });
  }),
  http.post('/api/sms/conversations/:id/read', () => new HttpResponse(null, { status: 204 })),
);

let sendCalls: any[] = [];
let resolveCalls: any[] = [];
let noteCalls: any[] = [];
let meaningfulCalls: any[] = [];
let associateCalls: any[] = [];

beforeAll(() => {
  server.listen();
  server.use(
    http.post('/api/sms/conversations/:id/messages', async ({ request, params }) => {
      const body = (await request.json()) as any;
      sendCalls.push({ id: params.id, body });
      return HttpResponse.json({
        id: 'msg-new', conversation_id: params.id, direction: 'outbound',
        body: body.body, status: 'sent', created_at: NOW, num_media: 0, media: [],
        operator_name: 'Rita Rep', origin: 'manual',
      });
    }),
    http.post('/api/sms/conversations/:id/obligation/resolve', async ({ request, params }) => {
      const body = await request.json();
      resolveCalls.push({ id: params.id, body });
      return HttpResponse.json({ id: 'ob-1', state: 'resolved', conversation_id: params.id });
    }),
    http.post('/api/sms/conversations/:id/notes', async ({ request, params }) => {
      const body = (await request.json()) as any;
      noteCalls.push({ id: params.id, body });
      return HttpResponse.json({
        id: 'note-new', conversation_id: params.id, body: body.body,
        author_name: 'Rita Rep', created_at: NOW,
      });
    }),
    http.post('/api/sms/conversations/:id/associate', async ({ request, params }) => {
      const body = (await request.json()) as any;
      associateCalls.push({ id: params.id, body });
      return HttpResponse.json({
        merged: false, conversation_id: params.id,
        entity_kind: body.entity_kind, entity_id: body.entity_id,
        contact_name: 'QA Broker Picker',
      });
    }),
    http.post('/api/sms/conversations/:id/meaningful', async ({ request, params }) => {
      const body = (await request.json()) as any;
      meaningfulCalls.push({ id: params.id, body });
      return HttpResponse.json({
        inserted: true, id: 'mi-1', source_type: 'sms_episode',
        cycle_key: 'ob-1:2026-12-28T13:00:00Z', conversation_id: params.id,
      });
    }),
  );
});
afterAll(() => server.close());
beforeEach(() => {
  sendCalls = [];
  resolveCalls = [];
  noteCalls = [];
  meaningfulCalls = [];
  associateCalls = [];
  window.history.replaceState({}, '', '/messages');
});
afterEach(() => {
  window.history.replaceState({}, '', '/');
});

function Harness() {
  const workspace = useMessagesWorkspace();
  return <MessagesWorkspacePresenter workspace={workspace} isDemo={false} />;
}

describe('Messages workspace', () => {
  it('renders operational views, count badge, conversation list, attribution and failed retry', async () => {
    render(<Harness />);

    await waitFor(() => expect(screen.getByText('QA Seller Alpha')).toBeInTheDocument());
    expect(screen.getByTestId('messages-view-needs_response')).toHaveTextContent('Needs Response');
    expect(screen.getByTestId('messages-view-overdue')).toHaveTextContent('1');
    expect(screen.getByTestId('messages-view-scheduled')).toHaveTextContent('Scheduled');
    expect(screen.getByTestId('messages-search')).toBeInTheDocument();
    expect(screen.getByTestId('messages-summary-line')).toHaveTextContent('1 conversation needs attention');

    fireEvent.click(screen.getByTestId('conversation-conv-1'));

    await waitFor(() => expect(screen.getByTestId('thread-contact-name')).toHaveTextContent('QA Seller Alpha'));
    expect(screen.getByTestId('thread-assignee')).toHaveTextContent('Assignee: Rita Rep');
    await waitFor(() => expect(screen.getByText('Sent by Rita Rep')).toBeInTheDocument());
    expect(screen.getByTestId('delivery-msg-1b')).toHaveTextContent('Undelivered');
    expect(screen.getByText(/via \+15551110001/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('retry-message-msg-1b')).toBeInTheDocument());
    expect(screen.getByTestId('messages-context-panel')).toHaveTextContent('Existing internal note');
    expect(screen.getByTestId('messages-context-panel')).toHaveTextContent('123 QA Way, Nashville, TN');
  });

  it('preserves unsent drafts when navigating between conversations', async () => {
    render(<Harness />);
    await waitFor(() => expect(screen.getByTestId('conversation-conv-1')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('conversation-conv-1'));
    await waitFor(() => expect(screen.getByTestId('sms-composer')).toBeInTheDocument());
    fireEvent.input(screen.getByTestId('sms-composer'), { target: { value: 'Unsent draft for Alpha' } });

    fireEvent.click(screen.getByTestId('conversation-conv-2'));
    await waitFor(() => expect(screen.getByTestId('thread-contact-name')).toHaveTextContent('QA Seller Beta'));
    await waitFor(() => expect(screen.getByTestId('sms-composer')).toBeInTheDocument());
    expect((screen.getByTestId('sms-composer') as HTMLTextAreaElement).value).toBe('');

    fireEvent.click(screen.getByTestId('conversation-conv-1'));
    await waitFor(() => expect(screen.getByTestId('thread-contact-name')).toHaveTextContent('QA Seller Alpha'));
    await waitFor(() => expect(screen.getByTestId('sms-composer')).toBeInTheDocument());
    expect((screen.getByTestId('sms-composer') as HTMLTextAreaElement).value).toBe('Unsent draft for Alpha');
  });

  it('keeps internal notes separate and never calls the customer message endpoint', async () => {
    render(<Harness />);
    await waitFor(() => expect(screen.getByTestId('conversation-conv-1')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('conversation-conv-1'));
    await waitFor(() => expect(screen.getByTestId('sms-composer')).toBeInTheDocument());

    fireEvent.click(screen.getByTestId('messages-note-tab'));
    expect(screen.getByTestId('messages-note-composer')).toHaveTextContent('Not sent to contact');
    fireEvent.input(screen.getByTestId('messages-note-input'), { target: { value: 'Call after lunch' } });
    fireEvent.click(screen.getByTestId('messages-note-save'));

    await waitFor(() => expect(noteCalls).toHaveLength(1));
    expect(noteCalls[0]).toEqual({ id: 'conv-1', body: { body: 'Call after lunch' } });
    expect(sendCalls).toHaveLength(0);
  });

  it('marks a conversation addressed through the resolve modal', async () => {
    render(<Harness />);
    await waitFor(() => expect(screen.getByTestId('conversation-conv-1')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('conversation-conv-1'));
    await waitFor(() => expect(screen.getByTestId('messages-mark-addressed')).toBeInTheDocument());

    fireEvent.click(screen.getByTestId('messages-mark-addressed'));
    expect(screen.getByTestId('messages-resolve-modal')).toBeInTheDocument();
    fireEvent.change(screen.getByTestId('messages-resolve-reason'), { target: { value: 'phone_call' } });
    fireEvent.input(screen.getByTestId('messages-resolve-notes'), { target: { value: 'Reached by phone' } });
    fireEvent.click(screen.getByTestId('messages-resolve-submit'));

    await waitFor(() => expect(resolveCalls).toHaveLength(1));
    expect(resolveCalls[0].body.reason).toBe('phone_call');
    expect(resolveCalls[0].body.channel).toBe('call');
    expect(resolveCalls[0].body.notes).toBe('Reached by phone');
  });

  it('applies URL deep links for view and contact type (Texted Back redirect target)', async () => {
    window.history.replaceState({}, '', '/messages?view=needs_response&kind=prospect');
    render(<Harness />);
    await waitFor(() => expect(screen.getByTestId('conversation-conv-1')).toBeInTheDocument());
    expect(screen.getByTestId('messages-view-needs_response')).toHaveAttribute('aria-selected', 'true');
  });

  it('associates a contact through the searchable picker instead of a manual id', async () => {
    render(<Harness />);
    await waitFor(() => expect(screen.getByTestId('conversation-conv-1')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('conversation-conv-1'));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Change association' })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Change association' }));
    expect(screen.getByTestId('messages-associate-modal')).toBeInTheDocument();
    // No manual Contact ID input remains; suggestions load immediately.
    expect(document.querySelector('[data-testid="messages-associate-id"]')).toBeNull();
    await waitFor(() => expect(screen.getByTestId('messages-associate-result-agent-agent-77')).toBeInTheDocument());
    expect(screen.getByTestId('messages-associate-result-agent-agent-77')).toHaveTextContent('Suggested');
    fireEvent.input(screen.getByTestId('messages-associate-search'), { target: { value: 'Evergreen' } });
    await waitFor(() => expect(screen.getByTestId('messages-associate-result-agent-agent-77')).toHaveTextContent('Agent'));
    fireEvent.click(screen.getByTestId('messages-associate-result-agent-agent-77'));
    expect(screen.getByTestId('messages-associate-selected')).toHaveTextContent('QA Broker Picker');
    fireEvent.click(screen.getByTestId('messages-associate-submit'));
    await waitFor(() => expect(associateCalls).toHaveLength(1));
    expect(associateCalls[0].body).toMatchObject({
      action: 'associate',
      entity_kind: 'agent',
      entity_id: 'agent-77',
    });
  });

  it('logs a meaningful exchange explicitly and resolves an SMS with linked call evidence', async () => {
    render(<Harness />);
    await waitFor(() => expect(screen.getByTestId('conversation-conv-1')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('conversation-conv-1'));
    await waitFor(() => expect(screen.getByTestId('messages-log-meaningful')).toBeInTheDocument());

    fireEvent.click(screen.getByTestId('messages-log-meaningful'));
    await waitFor(() => expect(meaningfulCalls).toHaveLength(1));
    expect(meaningfulCalls[0].id).toBe('conv-1');

    await waitFor(() => expect(screen.getByTestId('resolve-with-call-call-1')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('resolve-with-call-call-1'));
    expect(screen.getByTestId('messages-resolve-evidence')).toHaveTextContent('Outbound call');
    fireEvent.click(screen.getByTestId('messages-resolve-submit'));

    await waitFor(() => expect(resolveCalls).toHaveLength(1));
    expect(resolveCalls[0].body.reason).toBe('phone_call');
    expect(resolveCalls[0].body.channel).toBe('call');
    expect(resolveCalls[0].body.source_type).toBe('call_log');
    expect(resolveCalls[0].body.source_id).toBe('call-1');
  });
});
