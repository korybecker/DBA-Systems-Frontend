/**
 * frontend/src/components/presenters/MessagesOwnership.test.tsx
 *
 * Ownership-aware shared inbox UI (migration 089):
 *  - My Inbox / Unassigned / All / representative inbox filter wiring
 *  - conversation responsibility assignment (does not change relationship owner)
 *  - outbound message sender attribution + inbound external sender
 */

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

import { MessagesPresenter } from './MessagesPresenter';
import { useSmsThreads, type UseSmsThreadsResult } from '../../hooks/useSmsThreads';

let conversationRequests: string[] = [];
let assignmentCalls: any[] = [];
let assignmentResponse: any = {
  id: 'conv-1',
  assigned_operator_id: 'op-2',
  assigned_operator_name: 'Rita Rep',
  assignment_source: 'conversation',
  conversation_assigned_manually: true,
};

const conversation = {
  id: 'conv-1',
  entity_kind: 'buyer' as const,
  entity_id: 'buyer-1',
  contact_name: 'John Buyer',
  contact_phone: '+13145550111',
  status: 'open' as const,
  unread_count: 1,
  last_message_at: '2026-08-20T14:00:00.000Z',
  last_message_body: 'Hi, still available?',
  last_message_direction: 'inbound' as const,
  opted_out_at: null,
  assigned_operator_id: 'op-1',
  assigned_operator_name: 'Bob Rep',
  assignment_source: 'relationship',
  conversation_assigned_manually: false,
  relationship_owner_operator_id: 'op-1',
  relationship_owner_name: 'Bob Rep',
};

const server = setupServer(
  http.get('/api/sms/conversations', ({ request }) => {
    conversationRequests.push(request.url);
    return HttpResponse.json({
      items: [conversation],
      total: 1,
      page: 1,
      per_page: 50,
      pages: 1,
    });
  }),
  http.get('/api/sms/unread-counts', () =>
    HttpResponse.json({
      total: 1,
      by_kind: { agent: 0, prospect: 0, buyer: 1, unknown: 0 },
    }),
  ),
  http.get('/api/sms/conversations/:id/messages', () =>
    HttpResponse.json({
      items: [
        {
          id: 'm-in',
          conversation_id: 'conv-1',
          direction: 'inbound',
          body: 'Hello from buyer',
          status: 'delivered',
          created_at: '2026-08-20T14:00:00.000Z',
          num_media: 0,
          media: [],
          operator_id: null,
          operator_name: null,
        },
        {
          id: 'm-out',
          conversation_id: 'conv-1',
          direction: 'outbound',
          body: 'Hello back',
          status: 'sent',
          created_at: '2026-08-20T14:05:00.000Z',
          num_media: 0,
          media: [],
          operator_id: 'bob',
          operator_name: 'Bob Rep',
        },
      ],
      total: 2,
      page: 1,
      per_page: 50,
      pages: 1,
    }),
  ),
  http.post('/api/sms/conversations/:id/read', () => new HttpResponse(null, { status: 204 })),
  http.put('/api/sms/conversations/:id/assignment', async ({ request }) => {
    assignmentCalls.push(await request.json());
    return HttpResponse.json(assignmentResponse);
  }),
);

beforeAll(() => server.listen());
afterAll(() => server.close());
afterEach(() => {
  conversationRequests = [];
  assignmentCalls = [];
  vi.restoreAllMocks();
});

function Harness() {
  const sms = useSmsThreads() as UseSmsThreadsResult;
  return (
    <MessagesPresenter
      {...sms}
      operators={[
        { id: 'op-1', username: 'bob', display_name: 'Bob Rep', role: 'employee' },
        { id: 'op-2', username: 'rita', display_name: 'Rita Rep', role: 'employee' },
      ] as any}
      canFilterByRepresentative
    />
  );
}

describe('Messages ownership-aware shared inbox', () => {
  it('sends inbox filters and preserves contact-type filter options', async () => {
    render(<Harness />);
    await screen.findByTestId('conversation-conv-1');

    const inbox = screen.getByTestId('inbox-filter-select');
    expect(inbox).toHaveTextContent('All Conversations');
    expect(inbox).toHaveTextContent('My Inbox');
    expect(inbox).toHaveTextContent('Unassigned');
    expect(inbox).toHaveTextContent('Bob Rep');
    expect(screen.getByTestId('kind-tab-all')).toBeInTheDocument();

    fireEvent.change(inbox, { target: { value: 'mine' } });
    await waitFor(() =>
      expect(conversationRequests.some((url) => url.includes('inbox=mine'))).toBe(true),
    );
    fireEvent.change(inbox, { target: { value: 'unassigned' } });
    await waitFor(() =>
      expect(conversationRequests.some((url) => url.includes('inbox=unassigned'))).toBe(true),
    );
    fireEvent.change(inbox, { target: { value: 'op-2' } });
    await waitFor(() =>
      expect(conversationRequests.some((url) => url.includes('inbox=op-2'))).toBe(true),
    );
  });

  it('assigns conversation responsibility and shows sender attribution in bubbles', async () => {
    render(<Harness />);
    const row = await screen.findByTestId('conversation-conv-1');
    expect(screen.getByTestId('conversation-owner-conv-1')).toHaveTextContent('Owner: Bob Rep');

    fireEvent.click(row);
    const indicator = await screen.findByTestId('thread-owner-indicator');
    expect(indicator).toHaveTextContent('Owner: Bob Rep');

    await screen.findByText('Hello from buyer');
    expect(screen.getByTestId('sms-bubble-meta-m-out')).toHaveTextContent('Sent by Bob Rep');
    expect(screen.getByTestId('sms-bubble-meta-m-in')).toHaveTextContent('From John Buyer');

    fireEvent.change(screen.getByTestId('conversation-assign-select'), {
      target: { value: 'op-2' },
    });
    await waitFor(() => expect(assignmentCalls).toEqual([{ operator_id: 'op-2' }]));
    await waitFor(() =>
      expect(screen.getByTestId('thread-owner-indicator')).toHaveTextContent('Owner: Rita Rep'),
    );
  });

  it('clears a conversation override with null (falls back to relationship owner)', async () => {
    assignmentResponse = {
      id: 'conv-1',
      assigned_operator_id: null,
      assigned_operator_name: null,
      assignment_source: 'unassigned',
      conversation_assigned_manually: false,
    };
    render(<Harness />);
    fireEvent.click(await screen.findByTestId('conversation-conv-1'));
    fireEvent.change(await screen.findByTestId('conversation-assign-select'), {
      target: { value: '__clear__' },
    });
    await waitFor(() => expect(assignmentCalls).toEqual([{ operator_id: null }]));
  });
});
