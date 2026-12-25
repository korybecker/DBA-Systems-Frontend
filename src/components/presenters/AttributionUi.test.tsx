/**
 * frontend/src/components/presenters/AttributionUi.test.tsx
 *
 * Activity + follow-up attribution display (migration 089):
 *  - CallHistory shows the operator for each call (or Unattributed) and lets
 *    managers filter activity by representative.
 *  - Calendar day follow-up cards show Assigned By / Created By / Completed By.
 */

import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/preact';

import { CallHistory } from '../common/CallHistory';
import { DayLeadsModal } from './DayLeadsModal';

describe('CallHistory attribution', () => {
  const logs = [
    {
      id: 'call-1',
      recording_sid: null,
      direction: 'outbound',
      duration: 42,
      recording_url: null,
      disposition: 'Answered',
      created_at: '2026-12-20T10:00:00.000Z',
      operator_id: 'bob',
      operator_name: 'Bob Rep',
    },
    {
      id: 'call-2',
      recording_sid: null,
      direction: 'inbound',
      duration: 0,
      recording_url: null,
      disposition: null,
      created_at: '2026-12-20T09:00:00.000Z',
      operator_id: null,
      operator_name: null,
    },
  ];

  it('shows operator names and Unattributed for legacy/missed calls', async () => {
    const loader = vi.fn(async () => logs);
    render(
      <CallHistory
        leadId="lead-1"
        loadCallLogs={loader as any}
        createRecordingAudioUrl={vi.fn()}
      />,
    );
    expect(await screen.findByTestId('call-operator-call-1')).toHaveTextContent(
      'Operator: Bob Rep',
    );
    expect(screen.getByTestId('call-operator-call-2')).toHaveTextContent(
      'Operator: Unattributed',
    );
  });

  it('filters by representative for managers', async () => {
    const loader = vi.fn(async () => logs);
    render(
      <CallHistory
        agentId="agent-1"
        loadCallLogs={loader as any}
        createRecordingAudioUrl={vi.fn()}
        operators={[
          { id: 'op-1', display_name: 'Bob Rep', username: 'bob' },
          { id: 'op-2', display_name: 'Rita Rep', username: 'rita' },
        ]}
      />,
    );
    await screen.findByTestId('call-operator-call-1');
    fireEvent.change(screen.getByTestId('call-history-operator-filter'), {
      target: { value: 'op-2' },
    });
    await waitFor(() =>
      expect(loader).toHaveBeenCalledWith(
        expect.objectContaining({ operatorId: 'op-2', agentId: 'agent-1' }),
      ),
    );
  });
});

describe('DayLeadsModal follow-up attribution', () => {
  it('shows assignee, assigner, creator, and completer distinctly', () => {
    const item = {
      id: 'evt-1',
      event_time: '2026-12-26T10:00:00.000Z',
      notes: 'Call seller',
      status: 'Completed',
      lead_id: 'lead-1',
      agent_id: null,
      buyer_id: null,
      address: '1 Main St',
      kanban_stage: 'Prospect',
      assigned_operator_id: 'op-2',
      assigned_operator_name: 'Rita Rep',
      assigned_by_operator_name: 'Alice Rep',
      created_by_operator_name: 'Sam Creator',
      completed_by_operator_name: 'Bob Finisher',
    } as any;
    render(
      <DayLeadsModal
        date="2026-12-26"
        leads={[item]}
        onClose={vi.fn()}
        onReschedule={vi.fn()}
        onDeleteEvent={vi.fn()}
        onSetEventStatus={vi.fn()}
      />,
    );
    expect(screen.getByTestId('event-assignee-evt-1')).toHaveTextContent('Rita Rep');
    expect(screen.getByTestId('event-assigned-by-evt-1')).toHaveTextContent(
      'Assigned by Alice Rep',
    );
    expect(screen.getByTestId('event-created-by-evt-1')).toHaveTextContent(
      'Created by Sam Creator',
    );
    expect(screen.getByTestId('event-completed-by-evt-1')).toHaveTextContent(
      'Completed by Bob Finisher',
    );
  });
});
