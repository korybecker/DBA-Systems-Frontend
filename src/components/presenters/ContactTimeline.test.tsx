/**
 * frontend/src/components/presenters/ContactTimeline.test.tsx
 *
 * Focused Phase 5A tests for the shared contact timeline: rendering,
 * grouping related call activity, upcoming commitments, category/date
 * filters, cursor pagination, loading/empty/error states and scope/contact
 * change reset behavior through the container + hook + client gateway.
 */

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { Router } from 'wouter-preact';

import { ContactTimelineContainer } from '../containers/ContactTimelineContainer';
import { authState } from '../../lib/auth';

const now = '2026-12-29T12:00:00+00:00';

function makeResponse(overrides: Record<string, any> = {}) {
  return {
    contact: {
      type: 'lead',
      id: 'lead-1',
      name: 'Jane Seller',
      subtitle: '123 Main St, Nashville, TN',
      phone: '6155550100',
      owner_operator_id: 'op-1',
      href: '/leads/lead-1',
    },
    categories: ['calls', 'sms', 'commitments', 'notes', 'relationship', 'property', 'deal', 'bulk'],
    items: [
      {
        event_id: 'call:call-1',
        event_type: 'call',
        category: 'calls',
        occurred_at: '2026-12-28T15:00:00+00:00',
        recorded_at: '2026-12-28T15:05:00+00:00',
        performed_by: { operator_id: 'op-1', name: 'Rep A' },
        recorded_by: { operator_id: 'op-2', name: 'Rep B' },
        summary: 'Outbound call — 42s — Productive Conversation',
        status: 'Productive Conversation',
        source: { entity: 'call_log', record_id: 'call-1' },
        detail_href: '/calls?call=call-1',
        related_events: [
          {
            event_id: 'call_outcome:call-1',
            event_type: 'call_outcome_recorded',
            occurred_at: '2026-12-28T15:05:00+00:00',
            summary: 'Outcome recorded: Productive Conversation',
          },
          {
            event_id: 'call_correction:corr-1',
            event_type: 'call_outcome_corrected',
            occurred_at: '2026-12-28T16:00:00+00:00',
            summary: 'Outcome corrected: Productive Conversation to Not Interested',
            metadata: { correction_reason: 'wrong contact' },
          },
        ],
        metadata: {
          direction: 'outbound',
          duration: 42,
          has_recording: false,
        },
        provenance: 'recorded',
      },
      {
        event_id: 'sms_message:msg-1',
        event_type: 'sms_inbound',
        category: 'sms',
        occurred_at: '2026-12-27T10:00:00+00:00',
        performed_by: null,
        recorded_by: null,
        summary: 'Inbound SMS — Delivered',
        status: 'Delivered',
        source: { entity: 'sms_message', record_id: 'msg-1' },
        detail_href: '/messages?conversation=conv-1',
        metadata: { direction: 'inbound', body: 'Yes I am interested', status: 'delivered' },
      },
      {
        event_id: 'bulk_sms:rec-1',
        event_type: 'bulk_sms',
        category: 'bulk',
        occurred_at: '2026-12-26T10:00:00+00:00',
        summary: 'Bulk SMS (listing_alert) — Sent',
        status: 'Sent',
        source: { entity: 'sms_batch_recipient', record_id: 'rec-1' },
        metadata: { bulk: true, recipient_status: 'sent' },
        provenance: 'bulk',
      },
    ],
    next_cursor: 'cursor-page-2',
    has_more: true,
    upcoming_commitments: [
      {
        commitment_id: 'event:event-1',
        commitment_type: 'appointment',
        status: 'scheduled',
        scheduled_for: '2026-12-30T14:00:00+00:00',
        summary: 'Appointment scheduled',
        assigned_operator: { operator_id: 'op-1', name: 'Rep A' },
        source_entity: 'event',
        source_record_id: 'event-1',
        detail_href: '/calendar?event=event-1',
      },
    ],
    generated_at: now,
    ...overrides,
  };
}

const server = setupServer();

