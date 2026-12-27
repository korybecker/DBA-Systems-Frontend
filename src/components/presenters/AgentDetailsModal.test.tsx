/**
 * frontend/src/components/presenters/AgentDetailsModal.test.tsx
 *
 * Pins the Submit Offer hand-off: the button sits in the action row to the
 * right of Schedule Meeting and calls onSubmitOffer with the agent id, so the
 * parent can close this details modal and open the shared Offer modal in its
 * place. CallButton/CallHistory are stubbed — they need the voice context and
 * a network fetch that are irrelevant to this contract.
 */

import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { Router } from 'wouter-preact';

vi.mock('../common/CallButton', () => ({ CallButton: () => null }));
vi.mock('../common/CallHistory', () => ({ CallHistory: () => null }));

import { AgentDetailsModal } from './AgentDetailsModal';

const AGENT = {
  id: 'agent-1',
  full_name: 'Pat Broker',
  phone: '+13145559999',
  email: 'pat@example.com',
  state_licensed: true,
  license_number: 'MO-123',
  licensed_city: 'Nashville',
  licensed_state: 'TN',
  connection_status: 'Cold',
  list_id: 'agent-callbacks-list',
  description: null,
  last_contacted_at: null,
  created_at: '2026-01-01T00:00:00+00:00',
  updated_at: '2026-01-01T00:00:00+00:00',
};

function renderModal(overrides: Record<string, unknown> = {}) {
  const props: any = {
    isOpen: true,
    agent: AGENT,
    properties: [],
    onClose: vi.fn(),
    onDelete: vi.fn(),
    onChangeStatus: vi.fn(),
    onScheduleMeeting: vi.fn(),
    ...overrides,
  };
  return render(
    <Router>
      <AgentDetailsModal {...props} />
    </Router>,
  );
}

describe('AgentDetailsModal follow-up split', () => {
  it('leaves Nurture enabled even when a follow-up event is already scheduled', () => {
    renderModal({ event: { id: 'event-1', status: 'Pending' } });
    expect(screen.getByTestId('agent-nurture-btn')).not.toBeDisabled();
  });

  it('leaves Nurture enabled without a follow-up', () => {
    renderModal();
    expect(screen.getByTestId('agent-nurture-btn')).not.toBeDisabled();
  });

  it('calls onSendToCallAgain with the agent id', () => {
    const onSendToCallAgain = vi.fn();
    renderModal({ onSendToCallAgain });

    fireEvent.click(screen.getByTestId('agent-call-again-btn'));

    expect(onSendToCallAgain).toHaveBeenCalledWith('agent-1');
  });

  it('omits Call Again when no handler is supplied', () => {
    renderModal();
    expect(screen.queryByTestId('agent-call-again-btn')).toBeNull();
  });
});

describe('AgentDetailsModal profile editing', () => {
  it('edits all profile fields through the single Edit button', async () => {
    const onSaveAgent = vi.fn();
    renderModal({ onSaveAgent });

    fireEvent.click(screen.getByTestId('agent-profile-edit-btn'));

    const nameInput = screen.getByTestId('agent-edit-name') as HTMLInputElement;
    expect(nameInput.value).toBe('Pat Broker');
    expect((screen.getByTestId('agent-edit-phone') as HTMLInputElement).value).toBe(
      '+13145559999',
    );
    expect((screen.getByTestId('agent-edit-email') as HTMLInputElement).value).toBe(
      'pat@example.com',
    );
    expect((screen.getByTestId('agent-edit-licensed-city') as HTMLInputElement).value).toBe(
      'Nashville',
    );
    expect((screen.getByTestId('agent-edit-licensed-state') as HTMLInputElement).value).toBe('TN');

    fireEvent.input(nameInput, { target: { value: 'Patricia Broker' } });
    fireEvent.input(screen.getByTestId('agent-edit-phone'), {
      target: { value: '+13145550001' },
    });
    fireEvent.input(screen.getByTestId('agent-edit-brokerage'), {
      target: { value: 'ACME Realty' },
    });
    fireEvent.input(screen.getByTestId('agent-edit-email'), {
      target: { value: 'PATRICIA@Example.com' },
    });
    fireEvent.input(screen.getByTestId('agent-edit-license-number'), {
      target: { value: 'TN-999' },
    });
    fireEvent.input(screen.getByTestId('agent-edit-licensed-city'), {
      target: { value: 'Memphis' },
    });
    fireEvent.input(screen.getByTestId('agent-edit-licensed-state'), {
      target: { value: 'tn' },
    });
    fireEvent.click(screen.getByTestId('agent-edit-licensed'));
    fireEvent.click(screen.getByTestId('agent-profile-save-btn'));

    await waitFor(() =>
      expect(onSaveAgent).toHaveBeenCalledWith('agent-1', {
        full_name: 'Patricia Broker',
        phone: '+13145550001',
        brokerage: 'ACME Realty',
        email: 'patricia@example.com',
        state_licensed: false,
        license_number: 'TN-999',
        licensed_city: 'Memphis',
        licensed_state: 'TN',
      }),
    );
  });

  it('cancels profile editing without saving', () => {
    const onSaveAgent = vi.fn();
    renderModal({ onSaveAgent });

    fireEvent.click(screen.getByTestId('agent-profile-edit-btn'));
    fireEvent.input(screen.getByTestId('agent-edit-name'), {
      target: { value: 'Changed Name' },
    });
    fireEvent.click(screen.getByTestId('agent-profile-cancel-btn'));

    expect(onSaveAgent).not.toHaveBeenCalled();
    expect(screen.queryByTestId('agent-edit-name')).toBeNull();
    expect(screen.getByText('Pat Broker')).toBeInTheDocument();
  });

  it('omits the profile Edit button without a save handler', () => {
    renderModal();
    expect(screen.queryByTestId('agent-profile-edit-btn')).toBeNull();
  });
});

