/**
 * frontend/src/components/presenters/CallsDetailsPanel.test.tsx
 *
 * Phase 2B details panel:
 * - Contact context, candidates, notes, recent activity and action links.
 * - Authorized vs restricted recording treatments.
 * - Unknown contact does not show a nonfunctional Text link.
 */

import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/preact';

vi.mock('../common/CallButton', () => ({
  CallButton: ({ phoneNumber }: { phoneNumber: string }) => (
    <button type="button" data-testid="mock-call-button">
      Call {phoneNumber}
    </button>
  ),
}));

import { CallsDetailsPanel } from './CallsDetailsPanel';
import type { CallDetail } from '../../lib/calls';

function detail(overrides: Partial<CallDetail> = {}): CallDetail {
  return {
    call: {
      id: 'call-1',
      direction: 'inbound',
      created_at: '2026-12-20T14:00:00+00:00',
      duration: 90,
      contact_type: 'agent',
      contact_type_label: 'Agent',
      contact_id: 'agent-1',
      contact_name: 'QA Agent Alpha',
      contact_phone: '6155559101',
      contact_phone_key: '6155559101',
      is_unknown: false,
      relationship_status: 'Active',
      relationship_owner_id: 'op-1',
      relationship_owner_name: 'Rita Rep',
      employee_id: 'op-1',
      employee_name: 'Rita Rep',
      initiated_by_operator_id: 'op-1',
      answered_by_operator_id: 'op-1',
      business_outcome: 'productive_conversation',
      business_outcome_label: 'Productive Conversation',
      result_code: 'productive_conversation',
      result_label: 'Productive Conversation',
      legacy_disposition: 'Answered',
      provider_status: 'completed',
      meaningful_interaction: true,
      recording_available: true,
      recording_authorized: true,
      recording_sid: 'RE-1',
      contact_context_restricted: false,
      open_obligation_id: null,
      open_obligation_state: null,
      is_missed: false,
    },
    contact: {
      contact_type: 'agent',
      contact_id: 'agent-1',
      name: 'QA Agent Alpha',
      phone: '6155559101',
      phone_key: '6155559101',
      relationship_status: 'Active',
      relationship_owner_id: 'op-1',
      relationship_owner_name: 'Rita Rep',
      is_unknown: false,
      restricted: false,
      resolution: 'ambiguous',
      shared_line: false,
      candidates: [
        {
          entity_type: 'agent',
          entity_id: 'agent-1',
          context_key: 'agent:agent-1',
          name: 'QA Agent Alpha',
          phone: '6155559101',
          match_sources: ['primary'],
          relationship_status: 'Active',
          owner_operator_id: 'op-1',
          do_not_contact: false,
        },
        {
          entity_type: 'buyer',
          entity_id: 'buyer-1',
          context_key: 'buyer:buyer-1',
          name: 'QA Buyer Alpha',
          phone: '6155559101',
          match_sources: ['primary'],
          relationship_status: 'Cold',
          owner_operator_id: 'op-2',
          do_not_contact: false,
        },
      ],
    },
    notes: [
      {
        id: 'note-1',
        body: 'Caller asked for a morning callback.',
        author_operator_id: 'op-1',
        author_name: 'Rita Rep',
        created_at: '2026-12-20T14:10:00+00:00',
      },
    ],
    obligations: [
      {
        id: 'ob-1',
        kind: 'callback',
        state: 'needs_callback',
        origin: 'missed_inbound_call',
        phone_key: '6155559101',
        context_key: 'agent:agent-1',
        contact_type: 'agent',
        contact_id: 'agent-1',
        source_count: 3,
        first_source_at: '2026-11-10T12:00:00+00:00',
        last_source_at: '2026-12-20T14:00:00+00:00',
        first_required_attention_at: '2026-11-10T12:00:00+00:00',
        last_activity_at: '2026-12-20T14:00:00+00:00',
        attempt_count: 1,
        last_attempt_at: '2026-12-21T10:00:00+00:00',
        assigned_operator_id: 'op-1',
        assigned_operator_name: 'Rita Rep',
        assignment_source: 'relationship_owner',
        scheduled_event_id: null,
        scheduled_for: null,
        is_overdue: false,
        resolved_at: null,
        resolved_by_operator_id: null,
        resolution_reason: null,
        dismissed_at: null,
        dismissal_reason: null,
        dismissal_notes: null,
        legacy_source_list_id: null,
      },
    ],
    recent_calls: [],
    recent_messages: [
      {
        id: 'msg-1',
        conversation_id: 'conv-1',
        direction: 'inbound',
        body: 'Thanks, call me tomorrow.',
        created_at: '2026-12-20T15:00:00+00:00',
      },
    ],
    associated_context: { brokerage: 'QA Realty' },
    ...overrides,
  };
}

