/**
 * frontend/src/hooks/useCalendar.assignee.test.tsx
 *
 * Calendar visibility filtering (migration 086):
 *   - default fetch sends no filter (server defaults to own appointments).
 *   - employees get no filter options and never send assignee/scope params.
 *   - admins can view all org appointments or any individual operator.
 *   - managers can view all team appointments or direct reports only.
 *   - after a mutation the calendar refetches with the active filter.
 *   - Add Event passes the selected assignee to apiCreateEvent.
 */
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/preact';

vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client')>();
  return {
    ...actual,
    apiGetCalendar: vi.fn(),
    apiCreateEvent: vi.fn(),
  };
});

vi.mock('./useOrgOperators', () => ({
  useOrgOperators: () => ({
    operators: [
      { id: 'op-admin', username: 'admin', display_name: 'Ada Admin', role: 'admin', manager_id: null },
      { id: 'op-mgr', username: 'mgr', display_name: 'Mona Manager', role: 'manager', manager_id: null },
      { id: 'op-rep', username: 'rep', display_name: 'Rita Rep', role: 'employee', manager_id: 'op-mgr' },
      { id: 'op-emp2', username: 'emp2', display_name: 'Eli Employee', role: 'employee', manager_id: 'op-mgr' },
      { id: 'op-other', username: 'other', display_name: 'Owen Other', role: 'employee', manager_id: null },
    ],
    isLoadingOperators: false,
    operatorsError: null,
  }),
}));

import { useCalendar } from './useCalendar';
import { apiGetCalendar, apiCreateEvent } from '../api/client';
import { authState, type OperatorProfile, type OperatorRole } from '../lib/auth';

function setProfile(role: OperatorRole, id: string, username: string) {
  const profile: OperatorProfile = {
    username,
    id,
    email: null,
    first_name: username,
    last_name: 'User',
    role,
    manager_id: role === 'employee' ? 'op-mgr' : null,
    manager_name: null,
    prospect_dialer_access: true,
    agent_dialer_access: true,
    buyer_dialer_access: true,
    organization: { id: 'org-1', name: 'Org', is_approved: true },
  };
  authState.value = {
    isAuthenticated: true,
    token: 'test-token',
    username,
    profile,
  };
}

const EMPTY_CALENDAR = {
  year: 2026,
  month: 12,
  days: {},
  total_count: 0,
  day_counts: {},
};

const calendarMock = vi.mocked(apiGetCalendar);
const createEventMock = vi.mocked(apiCreateEvent);

beforeEach(() => {
  calendarMock.mockReset();
  calendarMock.mockResolvedValue(EMPTY_CALENDAR as any);
  createEventMock.mockReset();
  createEventMock.mockResolvedValue({ id: 'evt-new' } as any);
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('useCalendar visibility filter', () => {
  it('employee: defaults to own appointments with no filter options', async () => {
    setProfile('employee', 'op-rep', 'rep');
    const { result } = renderHook(() => useCalendar());

    await waitFor(() => expect(calendarMock).toHaveBeenCalled());
    const now = new Date();
    expect(calendarMock).toHaveBeenCalledWith(now.getFullYear(), now.getMonth() + 1);
    expect(result.current.canFilterCalendar).toBe(false);
    expect(result.current.calendarViewOptions).toEqual([]);
    expect(result.current.currentOperatorId).toBe('op-rep');
    expect(result.current.currentUsername).toBe('rep');
  });

  it('admin: My / All appointments / every other org operator', async () => {
    setProfile('admin', 'op-admin', 'admin');
    const { result } = renderHook(() => useCalendar());
    await waitFor(() => expect(calendarMock).toHaveBeenCalled());

    expect(result.current.canFilterCalendar).toBe(true);
    expect(result.current.calendarViewOptions).toEqual([
      { value: 'mine', label: 'My appointments' },
      { value: 'all', label: 'All appointments' },
      { value: 'member:op-mgr', label: 'Mona Manager' },
      { value: 'member:op-rep', label: 'Rita Rep' },
      { value: 'member:op-emp2', label: 'Eli Employee' },
      { value: 'member:op-other', label: 'Owen Other' },
    ]);

    act(() => result.current.setViewValue('all'));
    await waitFor(() =>
      expect(calendarMock).toHaveBeenLastCalledWith(
        expect.any(Number), expect.any(Number), { scope: 'all' },
      ),
    );

    act(() => result.current.setViewValue('member:op-rep'));
    await waitFor(() =>
      expect(calendarMock).toHaveBeenLastCalledWith(
        expect.any(Number), expect.any(Number), { assigneeId: 'op-rep' },
      ),
    );
  });

  it('manager: My / All team appointments / direct reports only', async () => {
    setProfile('manager', 'op-mgr', 'mgr');
    const { result } = renderHook(() => useCalendar());
    await waitFor(() => expect(calendarMock).toHaveBeenCalled());

    expect(result.current.canFilterCalendar).toBe(true);
    expect(result.current.calendarViewOptions).toEqual([
      { value: 'mine', label: 'My appointments' },
      { value: 'all', label: 'All team appointments' },
      { value: 'member:op-rep', label: 'Rita Rep' },
      { value: 'member:op-emp2', label: 'Eli Employee' },
    ]);
  });

  it('passes the selected assignee on Add Event and refreshes with the active filter', async () => {
    setProfile('admin', 'op-admin', 'admin');
    const { result } = renderHook(() => useCalendar());
    await waitFor(() => expect(calendarMock).toHaveBeenCalled());

    act(() => result.current.setViewValue('member:op-rep'));
    await waitFor(() =>
      expect(calendarMock).toHaveBeenLastCalledWith(
        expect.any(Number), expect.any(Number), { assigneeId: 'op-rep' },
      ),
    );

    await act(async () => {
      const ok = await result.current.handleAddEvent(
        'lead-1', null, null, '2026-12-22T10:00:00', 'Call back', null, 'op-admin',
      );
      expect(ok).toBe(true);
    });

    expect(createEventMock).toHaveBeenCalledWith(expect.objectContaining({
      lead_id: 'lead-1',
      event_time: '2026-12-22T10:00:00',
      assigned_operator_id: 'op-admin',
    }));

    // Refresh after the mutation keeps the selected member filter.
    await waitFor(() => expect(calendarMock.mock.calls.length).toBeGreaterThanOrEqual(3));
    expect(calendarMock).toHaveBeenLastCalledWith(
      expect.any(Number), expect.any(Number), { assigneeId: 'op-rep' },
    );
  });
});