describe('AgentDetailsModal Submit Offer', () => {
  it('renders the button to the right of Schedule Meeting', () => {
    renderModal({ onSubmitOffer: vi.fn() });

    const labels = screen.getAllByRole('button').map((b) => b.textContent?.trim() ?? '');
    expect(labels).toContain('Schedule Meeting');
    expect(labels).toContain('⚡ Submit Offer');
    expect(labels.indexOf('⚡ Submit Offer')).toBe(labels.indexOf('Schedule Meeting') + 1);
  });

  it('calls onSubmitOffer with the agent id', () => {
    const onSubmitOffer = vi.fn();
    renderModal({ onSubmitOffer });

    fireEvent.click(screen.getByTestId('agent-submit-offer-btn'));

    expect(onSubmitOffer).toHaveBeenCalledWith('agent-1');
  });

  it('omits the button when no handler is supplied', () => {
    renderModal();
    expect(screen.queryByTestId('agent-submit-offer-btn')).toBeNull();
  });
});


describe('AgentDetailsModal email states', () => {
  it('shows Email not provided with an Add email action for missing email', () => {
    const onSaveAgent = vi.fn();
    renderModal({
      agent: { ...AGENT, email: null, email_status: 'unknown' },
      onSaveAgent,
    });

    expect(screen.getByTestId('agent-email-not-provided')).toHaveTextContent(
      'Email not provided',
    );
    expect(screen.queryByText('pat@example.com')).toBeNull();

    fireEvent.click(screen.getByTestId('agent-add-email-btn'));
    expect((screen.getByTestId('agent-edit-email') as HTMLInputElement).value).toBe('');
  });

  it('treats legacy synthetic scraped.com email as not provided and never prefills it', () => {
    renderModal({
      agent: {
        ...AGENT,
        email: 'pat.broker.3145559999@scraped.com',
        email_status: 'unverified',
      },
      onSaveAgent: vi.fn(),
    });

    expect(screen.queryByText(/scraped\.com/)).toBeNull();
    expect(screen.getByTestId('agent-email-not-provided')).toHaveTextContent(
      'Email not provided',
    );

    fireEvent.click(screen.getByTestId('agent-add-email-btn'));
    expect((screen.getByTestId('agent-edit-email') as HTMLInputElement).value).toBe('');
  });

  it('records a genuine email on the existing agent without duplicating it', async () => {
    const onSaveAgent = vi.fn();
    renderModal({
      agent: { ...AGENT, email: null, email_status: 'unknown' },
      onSaveAgent,
    });

    fireEvent.click(screen.getByTestId('agent-add-email-btn'));
    fireEvent.input(screen.getByTestId('agent-edit-email'), {
      target: { value: 'Patricia@Example.com' },
    });
    fireEvent.click(screen.getByTestId('agent-profile-save-btn'));

    await waitFor(() =>
      expect(onSaveAgent).toHaveBeenCalledWith(
        'agent-1',
        expect.objectContaining({ email: 'patricia@example.com' }),
      ),
    );
  });

  it('rejects a synthetic placeholder entered in the edit form', async () => {
    const onSaveAgent = vi.fn();
    renderModal({ onSaveAgent });

    fireEvent.click(screen.getByTestId('agent-profile-edit-btn'));
    fireEvent.input(screen.getByTestId('agent-edit-email'), {
      target: { value: 'pat.broker.3145559999@scraped.com' },
    });
    fireEvent.click(screen.getByTestId('agent-profile-save-btn'));

    await waitFor(() =>
      expect(screen.getByText(/placeholder/i)).toBeInTheDocument(),
    );
    expect(onSaveAgent).not.toHaveBeenCalled();
  });

  it('shows the verification state badge for a real email', () => {
    renderModal({
      agent: { ...AGENT, email: 'pat@example.com', email_status: 'verified' },
    });
    expect(screen.getByText('Verified')).toBeInTheDocument();
  });
});

