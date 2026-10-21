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
import { fireEvent, render, screen } from '@testing-library/preact';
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
  it('disables Nurture when a follow-up event is already scheduled', () => {
    renderModal({ event: { id: 'event-1', status: 'Pending' } });
    expect(screen.getByTestId('agent-nurture-btn')).toBeDisabled();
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