function setTimelineUser() {
  authState.value = {
    isAuthenticated: true,
    token: 'timeline-test-token',
    username: 'timeline-tester',
    profile: {
      id: 'op-timeline',
      username: 'timeline-tester',
      role: 'employee',
      organization_id: 'org-timeline',
      organization: { id: 'org-timeline', name: 'Timeline Org', is_approved: true },
      agent_dialer_access: true,
      buyer_dialer_access: true,
      prospect_dialer_access: true,
      receives_inbound_calls: false,
      manager_id: null,
    } as never,
  } as never;
}

beforeAll(() => {
  setTimelineUser();
  server.listen({ onUnhandledRequest: 'error' });
});
afterAll(() => server.close());
afterEach(() => {
  setTimelineUser();
  server.resetHandlers();
  vi.clearAllMocks();
});

function renderTimeline(contactId = 'lead-1', contactType: 'lead' | 'agent' | 'buyer' = 'lead') {
  return render(
    <Router>
      <ContactTimelineContainer contactType={contactType} contactId={contactId} />
    </Router>,
  );
}

describe('ContactTimelineContainer', () => {
  it('renders contact timeline events, grouped supporting activity and upcoming commitments', async () => {
    server.use(
      http.get('/api/contacts/lead/lead-1/timeline', () => HttpResponse.json(makeResponse())),
    );
    renderTimeline();

    expect(screen.getByTestId('contact-timeline-loading')).toBeInTheDocument();
    expect(await screen.findByTestId('contact-timeline-list')).toBeInTheDocument();
    expect(screen.getByTestId('contact-timeline-upcoming')).toHaveTextContent('Appointment scheduled');
    const items = screen.getAllByTestId('contact-timeline-item');
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent('Outbound call');
    expect(items[0]).toHaveTextContent('Productive Conversation');
    expect(items[0]).toHaveTextContent('Performed by Rep A · recorded by Rep B');
    expect(items[0]).toHaveTextContent('Recorded');
    expect(items[0]).toHaveTextContent('Supporting activity (2)');
    expect(items[0]).toHaveTextContent('Outcome corrected');
    expect(items[0]).toHaveTextContent('wrong contact');
    expect(items[1]).toHaveTextContent('Inbound SMS');
    expect(items[1]).toHaveTextContent('Yes I am interested');
    expect(items[2]).toHaveTextContent('Bulk communication');
    expect(items[2]).toHaveTextContent('Bulk SMS (listing_alert)');
    expect(screen.getByTestId('contact-timeline-load-more')).toBeInTheDocument();
    expect(screen.getAllByTestId('contact-timeline-source-link')[0]).toHaveAttribute(
      'href',
      '/calls?call=call-1',
    );
  });

  it('loads additional pages with the opaque cursor and merges without duplicates', async () => {
    const requests: string[] = [];
    server.use(
      http.get('/api/contacts/lead/lead-1/timeline', ({ request }) => {
        requests.push(request.url);
        const url = new URL(request.url);
        if (url.searchParams.get('cursor') === 'cursor-page-2') {
          return HttpResponse.json(
            makeResponse({
              items: [
                {
                  event_id: 'note:note-2',
                  event_type: 'internal_note',
                  category: 'notes',
                  occurred_at: '2026-12-25T10:00:00+00:00',
                  summary: 'Internal note',
                  status: null,
                  source: { entity: 'communication_note', record_id: 'note-2' },
                  metadata: { body: 'Seller prefers afternoon calls' },
                },
                {
                  event_id: 'note:note-2',
                  event_type: 'internal_note',
                  category: 'notes',
                  occurred_at: '2026-12-25T10:00:00+00:00',
                  summary: 'Internal note duplicate',
                  status: null,
                  source: { entity: 'communication_note', record_id: 'note-2' },
                  metadata: {},
                },
              ],
              has_more: false,
              next_cursor: null,
            }),
          );
        }
        return HttpResponse.json(makeResponse());
      }),
    );
    renderTimeline();
    await screen.findByTestId('contact-timeline-list');
    fireEvent.click(screen.getByTestId('contact-timeline-load-more'));
    await waitFor(() => expect(screen.getAllByTestId('contact-timeline-item')).toHaveLength(4));
    expect(screen.getByText('Seller prefers afternoon calls')).toBeInTheDocument();
    expect(requests.some((r) => r.includes('cursor=cursor-page-2'))).toBe(true);
    expect(screen.queryByTestId('contact-timeline-load-more')).toBeNull();
  });

  it('applies category and date filters through the API and resets pagination', async () => {
    const requests: string[] = [];
    server.use(
      http.get('/api/contacts/lead/lead-1/timeline', ({ request }) => {
        requests.push(request.url);
        return HttpResponse.json(makeResponse({ has_more: false, next_cursor: null }));
      }),
    );
    renderTimeline();
    await screen.findByTestId('contact-timeline-list');
    fireEvent.click(screen.getByTestId('contact-timeline-category-sms'));
    fireEvent.click(screen.getByTestId('contact-timeline-category-bulk'));
    fireEvent.change(screen.getByTestId('contact-timeline-date-from'), {
      target: { value: '2026-12-01' },
    });
    await waitFor(() => {
      const last = requests[requests.length - 1];
      expect(last).toContain('date_from=2026-12-01');
      expect(last).toContain('category=');
    });
    const lastUrl = new URL(requests[requests.length - 1]);
    expect(lastUrl.searchParams.get('category')).not.toContain('sms');
    expect(lastUrl.searchParams.get('category')).not.toContain('bulk');
    expect(lastUrl.searchParams.get('category')).toContain('calls');
    expect(lastUrl.searchParams.get('cursor')).toBeNull();
    fireEvent.click(screen.getByTestId('contact-timeline-clear-filters'));
    await waitFor(() => {
      const last = new URL(requests[requests.length - 1]);
      expect(last.searchParams.get('category')).toBeNull();
      expect(last.searchParams.get('date_from')).toBeNull();
    });
  });

  it('shows standardized loading, empty and error states with retry', async () => {
    let calls = 0;
    server.use(
      http.get('/api/contacts/lead/lead-1/timeline', () => {
        calls += 1;
        if (calls === 1) {
          return HttpResponse.json(
            { detail: { type: 'https://dba-system.example.com/errors/forbidden', title: 'Forbidden', status: 403, detail: 'You do not have access to this contact domain.' } },
            { status: 403 },
          );
        }
        return HttpResponse.json(makeResponse({ items: [], has_more: false, next_cursor: null, upcoming_commitments: [] }));
      }),
    );
    renderTimeline();
    expect(await screen.findByTestId('contact-timeline-error')).toHaveTextContent(
      'You do not have access to this contact domain.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByTestId('contact-timeline-empty')).toBeInTheDocument();
  });

  it('resets previous contact items and aborts stale work when the contact changes', async () => {
    server.use(
      http.get('/api/contacts/lead/lead-1/timeline', () => HttpResponse.json(makeResponse())),
      http.get('/api/contacts/lead/lead-2/timeline', () =>
        HttpResponse.json(
          makeResponse({
            contact: { ...makeResponse().contact, id: 'lead-2', name: 'Other Seller' },
            items: [
              {
                event_id: 'note:lead-2-note',
                event_type: 'internal_note',
                category: 'notes',
                occurred_at: '2026-12-29T10:00:00+00:00',
                summary: 'Lead two note',
                status: null,
                source: { entity: 'communication_note', record_id: 'lead-2-note' },
                metadata: { body: 'Lead two body' },
              },
            ],
            has_more: false,
            next_cursor: null,
            upcoming_commitments: [],
          }),
        ),
      ),
    );
    const { rerender } = render(
      <Router>
        <ContactTimelineContainer contactType="lead" contactId="lead-1" />
      </Router>,
    );
    await screen.findByText('Jane Seller');
    rerender(
      <Router>
        <ContactTimelineContainer contactType="lead" contactId="lead-2" />
      </Router>,
    );
    await waitFor(() => expect(screen.getByText('Lead two body')).toBeInTheDocument());
    expect(screen.queryByText('Yes I am interested')).toBeNull();
    expect(screen.getByTestId('contact-timeline-context')).toHaveTextContent('Other Seller');
  });
});