describe('AgentDetailsModal relationship ownership (migration 089)', () => {
  const operators = [
    { id: 'op-1', display_name: 'Rita Rep', username: 'rita', role: 'employee' },
  ] as any;

  it('shows an unassigned owner and lets the caller take ownership', () => {
    const onUpdateOwner = vi.fn();
    renderModal({
      agent: { ...AGENT, owner_operator_id: null, owner_name: null },
      operators,
      currentOperatorId: 'op-1',
      onUpdateOwner,
    });

    expect(screen.getByTestId('agent-details-owner')).toHaveTextContent('Unassigned');
    fireEvent.click(screen.getByTestId('agent-take-ownership-btn'));
    expect(onUpdateOwner).toHaveBeenCalledWith('op-1');
  });

  it('shows the owner name/initials and notes attribution', () => {
    renderModal({
      agent: {
        ...AGENT,
        owner_operator_id: 'op-1',
        owner_name: 'Rita Rep',
        description: 'Call next week',
        notes_updated_by_name: 'Bob Rep',
      },
      operators,
      currentOperatorId: 'op-2',
    });

    expect(screen.getByTestId('agent-details-owner-name')).toHaveTextContent('Rita Rep');
    expect(screen.getByTestId('agent-notes-attribution')).toHaveTextContent('Last edited by Bob Rep');
  });
});

describe('AgentDetailsModal relationship commitments and conversations', () => {
  it('labels the action Log Conversation and shows sourced conversation records', () => {
    renderModal({
      onRecordMeaningfulInteraction: vi.fn(),
      agent: {
        ...AGENT,
        meaningful_interactions: [
          {
            id: 'mi-1',
            entity_type: 'agent',
            entity_id: 'agent-1',
            source_type: 'sms',
            source_id: 'SM-1',
            source_label: 'SMS',
            notes: 'Asked for inventory update',
            occurred_at: '2026-01-05T10:00:00+00:00',
            created_at: '2026-01-05T10:00:00+00:00',
          },
        ],
      },
    });
    expect(screen.getByTestId('agent-meaningful-interaction-btn')).toHaveTextContent('Log Conversation');
    expect(screen.getByTestId('agent-conversations-list')).toHaveTextContent('SMS');
    expect(screen.getByTestId('agent-conversations-list')).toHaveTextContent('Asked for inventory update');
  });

  it('distinguishes overdue and upcoming commitments with scheduler and assignee', () => {
    renderModal({
      agent: {
        ...AGENT,
        connection_status: 'Active',
        relationship_status: 'Active',
        pending_commitments: [
          {
            id: 'c-overdue',
            event_time: '2026-01-01T10:00:00+00:00',
            is_overdue: true,
            status: 'overdue',
            assigned_operator_name: 'Morgan Manager',
            scheduled_by_name: 'Caller Two',
          },
          {
            id: 'c-upcoming',
            event_time: '2099-01-01T10:00:00+00:00',
            is_overdue: false,
            status: 'upcoming',
            assigned_operator_name: 'Caller Two',
            scheduled_by_name: 'Morgan Manager',
          },
        ],
      },
    });
    const overdue = screen.getByTestId('agent-commitment-c-overdue');
    const upcoming = screen.getByTestId('agent-commitment-c-upcoming');
    expect(overdue).toHaveTextContent('Overdue');
    expect(overdue).not.toHaveTextContent('Upcoming');
    expect(overdue).toHaveTextContent('Scheduled by Caller Two');
    expect(overdue).toHaveTextContent('Assigned to Morgan Manager');
    expect(upcoming).toHaveTextContent('Upcoming');
    expect(upcoming).toHaveTextContent('Scheduled by Morgan Manager');
    expect(upcoming).toHaveTextContent('Assigned to Caller Two');
  });

  it('labels a past pending meeting as Overdue Meeting, never Upcoming', () => {
    renderModal({
      event: {
        id: 'event-past',
        status: 'Pending',
        event_time: '2026-01-01T10:00:00+00:00',
        notes: 'Past meeting',
        assigned_by_operator_name: 'Caller Two',
        assigned_operator_name: 'Morgan Manager',
      },
    });
    expect(screen.getByText('Overdue Meeting')).toBeInTheDocument();
    expect(screen.queryByText('Upcoming Meeting')).toBeNull();
    expect(screen.getByText(/Scheduled by Caller Two/)).toBeInTheDocument();
    expect(screen.getByText(/Assigned to Morgan Manager/)).toBeInTheDocument();
  });
});
