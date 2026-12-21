/**
 * frontend/src/components/presenters/AppointmentAssigneeUi.test.tsx
 *
 * Appointment assignee UI surfaces (migration 086):
 *   - Follow-up modal picks an assignee at creation (default self), passes
 *     it to onSchedule, and shows the existing assignee read-only on reschedule.
 *   - Calendar Add Event modal picks an assignee at creation.
 *   - Day modal flags each appointment with its assignee, marking the viewer's
 *     own appointments as "You" and noting "Set by you" for appointments an
 *     employee booked for someone else.
 *   - Calendar filter offers My / All / individual member options to
 *     admins/managers and is hidden otherwise.
 *   - apiGetCalendar passes assignee/scope query params through the gateway.
 */
import { describe, expect, it, vi, afterEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/preact';

import { FollowUpModal } from './FollowUpModal';
import { AddEventModal } from './AddEventModal';
import { DayLeadsModal } from './DayLeadsModal';
import { CalendarPresenter } from './CalendarPresenter';
import { apiGetCalendar } from '../../api/client';
import type { OrgOperator } from '../../api/client';
import type { Agent, CalendarDayItem } from '../../lib/types';

vi.mock('../../hooks/useFollowUpAgenda', () => ({
  useFollowUpAgenda: () => ({
    dayEvents: [],
    conflictWarning: null,
    isLoadingAgenda: false,
  }),
}));

vi.mock('../../hooks/useVoice', () => ({
  useVoice: () => ({
    isMuted: false,
    makeCall: vi.fn(),
    hangup: vi.fn(),
    toggleMute: vi.fn(),
    tagDisposition: vi.fn(),
    sendDTMF: vi.fn(),
    clearSentDigits: vi.fn(),
    sentDigits: [],
    status: 'ready',
  }),
}));

const ASSIGNEES: OrgOperator[] = [
  { id: 'op-rep', username: 'rep', display_name: 'Rita Rep', role: 'employee', manager_id: 'op-mgr' },
  { id: 'op-admin', username: 'admin', display_name: 'Ada Admin', role: 'admin', manager_id: null },
];

function makeItem(overrides: Partial<CalendarDayItem> = {}): CalendarDayItem {
  return {
    id: 'evt-1',
    event_time: '2026-12-21T10:00:00',
    status: 'Pending',
    lead_id: 'lead-1',
    agent_id: null,
    buyer_id: null,
    operator_id: 'rep',
    assigned_operator_id: 'op-rep',
    assigned_operator_name: 'Rita Rep',
    address: '1 Main St',
    kanban_stage: 'Negotiation',
    owner_name: 'Jane Seller',
    owner_phone: '555-0100',
    owner_email: 'jane@example.com',
    listed_price: null,
    lead_source: null,
    lead_notes: 'Call back',
    agent_name: null,
    agent_phone: null,
    agent_email: null,
    buyer_name: null,
    buyer_phone: null,
    buyer_email: null,
    recurrence_id: null,
    recurrence_start: null,
    recurrence_weekdays: null,
    recurrence_times: null,
    recurrence_until: null,
    recurrence_canceled_at: null,
    ...overrides,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('FollowUpModal assignee picker', () => {
  it('defaults to the current operator and passes the chosen assignee on create', () => {
    const onSchedule = vi.fn();
    render(
      <FollowUpModal
        isOpen
        leadId={null}
        agentId="agent-1"
        initialDate="2026-12-21"
        initialTime="10:00"
        assignees={ASSIGNEES}
        defaultAssigneeId="op-rep"
        onClose={() => {}}
        onSchedule={onSchedule}
      />,
    );

    const select = screen.getByTestId('follow-up-assignee-select') as HTMLSelectElement;
    expect(select.value).toBe('op-rep');
    fireEvent.change(select, { target: { value: 'op-admin' } });
    fireEvent.click(screen.getByTestId('follow-up-confirm-btn'));

    expect(onSchedule).toHaveBeenCalledWith(
      null, 'agent-1', null, '2026-12-21T10:00:00', '', null, 'op-admin',
    );
  });

  it('locks the assignee on reschedule (read-only, no picker, null passed)', () => {
    const onSchedule = vi.fn();
    render(
      <FollowUpModal
        isOpen
        leadId={null}
        agentId="agent-1"
        initialDate="2026-12-21"
        initialTime="11:00"
        editingEventId="evt-1"
        assignees={ASSIGNEES}
        defaultAssigneeId="op-rep"
        initialAssigneeId="op-admin"
        initialAssigneeName="Ada Admin"
        allowRecurring={false}
        onClose={() => {}}
        onSchedule={onSchedule}
      />,
    );

    expect(screen.queryByTestId('follow-up-assignee-select')).toBeNull();
    expect(screen.getByTestId('follow-up-assignee-readonly')).toHaveTextContent('⚑ Ada Admin');
    fireEvent.click(screen.getByTestId('follow-up-confirm-btn'));
    expect(onSchedule).toHaveBeenCalledWith(
      null, 'agent-1', null, '2026-12-21T11:00:00', '', null, null,
    );
  });
});

describe('AddEventModal assignee picker', () => {
  it('defaults to the current operator and submits the chosen assignee', async () => {
    const agent = { id: 'agent-1', full_name: 'Adam Agent', phone: '555-0200' } as unknown as Agent;
    const onSubmit = vi.fn(async () => true);

    render(
      <AddEventModal
        isOpen
        date="2026-12-21"
        searchLeads={vi.fn(async () => [])}
        searchAgents={vi.fn(async () => [agent])}
        searchBuyers={vi.fn(async () => [])}
        allowedOwnerTypes={['agent']}
        assignees={ASSIGNEES}
        defaultAssigneeId="op-rep"
        onClose={() => {}}
        onSubmit={onSubmit}
      />,
    );

    const select = screen.getByTestId('add-event-assignee-select') as HTMLSelectElement;
    expect(select.value).toBe('op-rep');

    const search = screen.getByTestId('add-event-agent-search');
    fireEvent.input(search, { target: { value: 'Ad' } });
    const result = await screen.findByText('Adam Agent', {}, { timeout: 2000 });
    fireEvent.mouseDown(result.closest('button')!);

    fireEvent.input(screen.getByTestId('add-event-time-input'), { target: { value: '09:30' } });
    fireEvent.change(select, { target: { value: 'op-admin' } });
    fireEvent.click(screen.getByTestId('add-event-submit-btn'));

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith(
        null, 'agent-1', null, '2026-12-21T09:30:00', '', null, 'op-admin',
      ),
    );
  });

  it('hides the picker when no operators are supplied (legacy callers)', () => {
    render(
      <AddEventModal
        isOpen
        date="2026-12-21"
        searchLeads={vi.fn(async () => [])}
        searchAgents={vi.fn(async () => [])}
        searchBuyers={vi.fn(async () => [])}
        onClose={() => {}}
        onSubmit={vi.fn(async () => true)}
      />,
    );
    expect(screen.queryByTestId('add-event-assignee-select')).toBeNull();
  });
});

describe('DayLeadsModal assignee flags', () => {
  it('flags each appointment with its assignee and distinguishes set-by-you appointments', () => {
    const leads: CalendarDayItem[] = [
      makeItem({
        id: 'evt-own',
        assigned_operator_id: 'op-rep',
        assigned_operator_name: 'Rita Rep',
        operator_id: 'rep',
      }),
      makeItem({
        id: 'evt-for-admin',
        assigned_operator_id: 'op-admin',
        assigned_operator_name: 'Ada Admin',
        operator_id: 'rep',
      }),
      makeItem({
        id: 'evt-legacy',
        assigned_operator_id: null,
        assigned_operator_name: null,
        operator_id: 'admin',
      }),
      makeItem({
        id: 'evt-other-creator',
        assigned_operator_id: 'op-admin',
        assigned_operator_name: 'Ada Admin',
        operator_id: 'admin',
      }),
    ];

    render(
      <DayLeadsModal
        date="2026-12-21"
        leads={leads}
        currentOperatorId="op-rep"
        currentUsername="rep"
        onClose={() => {}}
        onReschedule={() => {}}
        onDeleteEvent={() => {}}
        onSetEventStatus={() => {}}
      />,
    );

    expect(screen.getByTestId('event-assignee-evt-own')).toHaveTextContent('⚑ You');
    expect(screen.queryByTestId('event-set-by-you-evt-own')).toBeNull();

    expect(screen.getByTestId('event-assignee-evt-for-admin')).toHaveTextContent('⚑ Ada Admin');
    expect(screen.getByTestId('event-set-by-you-evt-for-admin')).toHaveTextContent('Set by you');

    expect(screen.getByTestId('event-assignee-evt-legacy')).toHaveTextContent('⚑ Unassigned');
    expect(screen.queryByTestId('event-set-by-you-evt-legacy')).toBeNull();

    expect(screen.getByTestId('event-assignee-evt-other-creator')).toHaveTextContent('⚑ Ada Admin');
    expect(screen.queryByTestId('event-set-by-you-evt-other-creator')).toBeNull();
  });
});

describe('CalendarPresenter visibility filter', () => {
  const baseProps = {
    year: 2026,
    month: 12,
    totalCount: 0,
    dayCounts: {},
    onPrevMonth: () => {},
    onNextMonth: () => {},
    onDayClick: () => {},
  };

  it('renders My / All / member options and reports changes', () => {
    const onViewChange = vi.fn();
    render(
      <CalendarPresenter
        {...baseProps}
        canFilter
        viewValue="mine"
        viewOptions={[
          { value: 'mine', label: 'My appointments' },
          { value: 'all', label: 'All team appointments' },
          { value: 'member:op-rep', label: 'Rita Rep' },
        ]}
        onViewChange={onViewChange}
      />,
    );

    const select = screen.getByTestId('calendar-view-filter') as HTMLSelectElement;
    expect(select.value).toBe('mine');
    expect(screen.getByRole('option', { name: 'All team appointments' })).toBeInTheDocument();
    fireEvent.change(select, { target: { value: 'member:op-rep' } });
    expect(onViewChange).toHaveBeenCalledWith('member:op-rep');
  });

  it('hides the filter for employees / legacy callers', () => {
    render(<CalendarPresenter {...baseProps} />);
    expect(screen.queryByTestId('calendar-view-filter')).toBeNull();
  });
});

describe('apiGetCalendar assignee query params', () => {
  it('sends no filter by default and forwards assignee_id / scope', async () => {
    const payload = { year: 2026, month: 12, days: {}, total_count: 0, day_counts: {} };
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async () =>
        new Response(JSON.stringify(payload), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );

    await apiGetCalendar(2026, 12);
    expect(fetchSpy.mock.calls[0][0]).toBe('/api/calendar?year=2026&month=12');

    await apiGetCalendar(2026, 12, { assigneeId: 'op-admin' });
    expect(fetchSpy.mock.calls[1][0]).toBe(
      '/api/calendar?year=2026&month=12&assignee_id=op-admin',
    );

    await apiGetCalendar(2026, 12, { scope: 'all' });
    expect(fetchSpy.mock.calls[2][0]).toBe('/api/calendar?year=2026&month=12&scope=all');
  });
});