describe('CallsDetailsPanel', () => {
  it('renders authorized context, candidates, notes, recording and working actions', () => {
    render(
      <CallsDetailsPanel
        callDetail={detail()}
        obligationDetail={null}
        loading={false}
        error={null}
        restricted={false}
        createRecordingAudioUrl={vi.fn()}
        onSelectCall={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByTestId('call-detail-contact')).toHaveTextContent('QA Agent Alpha');
    expect(screen.getByTestId('mock-call-button')).toHaveTextContent('Call 6155559101');
    const textLinks = screen.getAllByRole('link', { name: 'Text' });
    expect(textLinks[0].getAttribute('href')).toContain('/messages?contact=agent%3Aagent-1');
    const openContact = screen.getByRole('link', { name: 'Open contact' });
    expect(openContact.getAttribute('href')).toBe('/agents?agent=agent-1');

    expect(screen.getByText('QA Buyer Alpha')).toBeInTheDocument();
    expect(screen.getByText(/matches multiple contacts/)).toBeInTheDocument();
    expect(screen.getByText('Caller asked for a morning callback.')).toBeInTheDocument();
    expect(screen.getByText(/3 missed calls/)).toBeInTheDocument();
    expect(screen.getByText('Thanks, call me tomorrow.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Load recording' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /resolve/i })).not.toBeInTheDocument();
  });

  it('shows restricted recording messaging and no Text link for unknown callers', () => {
    const base = detail();
    const unknown = detail({
      call: {
        ...base.call,
        contact_type: null,
        contact_type_label: 'Unknown caller',
        contact_id: null,
        contact_name: 'Unknown caller',
        is_unknown: true,
        recording_available: true,
        recording_authorized: false,
        recording_sid: null,
      },
      contact: {
        ...base.contact,
        contact_type: null,
        contact_id: null,
        name: 'Unknown caller',
        is_unknown: true,
        resolution: 'unmatched',
        candidates: [],
      },
      obligations: [],
      notes: [],
      recent_calls: [],
      recent_messages: [],
      associated_context: {},
    });

    render(
      <CallsDetailsPanel
        callDetail={unknown}
        obligationDetail={null}
        loading={false}
        error={null}
        restricted={false}
        createRecordingAudioUrl={vi.fn()}
        onSelectCall={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByTestId('mock-call-button')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Text' })).not.toBeInTheDocument();
    expect(screen.getByText(/recording exists but is restricted/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Load recording' })).not.toBeInTheDocument();
  });

  it('renders read-only grouped callback details with underlying calls', () => {
    const base = detail();
    const onSelectCall = vi.fn();
    render(
      <CallsDetailsPanel
        callDetail={null}
        obligationDetail={{
          obligation: {
            id: 'ob-1',
            state: 'needs_callback',
            origin: 'missed_inbound_call',
            phone_key: '6155559101',
            contact_phone: '6155559101',
            contact_type: 'agent',
            contact_type_label: 'Agent',
            contact_id: 'agent-1',
            contact_name: 'QA Agent Alpha',
            context_key: 'agent:agent-1',
            source_count: 3,
            first_missed_at: '2026-11-10T12:00:00+00:00',
            last_missed_at: '2026-12-26T18:00:00+00:00',
            first_required_attention_at: '2026-11-10T12:00:00+00:00',
            last_activity_at: '2026-12-26T18:00:00+00:00',
            attempt_count: 1,
            last_attempt_at: '2026-12-27T10:00:00+00:00',
            assigned_operator_id: 'op-1',
            assigned_operator_name: 'Rita Rep',
            assignment_source: 'relationship_owner',
            relationship_owner_id: 'op-1',
            relationship_owner_name: 'Rita Rep',
            relationship_status: 'Active',
            scheduled_event_id: null,
            scheduled_for: null,
            is_overdue: false,
            legacy_source_list_id: null,
          },
          calls: [base.call],
          notes: [],
        }}
        loading={false}
        error={null}
        restricted={false}
        createRecordingAudioUrl={vi.fn()}
        onSelectCall={onSelectCall}
        onClose={vi.fn()}
      />,
    );

    const panel = within(screen.getByTestId('obligation-detail-panel'));
    expect(panel.getByText('QA Agent Alpha')).toBeInTheDocument();
    expect(panel.getByText('3')).toBeInTheDocument();
    expect(panel.getByText(/read-only/)).toBeInTheDocument();
    expect(panel.queryByRole('button', { name: /resolve/i })).not.toBeInTheDocument();
    panel.getByText('Productive Conversation').closest('button')!.click();
    expect(onSelectCall).toHaveBeenCalledWith('call-1');
  });
});
