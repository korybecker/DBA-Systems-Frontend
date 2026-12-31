/**
 * frontend/src/hooks/useCalendar.lifecycle.test.tsx
 *
 * Phase 5E.8 focused regressions: live role/capability/reporting-scope
 * revalidation, unauthorized scope fallback, overlapping request isolation,
 * stale session response isolation, and authorization-failure data/detail
 * clearing.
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

import { APIError, apiGetCalendar } from '../api/client';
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

function calendar(total: number, dayKey = `${YEAR}-${String(MONTH).padStart(2, '0')}-05`) {
  return {
    year: YEAR,
    month: MONTH,
    days: total > 0 ? { [dayKey]: [{ id: 'evt-1', title: 'Appointment' }] } : {},
    day_counts: total > 0 ? { [dayKey]: 1 } : {},
    total_count: total,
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

describe('useCalendar lifecycle authorization', () => {
  it('falls back safely from unauthorized scope=all and drops team data on live demotion', async () => {
    window.history.replaceState(null, '', '/calendar?scope=all');
    setProfile('manager', 'op-mgr', 'mgr');
    seedWorkspaceContext();
    const mineDeferred = deferred<any>();
    let callCount = 0;
    calendarMock.mockImplementation(() => {
      callCount += 1;
      if (callCount === 1) return Promise.resolve(calendar(3));
      return mineDeferred.promise;
    });

    const { result } = renderHook(() => useCalendar());
    await waitFor(() => expect(result.current.data?.total_count).toBe(3));
    expect(result.current.viewValue).toBe('all');
    expect(calendarMock).toHaveBeenLastCalledWith(YEAR, MONTH, { scope: 'all' });
    const scopeAllCallsBefore = calendarMock.mock.calls.filter(
      (call) => (call[2] as any)?.scope === 'all',
    ).length;

    act(() => result.current.openDate(`${YEAR}-${String(MONTH).padStart(2, '0')}-05`));
    await waitFor(() => expect(result.current.selectedDayDate).toBeTruthy());

    act(() => setProfile('employee', 'op-mgr', 'mgr'));
    await waitFor(() => expect(result.current.viewValue).toBe('mine'));
    await waitFor(() => expect(result.current.data).toBeNull());
    expect(result.current.canFilterCalendar).toBe(false);
    expect(result.current.selectedDayDate).toBeNull();
    const scopeAllCallsAfter = calendarMock.mock.calls.filter(
      (call) => (call[2] as any)?.scope === 'all',
    ).length;
    expect(scopeAllCallsAfter).toBe(scopeAllCallsBefore);

    await act(async () => {
      act(() => result.current.setViewValue('all'));
      mineDeferred.resolve(calendar(0));
      await mineDeferred.promise;
    });
    await waitFor(() => expect(result.current.viewValue).toBe('mine'));
    await waitFor(() => expect(result.current.data?.total_count).toBe(0));
    expect(calendarMock).toHaveBeenLastCalledWith(YEAR, MONTH);
  });

  it('employee never requests scope=all even with an unauthorized URL parameter or programmatic selection', async () => {
    window.history.replaceState(null, '', '/calendar?scope=all');
    setProfile('employee', 'op-rep', 'rep');
    calendarMock.mockResolvedValue(calendar(0));

    const { result } = renderHook(() => useCalendar());
    await waitFor(() => expect(calendarMock).toHaveBeenCalled());
    expect(result.current.viewValue).toBe('mine');
    expect(result.current.canFilterCalendar).toBe(false);
    expect(calendarMock).toHaveBeenLastCalledWith(YEAR, MONTH);

    act(() => result.current.setViewValue('all'));
    await waitFor(() => expect(result.current.viewValue).toBe('mine'));
    expect(calendarMock.mock.calls.some((call) => (call[2] as any)?.scope === 'all')).toBe(false);
  });

  it('revalidates on workspace reporting-scope changes while role stays the same', async () => {
    setProfile('manager', 'op-mgr', 'mgr');
    seedWorkspaceContext();
    calendarMock.mockResolvedValue(calendar(1));

    const { result, rerender } = renderHook(
      ({ rev }: { rev: number }) => {
        void rev;
        return useCalendar();
      },
      { initialProps: { rev: 0 } },
    );
    await waitFor(() => expect(calendarMock).toHaveBeenCalledTimes(1));

    act(() => result.current.setViewValue('all'));
    await waitFor(() =>
      expect(calendarMock).toHaveBeenLastCalledWith(YEAR, MONTH, { scope: 'all' }),
    );
    const beforeTick = calendarMock.mock.calls.length;
    await act(async () => {
      revalidateWorkspaceContext();
      await Promise.resolve();
    });
    await waitFor(() => expect(calendarMock.mock.calls.length).toBeGreaterThan(beforeTick));
    expect(calendarMock).toHaveBeenLastCalledWith(YEAR, MONTH, { scope: 'all' });

    const beforeRoster = calendarMock.mock.calls.length;
    expect(result.current.calendarViewOptions.map((option) => option.value)).toContain('member:op-rep');
    operatorState.operators = [
      ...operatorState.operators,
      { id: 'op-new', username: 'new', display_name: 'New Rep', role: 'employee', manager_id: 'op-mgr' },
    ];
    rerender({ rev: 1 });
    await waitFor(() => expect(calendarMock.mock.calls.length).toBeGreaterThan(beforeRoster));

    act(() => result.current.setViewValue('member:op-rep'));
    await waitFor(() =>
      expect(calendarMock).toHaveBeenLastCalledWith(YEAR, MONTH, { assigneeId: 'op-rep' }),
    );
    operatorState.operators = operatorState.operators.filter((op) => op.id !== 'op-rep');
    rerender({ rev: 2 });
    await waitFor(() => expect(result.current.viewValue).toBe('mine'));
    await waitFor(() => expect(calendarMock).toHaveBeenLastCalledWith(YEAR, MONTH));
  });

  it('ignores stale overlapping background and manual responses', async () => {
    setProfile('manager', 'op-mgr', 'mgr');
    seedWorkspaceContext();
    calendarMock.mockResolvedValueOnce(calendar(1));

    const { result } = renderHook(() => useCalendar());
    await waitFor(() => expect(result.current.data?.total_count).toBe(1));

    const background = deferred<any>();
    const manual = deferred<any>();
    const queue = [background, manual];
    calendarMock.mockImplementation(() => queue.shift()!.promise);

    act(() => result.current.setViewValue('all'));
    await waitFor(() => expect(calendarMock).toHaveBeenCalledTimes(2));
    let refreshPromise: Promise<void> | null = null;
    act(() => {
      refreshPromise = result.current.refresh();
    });
    await waitFor(() => expect(calendarMock).toHaveBeenCalledTimes(3));

    await act(async () => {
      manual.resolve(calendar(7));
      await refreshPromise;
    });
    await waitFor(() => expect(result.current.data?.total_count).toBe(7));

    await act(async () => {
      background.resolve(calendar(2));
      await background.promise;
    });
    expect(result.current.data?.total_count).toBe(7);
  });

  it('isolates stale responses across session scope changes', async () => {
    setProfile('manager', 'op-mgr', 'mgr', 'token-a');
    seedWorkspaceContext('token-a');
    const staleSession = deferred<any>();
    calendarMock.mockImplementationOnce(() => staleSession.promise);

    const { result } = renderHook(() => useCalendar());
    await waitFor(() => expect(calendarMock).toHaveBeenCalledTimes(1));

    calendarMock.mockResolvedValue(calendar(9));
    act(() => setProfile('admin', 'op-admin', 'admin', 'token-b'));
    await waitFor(() => expect(result.current.data?.total_count).toBe(9));
    expect(result.current.canFilterCalendar).toBe(true);

    await act(async () => {
      staleSession.resolve(calendar(4));
      await staleSession.promise;
    });
    expect(result.current.data?.total_count).toBe(9);
  });

  it('clears restricted data and open restricted detail on authorization failure', async () => {
    setProfile('manager', 'op-mgr', 'mgr');
    seedWorkspaceContext();
    const dayKey = `${YEAR}-${String(MONTH).padStart(2, '0')}-05`;
    calendarMock.mockResolvedValueOnce(calendar(1, dayKey));

    const { result } = renderHook(() => useCalendar());
    await waitFor(() => expect(result.current.data?.total_count).toBe(1));
    act(() => result.current.onDayClick(5));
    await waitFor(() => expect(result.current.selectedDayDate).toBe(dayKey));
    expect(result.current.selectedDayLeads.length).toBeGreaterThan(0);
    act(() => result.current.setOfferTarget({ id: 'evt-1' } as any));

    calendarMock.mockRejectedValueOnce(new APIError('Forbidden', 403));
    await act(async () => {
      await result.current.refresh();
    });
    await waitFor(() => expect(result.current.error).toBe('Forbidden'));
    expect(result.current.data).toBeNull();
    expect(result.current.selectedDayDate).toBeNull();
    expect(result.current.selectedDayLeads).toEqual([]);
    expect(result.current.offerTarget).toBeNull();
  });
});
