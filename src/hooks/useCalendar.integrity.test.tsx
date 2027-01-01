/**
 * frontend/src/hooks/useCalendar.integrity.test.tsx
 *
 * Phase 5F.2 integrity regressions: mutation-completed reloads resolve the
 * current authorized month/scope/session; request identity includes month,
 * year, session and reporting scope; and live reporting-roster changes clear
 * or prevent reopening of newly unauthorized calendar detail while preserving
 * authorized detail on ordinary same-scope background refreshes.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/preact';

const operatorState = vi.hoisted(() => ({
  operators: [
    { id: 'op-admin', username: 'admin', display_name: 'Ada Admin', role: 'admin', manager_id: null },
    { id: 'op-mgr', username: 'mgr', display_name: 'Mona Manager', role: 'manager', manager_id: null },
    { id: 'op-rep', username: 'rep', display_name: 'Rita Rep', role: 'employee', manager_id: 'op-mgr' },
    { id: 'op-emp2', username: 'emp2', display_name: 'Eli Employee', role: 'employee', manager_id: 'op-mgr' },
  ],
}));

vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client')>();
  return {
    ...actual,
    apiGetCalendar: vi.fn(),
    apiCreateEvent: vi.fn(),
    apiUpdateEvent: vi.fn(),
    apiDeleteEvent: vi.fn(),
    apiStopRecurringEvents: vi.fn(),
  };
});

vi.mock('./useOrgOperators', () => ({
  useOrgOperators: () => ({
    operators: operatorState.operators,
    isLoadingOperators: false,
    operatorsError: null,
  }),
}));

import { apiCreateEvent, apiGetCalendar, apiUpdateEvent } from '../api/client';
import { useCalendar } from './useCalendar';
import { authState, type OperatorProfile, type OperatorRole } from '../lib/auth';
import { trainingContextActive } from '../lib/academy';
import {
  markWorkspaceContextLoading,
  nextWorkspaceContextRequestId,
  resetWorkspaceContext,
  setWorkspaceContextData,
  workspaceContextScopeKey,
  workspaceContextState,
} from '../lib/workspaceContext';
import type { WorkspaceContextResponse } from '../api/client';

function profileFor(role: OperatorRole, id: string, username: string): OperatorProfile {
  return {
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
}

function setProfile(role: OperatorRole, id: string, username: string, token = 'test-token') {
  authState.value = {
    isAuthenticated: true,
    token,
    username,
    profile: profileFor(role, id, username),
  };
}

const CONTEXT: WorkspaceContextResponse = {
  enabled: true,
  default_route: '/calendar',
  primary_workspace_key: 'personal',
  workspaces: [],
  personal_modules: [],
};

function seedWorkspaceContext(token = 'test-token') {
  const scopeKey = workspaceContextScopeKey(authState.value.profile, token, false);
  const requestId = nextWorkspaceContextRequestId();
  markWorkspaceContextLoading(scopeKey, requestId, false);
  setWorkspaceContextData(scopeKey, requestId, CONTEXT);
}

function revalidateWorkspaceContext() {
  const state = workspaceContextState.value;
  const previous = state.lastSucceededAt ?? 0;
  const requestId = nextWorkspaceContextRequestId();
  markWorkspaceContextLoading(state.scopeKey!, requestId, true);
  setWorkspaceContextData(state.scopeKey!, requestId, CONTEXT);
  const latest = workspaceContextState.value;
  if (latest.lastSucceededAt === previous) {
    workspaceContextState.value = { ...latest, lastSucceededAt: previous + 1 };
  }
}

const now = new Date();
const YEAR = now.getFullYear();
const MONTH = now.getMonth() + 1;
const pad = (value: number) => String(value).padStart(2, '0');
const DAY_KEY = `${YEAR}-${pad(MONTH)}-05`;
const NEXT_MONTH = MONTH === 12 ? { year: YEAR + 1, month: 1 } : { year: YEAR, month: MONTH + 1 };
const NEXT_DAY_KEY = `${NEXT_MONTH.year}-${pad(NEXT_MONTH.month)}-05`;

function eventFor(id: string, assignedOperatorId: string | null, dayKey = DAY_KEY) {
  return {
    id,
    event_time: `${dayKey}T10:00:00`,
    status: 'Pending',
    lead_id: `lead-${id}`,
    agent_id: null,
    buyer_id: null,
    operator_id: 'mgr',
    assigned_operator_id: assignedOperatorId,
    assigned_operator_name: assignedOperatorId,
    address: '123 Test St',
    kanban_stage: 'New',
    owner_name: 'Owner',
    owner_phone: null,
    owner_email: null,
    listed_price: null,
    lead_source: null,
    lead_notes: 'Event notes',
    agent_name: null,
    agent_phone: null,
    agent_email: null,
  } as any;
}

function calendarFor(year: number, month: number, days: Record<string, any[]>) {
  return {
    year,
    month,
    days,
    day_counts: Object.fromEntries(Object.entries(days).map(([day, items]) => [day, items.length])),
    total_count: Object.values(days).reduce((sum, items) => sum + items.length, 0),
    commitments: [],
  } as any;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const calendarMock = vi.mocked(apiGetCalendar);
const createEventMock = vi.mocked(apiCreateEvent);
const updateEventMock = vi.mocked(apiUpdateEvent);

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  operatorState.operators = [
    { id: 'op-admin', username: 'admin', display_name: 'Ada Admin', role: 'admin', manager_id: null },
    { id: 'op-mgr', username: 'mgr', display_name: 'Mona Manager', role: 'manager', manager_id: null },
    { id: 'op-rep', username: 'rep', display_name: 'Rita Rep', role: 'employee', manager_id: 'op-mgr' },
    { id: 'op-emp2', username: 'emp2', display_name: 'Eli Employee', role: 'employee', manager_id: 'op-mgr' },
  ];
  trainingContextActive.value = false;
  resetWorkspaceContext();
  window.history.replaceState(null, '', '/calendar');
});

afterEach(() => {
  resetWorkspaceContext();
});

describe('useCalendar stale reload and detail integrity', () => {
  it('resolves the current month and authorized scope when a mutation completes asynchronously', async () => {
    setProfile('manager', 'op-mgr', 'mgr');
    seedWorkspaceContext();
    calendarMock.mockResolvedValue(calendarFor(YEAR, MONTH, {
      [DAY_KEY]: [eventFor('evt-initial', 'op-mgr')],
    }));
    const create = deferred<any>();
    createEventMock.mockReturnValueOnce(create.promise);

    const { result } = renderHook(() => useCalendar());
    await waitFor(() => expect(result.current.data?.total_count).toBe(1));

    act(() => result.current.setViewValue('member:op-rep'));
    await waitFor(() =>
      expect(calendarMock).toHaveBeenLastCalledWith(YEAR, MONTH, { assigneeId: 'op-rep' }),
    );
    await waitFor(() => expect(result.current.data?.total_count).toBe(1));

    let mutation!: Promise<boolean>;
    act(() => {
      mutation = result.current.handleAddEvent(
        'lead-1',
        null,
        null,
        `${NEXT_DAY_KEY}T10:00:00`,
        'Callback',
        null,
        'op-mgr',
      );
    });
    await waitFor(() => expect(createEventMock).toHaveBeenCalledTimes(1));

    act(() => result.current.onNextMonth());
    await waitFor(() =>
      expect(calendarMock).toHaveBeenLastCalledWith(NEXT_MONTH.year, NEXT_MONTH.month, { assigneeId: 'op-rep' }),
    );
    act(() => result.current.setViewValue('all'));
    await waitFor(() =>
      expect(calendarMock).toHaveBeenLastCalledWith(NEXT_MONTH.year, NEXT_MONTH.month, { scope: 'all' }),
    );
    const callsBeforeCompletion = calendarMock.mock.calls.length;

    let ok = false;
    await act(async () => {
      create.resolve({ id: 'evt-new' });
      ok = await mutation;
    });

    expect(ok).toBe(true);
    await waitFor(() => expect(calendarMock.mock.calls.length).toBeGreaterThan(callsBeforeCompletion));
    expect(calendarMock).toHaveBeenLastCalledWith(NEXT_MONTH.year, NEXT_MONTH.month, { scope: 'all' });
  });

  it('ignores a late previous-month response and preserves newer calendar data', async () => {
    setProfile('manager', 'op-mgr', 'mgr');
    seedWorkspaceContext();
    const stale = deferred<any>();
    calendarMock
      .mockResolvedValueOnce(calendarFor(YEAR, MONTH, { [DAY_KEY]: [eventFor('evt-1', 'op-mgr')] }))
      .mockReturnValueOnce(stale.promise)
      .mockResolvedValueOnce(calendarFor(NEXT_MONTH.year, NEXT_MONTH.month, {
        [NEXT_DAY_KEY]: [eventFor('evt-new-month', 'op-mgr', NEXT_DAY_KEY)],
      }));

    const { result } = renderHook(() => useCalendar());
    await waitFor(() => expect(result.current.data?.total_count).toBe(1));

    let refreshPromise!: Promise<void>;
    act(() => {
      refreshPromise = result.current.refresh();
    });
    await waitFor(() => expect(calendarMock).toHaveBeenCalledTimes(2));

    act(() => result.current.onNextMonth());
    await waitFor(() => {
      expect(result.current.data?.year).toBe(NEXT_MONTH.year);
      expect(result.current.data?.month).toBe(NEXT_MONTH.month);
    });
    expect(result.current.data?.days[NEXT_DAY_KEY]?.[0]?.id).toBe('evt-new-month');

    await act(async () => {
      stale.resolve(calendarFor(YEAR, MONTH, {
        [DAY_KEY]: [
          eventFor('evt-stale-1', 'op-mgr'),
          eventFor('evt-stale-2', 'op-mgr'),
        ],
      }));
      await refreshPromise;
    });

    expect(result.current.data?.year).toBe(NEXT_MONTH.year);
    expect(result.current.data?.month).toBe(NEXT_MONTH.month);
    expect(result.current.data?.days[NEXT_DAY_KEY]?.[0]?.id).toBe('evt-new-month');
  });

  it('clears newly unauthorized data/detail on roster removal, then preserves and revalidates authorized detail on refresh', async () => {
    setProfile('manager', 'op-mgr', 'mgr');
    seedWorkspaceContext();
    const repEvent = eventFor('evt-rep', 'op-rep');
    const selfEvent = eventFor('evt-self', 'op-mgr');
    let currentCalendar = calendarFor(YEAR, MONTH, { [DAY_KEY]: [repEvent, selfEvent] });
    calendarMock.mockImplementation(() => Promise.resolve(currentCalendar));

    const { result, rerender } = renderHook(
      ({ rev }: { rev: number }) => {
        void rev;
        return useCalendar();
      },
      { initialProps: { rev: 0 } },
    );
    await waitFor(() => expect(result.current.data?.total_count).toBe(2));

    act(() => result.current.setViewValue('all'));
    await waitFor(() =>
      expect(calendarMock).toHaveBeenLastCalledWith(YEAR, MONTH, { scope: 'all' }),
    );
    await waitFor(() => expect(result.current.data?.total_count).toBe(2));

    act(() => result.current.onDayClick(5));
    await waitFor(() => expect(result.current.selectedDayDate).toBe(DAY_KEY));
    act(() => {
      result.current.setOfferTarget(repEvent);
      result.current.handleReschedule(repEvent);
    });
    await waitFor(() => expect(result.current.followUpEventId).toBe('evt-rep'));
    expect(result.current.offerTarget?.id).toBe('evt-rep');

    operatorState.operators = operatorState.operators.filter((op) => op.id !== 'op-rep');
    currentCalendar = calendarFor(YEAR, MONTH, { [DAY_KEY]: [selfEvent] });
    rerender({ rev: 1 });

    await waitFor(() => expect(result.current.selectedDayDate).toBeNull());
    expect(result.current.offerTarget).toBeNull();
    expect(result.current.followUpEventId).toBeNull();
    expect(result.current.followUpInitialDate).toBe('');
    expect(result.current.viewValue).toBe('all');
    await waitFor(() => expect(result.current.data?.total_count).toBe(1));

    act(() => result.current.onDayClick(5));
    await waitFor(() => expect(result.current.selectedDayDate).toBe(DAY_KEY));
    expect(result.current.selectedDayLeads.map((item) => item.id)).toEqual(['evt-self']);
    act(() => {
      result.current.setOfferTarget(selfEvent);
      result.current.handleReschedule(selfEvent);
    });
    await waitFor(() => expect(result.current.followUpEventId).toBe('evt-self'));

    const callsBeforeRefresh = calendarMock.mock.calls.length;
    await act(async () => {
      revalidateWorkspaceContext();
      await Promise.resolve();
    });
    await waitFor(() => expect(calendarMock.mock.calls.length).toBeGreaterThan(callsBeforeRefresh));
    await waitFor(() => expect(result.current.data?.total_count).toBe(1));
    expect(result.current.selectedDayDate).toBe(DAY_KEY);
    expect(result.current.offerTarget?.id).toBe('evt-self');
    expect(result.current.followUpEventId).toBe('evt-self');

    currentCalendar = calendarFor(YEAR, MONTH, {});
    const callsBeforeEmpty = calendarMock.mock.calls.length;
    await act(async () => {
      revalidateWorkspaceContext();
      await Promise.resolve();
    });
    await waitFor(() => expect(calendarMock.mock.calls.length).toBeGreaterThan(callsBeforeEmpty));
    await waitFor(() => expect(result.current.data?.total_count).toBe(0));
    await waitFor(() => expect(result.current.selectedDayDate).toBeNull());
    expect(result.current.offerTarget).toBeNull();
    expect(result.current.followUpEventId).toBeNull();
  });

  it('drops an old-roster response while view stays all and clears detailed state', async () => {
    setProfile('manager', 'op-mgr', 'mgr');
    seedWorkspaceContext();
    const repEvent = eventFor('evt-rep', 'op-rep');
    const selfEvent = eventFor('evt-self', 'op-mgr');
    const stale = deferred<any>();
    calendarMock
      .mockResolvedValueOnce(calendarFor(YEAR, MONTH, { [DAY_KEY]: [repEvent, selfEvent] }))
      .mockResolvedValueOnce(calendarFor(YEAR, MONTH, { [DAY_KEY]: [repEvent, selfEvent] }))
      .mockReturnValueOnce(stale.promise)
      .mockResolvedValueOnce(calendarFor(YEAR, MONTH, { [DAY_KEY]: [selfEvent] }));

    const { result, rerender } = renderHook(
      ({ rev }: { rev: number }) => {
        void rev;
        return useCalendar();
      },
      { initialProps: { rev: 0 } },
    );
    await waitFor(() => expect(result.current.data?.total_count).toBe(2));
    act(() => result.current.setViewValue('all'));
    await waitFor(() =>
      expect(calendarMock).toHaveBeenLastCalledWith(YEAR, MONTH, { scope: 'all' }),
    );
    await waitFor(() => expect(result.current.data?.total_count).toBe(2));
    act(() => result.current.onDayClick(5));
    await waitFor(() => expect(result.current.selectedDayDate).toBe(DAY_KEY));

    let refreshPromise!: Promise<void>;
    act(() => {
      refreshPromise = result.current.refresh();
    });
    await waitFor(() => expect(calendarMock).toHaveBeenCalledTimes(3));

    operatorState.operators = operatorState.operators.filter((op) => op.id !== 'op-rep');
    rerender({ rev: 1 });
    await waitFor(() => expect(result.current.data?.total_count).toBe(1));
    expect(result.current.viewValue).toBe('all');
    expect(result.current.selectedDayDate).toBeNull();

    await act(async () => {
      stale.resolve(calendarFor(YEAR, MONTH, { [DAY_KEY]: [repEvent, selfEvent] }));
      await refreshPromise;
    });
    expect(result.current.data?.total_count).toBe(1);
    expect(result.current.data?.days[DAY_KEY]?.map((item: any) => item.id)).toEqual(['evt-self']);
    expect(result.current.selectedDayDate).toBeNull();
  });

  it('drops stale member-scope responses and prevents outdated reschedule callbacks from reopening detail', async () => {
    setProfile('manager', 'op-mgr', 'mgr');
    seedWorkspaceContext();
    const repEvent = eventFor('evt-rep', 'op-rep');
    const selfEvent = eventFor('evt-self', 'op-mgr');
    const staleMember = deferred<any>();
    const update = deferred<any>();
    calendarMock
      .mockResolvedValueOnce(calendarFor(YEAR, MONTH, { [DAY_KEY]: [repEvent, selfEvent] }))
      .mockResolvedValueOnce(calendarFor(YEAR, MONTH, { [DAY_KEY]: [repEvent] }))
      .mockReturnValueOnce(staleMember.promise)
      .mockResolvedValueOnce(calendarFor(YEAR, MONTH, { [DAY_KEY]: [selfEvent] }))
      .mockResolvedValue(calendarFor(YEAR, MONTH, { [DAY_KEY]: [selfEvent] }));
    updateEventMock.mockReturnValueOnce(update.promise);

    const { result, rerender } = renderHook(
      ({ rev }: { rev: number }) => {
        void rev;
        return useCalendar();
      },
      { initialProps: { rev: 0 } },
    );
    await waitFor(() => expect(result.current.data?.total_count).toBe(2));

    act(() => result.current.setViewValue('member:op-rep'));
    await waitFor(() =>
      expect(calendarMock).toHaveBeenLastCalledWith(YEAR, MONTH, { assigneeId: 'op-rep' }),
    );
    await waitFor(() => expect(result.current.data?.total_count).toBe(1));

    act(() => result.current.onDayClick(5));
    await waitFor(() => expect(result.current.selectedDayDate).toBe(DAY_KEY));
    act(() => result.current.handleReschedule(repEvent));
    await waitFor(() => expect(result.current.followUpEventId).toBe('evt-rep'));

    let refreshPromise!: Promise<void>;
    act(() => {
      refreshPromise = result.current.refresh();
    });
    await waitFor(() => expect(calendarMock).toHaveBeenCalledTimes(3));

    let schedulePromise!: Promise<void>;
    act(() => {
      schedulePromise = result.current.handleFollowUpSchedule(
        null,
        null,
        null,
        `${DAY_KEY}T11:30:00`,
        'Rescheduled while roster changes',
      );
    });
    await waitFor(() => expect(updateEventMock).toHaveBeenCalledTimes(1));

    operatorState.operators = operatorState.operators.filter((op) => op.id !== 'op-rep');
    rerender({ rev: 1 });
    await waitFor(() => expect(result.current.viewValue).toBe('mine'));
    await waitFor(() =>
      expect(calendarMock).toHaveBeenLastCalledWith(YEAR, MONTH),
    );
    await waitFor(() => expect(result.current.data?.total_count).toBe(1));
    expect(result.current.data?.days[DAY_KEY]?.[0]?.id).toBe('evt-self');
    expect(result.current.selectedDayDate).toBeNull();
    expect(result.current.followUpEventId).toBeNull();
    expect(result.current.offerTarget).toBeNull();

    await act(async () => {
      staleMember.resolve(calendarFor(YEAR, MONTH, {
        [DAY_KEY]: [repEvent, repEvent, repEvent, repEvent],
      }));
      await refreshPromise;
    });
    expect(result.current.data?.days[DAY_KEY]?.map((item: any) => item.id)).toEqual(['evt-self']);

    const callsBeforeUpdate = calendarMock.mock.calls.length;
    await act(async () => {
      update.resolve({ id: 'evt-rep' });
      await schedulePromise;
    });
    await waitFor(() => expect(calendarMock.mock.calls.length).toBeGreaterThan(callsBeforeUpdate));
    expect(calendarMock).toHaveBeenLastCalledWith(YEAR, MONTH);
    expect(result.current.viewValue).toBe('mine');
    expect(result.current.selectedDayDate).toBeNull();
    expect(result.current.followUpEventId).toBeNull();
    expect(result.current.offerTarget).toBeNull();
  });

  it('rejects stale reschedule submission and opening after member-to-mine fallback', async () => {
    setProfile('manager', 'op-mgr', 'mgr');
    seedWorkspaceContext();
    const repEvent = { ...eventFor('evt-rep', 'op-rep'), operator_id: 'rep' };
    const selfEvent = eventFor('evt-self', 'op-mgr');
    let currentCalendar = calendarFor(YEAR, MONTH, { [DAY_KEY]: [selfEvent] });
    calendarMock.mockImplementation((_y: number, _m: number, options: any) => {
      if (options?.assigneeId === 'op-rep') {
        return Promise.resolve(calendarFor(YEAR, MONTH, { [DAY_KEY]: [repEvent] }));
      }
      return Promise.resolve(currentCalendar);
    });

    const { result, rerender } = renderHook(
      ({ rev }: { rev: number }) => {
        void rev;
        return useCalendar();
      },
      { initialProps: { rev: 0 } },
    );
    await waitFor(() => expect(result.current.data?.total_count).toBe(1));

    act(() => result.current.setViewValue('member:op-rep'));
    await waitFor(() =>
      expect(calendarMock).toHaveBeenLastCalledWith(YEAR, MONTH, { assigneeId: 'op-rep' }),
    );
    await waitFor(() => expect(result.current.data?.days[DAY_KEY]?.[0]?.id).toBe('evt-rep'));
    act(() => result.current.handleReschedule(repEvent));
    await waitFor(() => expect(result.current.followUpEventId).toBe('evt-rep'));
    const staleSchedule = result.current.handleFollowUpSchedule;
    const staleReschedule = result.current.handleReschedule;

    operatorState.operators = operatorState.operators.filter((op) => op.id !== 'op-rep');
    currentCalendar = calendarFor(YEAR, MONTH, { [DAY_KEY]: [selfEvent] });
    rerender({ rev: 1 });
    await waitFor(() => expect(result.current.viewValue).toBe('mine'));
    await waitFor(() => expect(calendarMock).toHaveBeenLastCalledWith(YEAR, MONTH));
    await waitFor(() => expect(result.current.data?.days[DAY_KEY]?.[0]?.id).toBe('evt-self'));
    expect(result.current.followUpEventId).toBeNull();

    await act(async () => {
      await staleSchedule(
        null,
        null,
        null,
        `${DAY_KEY}T11:30:00`,
        'Stale reschedule after fallback',
      );
    });
    act(() => staleReschedule(repEvent));
    expect(updateEventMock).not.toHaveBeenCalled();
    expect(result.current.followUpEventId).toBeNull();

    act(() => result.current.handleReschedule(selfEvent));
    await waitFor(() => expect(result.current.followUpEventId).toBe('evt-self'));
  });

  it('rejects stale reschedule and completion callbacks across A -> B -> A calendar contexts', async () => {
    setProfile('manager', 'op-mgr', 'mgr');
    seedWorkspaceContext();
    const selfEvent = eventFor('evt-self', 'op-mgr');
    const allEvent = eventFor('evt-all', 'op-mgr');
    calendarMock.mockImplementation((_y: number, _m: number, options: any) => Promise.resolve(
      options?.scope === 'all'
        ? calendarFor(YEAR, MONTH, { [DAY_KEY]: [selfEvent, allEvent] })
        : calendarFor(YEAR, MONTH, { [DAY_KEY]: [selfEvent] }),
    ));
    updateEventMock.mockResolvedValue({ id: 'evt-self' } as any);

    const { result } = renderHook(() => useCalendar());
    await waitFor(() => expect(result.current.data?.total_count).toBe(1));
    await waitFor(() => expect(result.current.data?.days[DAY_KEY]?.[0]?.id).toBe('evt-self'));
    act(() => result.current.handleReschedule(selfEvent));
    await waitFor(() => expect(result.current.followUpEventId).toBe('evt-self'));
    const staleSchedule = result.current.handleFollowUpSchedule;
    const staleComplete = result.current.handleCompleteEvent;

    act(() => result.current.setViewValue('all'));
    await waitFor(() =>
      expect(calendarMock).toHaveBeenLastCalledWith(YEAR, MONTH, { scope: 'all' }),
    );
    await waitFor(() =>
      expect(result.current.data?.days[DAY_KEY]?.map((item: any) => item.id)).toEqual([
        'evt-self',
        'evt-all',
      ]),
    );

    act(() => result.current.setViewValue('mine'));
    await waitFor(() => expect(calendarMock).toHaveBeenLastCalledWith(YEAR, MONTH));
    await waitFor(() =>
      expect(result.current.data?.days[DAY_KEY]?.map((item: any) => item.id)).toEqual(['evt-self']),
    );
    expect(result.current.followUpEventId).toBeNull();

    // Reopen the same authorized event in the returned A context so stale
    // callbacks are rejected by context generation, not merely missing detail.
    act(() => result.current.handleReschedule(selfEvent));
    await waitFor(() => expect(result.current.followUpEventId).toBe('evt-self'));

    await act(async () => {
      await staleSchedule(
        null,
        null,
        null,
        `${DAY_KEY}T11:45:00`,
        'Stale across A B A',
      );
    });
    await act(async () => {
      await staleComplete('evt-self', 'Completed', {
        notes: 'Stale completion across A B A',
        conducted_by_operator_id: 'op-mgr',
        completion_evidence_type: null,
        completion_evidence_id: null,
      });
    });
    expect(updateEventMock).not.toHaveBeenCalled();

    const dataBeforeFreshSchedule = result.current.data;
    await act(async () => {
      await result.current.handleFollowUpSchedule(
        null,
        null,
        null,
        `${DAY_KEY}T12:00:00`,
        'Authorized move in current context',
      );
    });
    await waitFor(() => expect(updateEventMock).toHaveBeenCalledTimes(1));
    expect(updateEventMock.mock.calls[0][0]).toBe('evt-self');
    expect(updateEventMock.mock.calls[0][1]).toMatchObject({
      event_time: `${DAY_KEY}T12:00:00`,
      notes: 'Authorized move in current context',
    });
    await waitFor(() => expect(result.current.data).not.toBe(dataBeforeFreshSchedule));

    let freshErr: string | null = 'unset';
    await act(async () => {
      freshErr = await result.current.handleCompleteEvent('evt-self', 'Completed', {
        notes: 'Completed in current context',
        conducted_by_operator_id: 'op-mgr',
        completion_evidence_type: null,
        completion_evidence_id: null,
      });
    });
    expect(freshErr).toBeNull();
    expect(updateEventMock).toHaveBeenCalledTimes(2);
  });

  it('rejects retained reschedule and completion callbacks after authoritative removal and re-addition', async () => {
    setProfile('manager', 'op-mgr', 'mgr');
    seedWorkspaceContext();
    const selfEvent = eventFor('evt-self', 'op-mgr');
    let includeEvent = true;
    calendarMock.mockImplementation(() => Promise.resolve(
      calendarFor(YEAR, MONTH, includeEvent ? { [DAY_KEY]: [selfEvent] } : {}),
    ));
    updateEventMock.mockResolvedValue({ id: 'evt-self' } as any);

    const { result } = renderHook(() => useCalendar());
    await waitFor(() => expect(result.current.data?.total_count).toBe(1));
    act(() => result.current.handleReschedule(selfEvent));
    await waitFor(() => expect(result.current.followUpEventId).toBe('evt-self'));
    const staleSchedule = result.current.handleFollowUpSchedule;
    const staleComplete = result.current.handleCompleteEvent;

    includeEvent = false;
    await act(async () => {
      await result.current.refresh();
    });
    await waitFor(() => expect(result.current.data?.total_count).toBe(0));
    await waitFor(() => expect(result.current.followUpEventId).toBeNull());

    includeEvent = true;
    await act(async () => {
      await result.current.refresh();
    });
    await waitFor(() => expect(result.current.data?.total_count).toBe(1));

    await act(async () => {
      await staleSchedule(
        null,
        null,
        null,
        `${DAY_KEY}T11:30:00`,
        'Stale after authoritative removal',
      );
    });
    await act(async () => {
      await staleComplete('evt-self', 'Completed', {
        notes: 'Stale completion after authoritative removal',
        conducted_by_operator_id: 'op-mgr',
        completion_evidence_type: null,
        completion_evidence_id: null,
      });
    });
    expect(updateEventMock).not.toHaveBeenCalled();

    let freshErr: string | null = 'unset';
    await act(async () => {
      freshErr = await result.current.handleCompleteEvent('evt-self', 'Completed', {
        notes: 'Fresh completion after authoritative reload',
        conducted_by_operator_id: 'op-mgr',
        completion_evidence_type: null,
        completion_evidence_id: null,
      });
    });
    expect(freshErr).toBeNull();
    await waitFor(() => expect(updateEventMock).toHaveBeenCalledTimes(1));
  });

  it('keeps an authorized reschedule form usable and preserves its prefilled draft across ordinary refreshes', async () => {
    setProfile('manager', 'op-mgr', 'mgr');
    seedWorkspaceContext();
    const selfEvent = eventFor('evt-self', 'op-mgr');
    let current = calendarFor(YEAR, MONTH, { [DAY_KEY]: [selfEvent] });
    calendarMock.mockImplementation(() => Promise.resolve(current));
    updateEventMock.mockResolvedValue({ id: 'evt-self' } as any);

    const { result } = renderHook(() => useCalendar());
    await waitFor(() => expect(result.current.data?.total_count).toBe(1));
    act(() => result.current.handleReschedule(selfEvent));
    await waitFor(() => expect(result.current.followUpEventId).toBe('evt-self'));
    expect(result.current.followUpInitialDate).toBe(DAY_KEY);
    expect(result.current.followUpInitialTime).toBe('10:00');
    expect(result.current.followUpInitialNotes).toBe('Event notes');

    current = calendarFor(YEAR, MONTH, {
      [DAY_KEY]: [{ ...selfEvent, assigned_operator_name: 'Mona Manager' }],
    });
    const callsBeforeRefresh = calendarMock.mock.calls.length;
    await act(async () => {
      await result.current.refresh();
    });
    await waitFor(() => expect(calendarMock.mock.calls.length).toBeGreaterThan(callsBeforeRefresh));
    await waitFor(() => expect(result.current.data?.total_count).toBe(1));

    expect(result.current.followUpEventId).toBe('evt-self');
    expect(result.current.followUpInitialDate).toBe(DAY_KEY);
    expect(result.current.followUpInitialTime).toBe('10:00');
    expect(result.current.followUpInitialNotes).toBe('Event notes');

    await act(async () => {
      await result.current.handleFollowUpSchedule(
        null,
        null,
        null,
        `${DAY_KEY}T11:30:00`,
        'Rescheduled after ordinary refresh',
      );
    });
    expect(updateEventMock).toHaveBeenCalledTimes(1);
    expect(updateEventMock).toHaveBeenCalledWith('evt-self', {
      event_time: `${DAY_KEY}T11:30:00`,
      notes: 'Rescheduled after ordinary refresh',
    });
    await waitFor(() => expect(result.current.followUpEventId).toBeNull());
  });

  it('reconciles a pending reschedule across an ordinary background refresh on success', async () => {
    setProfile('manager', 'op-mgr', 'mgr');
    seedWorkspaceContext();
    const selfEvent = eventFor('evt-self', 'op-mgr');
    calendarMock.mockImplementation(() => Promise.resolve(
      calendarFor(YEAR, MONTH, { [DAY_KEY]: [selfEvent] }),
    ));
    const update = deferred<any>();
    updateEventMock.mockReturnValueOnce(update.promise);

    const { result } = renderHook(() => useCalendar());
    await waitFor(() => expect(result.current.data?.total_count).toBe(1));
    act(() => result.current.handleReschedule(selfEvent));
    await waitFor(() => expect(result.current.followUpEventId).toBe('evt-self'));

    let schedulePromise!: Promise<void>;
    act(() => {
      schedulePromise = result.current.handleFollowUpSchedule(
        null,
        null,
        null,
        `${DAY_KEY}T11:45:00`,
        'Pending move during refresh',
      );
    });
    await waitFor(() => expect(updateEventMock).toHaveBeenCalledTimes(1));

    const callsBeforeRefresh = calendarMock.mock.calls.length;
    await act(async () => {
      await result.current.refresh();
    });
    await waitFor(() => expect(calendarMock.mock.calls.length).toBeGreaterThan(callsBeforeRefresh));
    expect(result.current.followUpEventId).toBe('evt-self');

    const callsBeforeResolve = calendarMock.mock.calls.length;
    await act(async () => {
      update.resolve({ id: 'evt-self' });
      await schedulePromise;
    });
    await waitFor(() => expect(calendarMock.mock.calls.length).toBeGreaterThan(callsBeforeResolve));
    await waitFor(() => expect(result.current.followUpEventId).toBeNull());
  });

  it('surfaces a failed pending reschedule across an ordinary background refresh', async () => {
    setProfile('manager', 'op-mgr', 'mgr');
    seedWorkspaceContext();
    const selfEvent = eventFor('evt-self', 'op-mgr');
    calendarMock.mockImplementation(() => Promise.resolve(
      calendarFor(YEAR, MONTH, { [DAY_KEY]: [selfEvent] }),
    ));
    const update = deferred<any>();
    updateEventMock.mockReturnValueOnce(update.promise);

    const { result } = renderHook(() => useCalendar());
    await waitFor(() => expect(result.current.data?.total_count).toBe(1));
    act(() => result.current.handleReschedule(selfEvent));
    await waitFor(() => expect(result.current.followUpEventId).toBe('evt-self'));

    let schedulePromise!: Promise<void>;
    act(() => {
      schedulePromise = result.current.handleFollowUpSchedule(
        null,
        null,
        null,
        `${DAY_KEY}T11:50:00`,
        'Pending move that fails',
      );
    });
    await waitFor(() => expect(updateEventMock).toHaveBeenCalledTimes(1));

    await act(async () => {
      await result.current.refresh();
    });
    expect(result.current.followUpEventId).toBe('evt-self');

    const reload = deferred<any>();
    calendarMock.mockReturnValueOnce(reload.promise);
    const callsBeforeFailure = calendarMock.mock.calls.length;
    await act(async () => {
      update.reject(new Error('Reschedule failed'));
      await schedulePromise;
    });
    expect(result.current.error).toBe('Reschedule failed');
    await waitFor(() => expect(calendarMock.mock.calls.length).toBe(callsBeforeFailure + 1));
    await act(async () => {
      reload.resolve(calendarFor(YEAR, MONTH, { [DAY_KEY]: [selfEvent] }));
      await Promise.resolve();
    });
  });

  it('keeps an authorized reschedule form usable when an unrelated event is removed and rejects its stale callback after re-addition', async () => {
    setProfile('manager', 'op-mgr', 'mgr');
    seedWorkspaceContext();
    const selfEvent = eventFor('evt-self', 'op-mgr');
    const otherEvent = eventFor('evt-other', 'op-mgr');
    let includeOther = true;
    calendarMock.mockImplementation(() => Promise.resolve(
      calendarFor(YEAR, MONTH, {
        [DAY_KEY]: includeOther ? [selfEvent, otherEvent] : [selfEvent],
      }),
    ));
    updateEventMock.mockResolvedValue({ id: 'evt-self' } as any);

    const { result } = renderHook(() => useCalendar());
    await waitFor(() => expect(result.current.data?.total_count).toBe(2));
    act(() => result.current.handleReschedule(selfEvent));
    await waitFor(() => expect(result.current.followUpEventId).toBe('evt-self'));
    const staleCompleteOther = result.current.handleCompleteEvent;

    includeOther = false;
    await act(async () => {
      await result.current.refresh();
    });
    await waitFor(() => expect(result.current.data?.total_count).toBe(1));
    expect(result.current.followUpEventId).toBe('evt-self');

    await act(async () => {
      await result.current.handleFollowUpSchedule(
        null,
        null,
        null,
        `${DAY_KEY}T12:15:00`,
        'Still authorized after unrelated removal',
      );
    });
    expect(updateEventMock).toHaveBeenCalledTimes(1);

    includeOther = true;
    await act(async () => {
      await result.current.refresh();
    });
    await waitFor(() => expect(result.current.data?.total_count).toBe(2));

    await act(async () => {
      await staleCompleteOther('evt-other', 'Completed', {
        notes: 'Stale completion of re-added event',
        conducted_by_operator_id: 'op-mgr',
        completion_evidence_type: null,
        completion_evidence_id: null,
      });
    });
    expect(updateEventMock).toHaveBeenCalledTimes(1);
  });
});
