/**
 * frontend/src/hooks/useOperationalHome.test.tsx
 *
 * Operational Home only requests data for personal modules present in the
 * canonical context: calendar (with its canonical commitments projection and
 * commitments_error) when granted, and personally scoped seller leads only for
 * seller/acquisition work. Capability-only, agent-only and task-only contracts
 * never request hidden module data. Generation guards prevent stale calendar
 * or lead responses from applying after scope A -> B -> A transitions.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/preact';
import type { WorkspaceContextResponse, WorkspaceModuleDescriptor } from '../api/client';

const { apiGetCalendar, apiGetLeadsFiltered, apiGetMe, apiLogin } = vi.hoisted(() => ({
  apiGetCalendar: vi.fn(),
  apiGetLeadsFiltered: vi.fn(),
  apiGetMe: vi.fn(),
  apiLogin: vi.fn(),
}));

vi.mock('../api/client', () => ({
  apiGetCalendar,
  apiGetLeadsFiltered,
  apiGetMe,
  apiLogin,
  APIError: class MockAPIError extends Error {
    status = 500;
  },
}));

import { authState } from '../lib/auth';
import { useOperationalHome } from './useOperationalHome';

function mod(key: string, label: string, href: string): WorkspaceModuleDescriptor {
  return { key, label, description: `${label} description`, href, workspace: null };
}

function context(
  personalModules: WorkspaceModuleDescriptor[],
  workspaceModules: WorkspaceModuleDescriptor[] = [],
): WorkspaceContextResponse {
  return {
    enabled: true,
    default_route: '/dashboard',
    primary_workspace_key: null,
    workspaces: workspaceModules.length
      ? [
          {
            key: 'acquisitions',
            label: 'Acquisitions',
            description: 'Acquisitions',
            href: '/workspaces/acquisitions',
            scope: 'personal',
            modules: workspaceModules,
          },
        ]
      : [],
    personal_modules: personalModules,
  };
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

const CALENDAR = mod('personal.calendar', 'Calendar', '/calendar');
const COMMITMENTS = mod('personal.commitments', 'Commitments', '/work?view=commitments');
const SELLER_WORK = mod('personal.seller_work', 'Seller Work', '/work?domain=lead');
const AGENT_WORK = mod('personal.agent_work', 'Agent Work', '/work?domain=agent');
const ACQ_SELLER = mod('acquisitions.direct_to_seller', 'Direct-to-Seller', '/leads');
const TC_TASKS = mod('transaction_coordination.tasks', 'Transaction Tasks', '/work?view=transaction_tasks');
const DEAL_FINANCE = mod('dispositions.deal_financials', 'Deal Financials', '/deals?scope=mine');

const EMPTY_CALENDAR = {
  year: 2026,
  month: 12,
  days: {},
  total_count: 0,
  day_counts: {},
  commitments: [],
  commitments_count: 0,
  commitments_error: null,
};

function setUser(overrides: Record<string, unknown> = {}, token = 'token-a') {
  authState.value = {
    isAuthenticated: true,
    token,
    username: 'rep',
    profile: {
      id: 'op-1',
      username: 'rep',
      email: null,
      first_name: 'Rep',
      last_name: 'One',
      role: 'employee',
      manager_id: null,
      manager_name: null,
      prospect_dialer_access: true,
      agent_dialer_access: true,
      buyer_dialer_access: true,
      organization_id: 'org-1',
      organization: { id: 'org-1', name: 'Org', is_approved: true },
      ...overrides,
    } as never,
  } as never;
}

describe('useOperationalHome module-scoped requests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    setUser();
    apiGetCalendar.mockResolvedValue(EMPTY_CALENDAR);
    apiGetLeadsFiltered.mockResolvedValue({ items: [], total: 0, page: 1, per_page: 5, pages: 0 });
  });

  it('requests only calendar for a financial-only capability contract', async () => {
    const ctx = context([CALENDAR], [DEAL_FINANCE]);
    const { result } = renderHook(() => useOperationalHome(ctx));
    await waitFor(() => expect(apiGetCalendar).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(result.current.calendarLoading).toBe(false));
    expect(apiGetLeadsFiltered).not.toHaveBeenCalled();
    expect(result.current.calendarCommitments).toEqual([]);
    expect(result.current.commitmentsError).toBeNull();
  });

  it('requests only calendar for an agent-only contract (no seller leads)', async () => {
    const ctx = context([CALENDAR, COMMITMENTS, AGENT_WORK]);
    const { result } = renderHook(() => useOperationalHome(ctx));
    await waitFor(() => expect(apiGetCalendar).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(result.current.calendarLoading).toBe(false));
    expect(apiGetLeadsFiltered).not.toHaveBeenCalled();
  });

  it('requests personally scoped seller leads and consumes calendar commitments', async () => {
    apiGetCalendar.mockResolvedValue({
      ...EMPTY_CALENDAR,
      commitments: [
        {
          canonical_id: 'deal_handoff:deal-1',
          canonical_type: 'deal_handoff',
          label: 'Send purchase agreement',
          due_at: '2026-12-31T15:00:00+00:00',
          overdue: false,
          action_url: '/deals/1',
        },
      ],
      commitments_count: 1,
    });
    const ctx = context([CALENDAR, COMMITMENTS, SELLER_WORK], [ACQ_SELLER]);
    const { result } = renderHook(() => useOperationalHome(ctx));
    await waitFor(() => expect(apiGetCalendar).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(apiGetLeadsFiltered).toHaveBeenCalledWith(
        {
          personal_seller: true,
          sort_by: 'created_at',
          sort_dir: 'desc',
          per_page: 5,
        },
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      ),
    );
    await waitFor(() => expect(result.current.leadsLoading).toBe(false));
    await waitFor(() => expect(result.current.calendarCommitments).toHaveLength(1));
    expect(result.current.commitmentsError).toBeNull();
    expect(result.current.calendarError).toBeNull();
    expect(result.current.leadsError).toBeNull();
  });

  it('keeps the authorized transaction commitment projection for task-only users', async () => {
    apiGetCalendar.mockResolvedValue({
      ...EMPTY_CALENDAR,
      commitments: [
        {
          canonical_id: 'transaction_task:task-1',
          canonical_type: 'transaction_task',
          label: 'Order title search',
          due_at: '2026-12-31T18:00:00+00:00',
          overdue: true,
          action_url: '/deals/1?tab=tasks',
        },
      ],
      commitments_count: 1,
    });
    const ctx = context([CALENDAR, TC_TASKS], [TC_TASKS]);
    const { result } = renderHook(() => useOperationalHome(ctx));
    await waitFor(() => expect(result.current.calendarCommitments).toHaveLength(1));
    expect(result.current.commitmentsError).toBeNull();
    expect(apiGetLeadsFiltered).not.toHaveBeenCalled();
  });

  it('surfaces a partial calendar commitments failure instead of concealing it', async () => {
    apiGetCalendar.mockResolvedValue({
      ...EMPTY_CALENDAR,
      days: {
        '2026-12-31': [
          {
            id: 'evt-1',
            event_time: '2026-12-31T15:00:00Z',
            event_purpose: 'appointment',
            lead_id: 'lead-1',
            address: '123 Main St',
          },
        ],
      },
      commitments: [],
      commitments_count: 0,
      commitments_error: 'Transaction commitments are temporarily unavailable. Please try again.',
    });
    const ctx = context([CALENDAR, COMMITMENTS, SELLER_WORK], [ACQ_SELLER]);
    const { result } = renderHook(() => useOperationalHome(ctx));
    await waitFor(() => expect(apiGetCalendar).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(result.current.calendarLoading).toBe(false));
    expect(result.current.commitmentsError).toBe(
      'Transaction commitments are temporarily unavailable. Please try again.',
    );
    expect(result.current.calendarError).toBeNull();
    expect(result.current.calendarCommitments).toEqual([]);
  });

  it('refreshes only the authorized sections on demand', async () => {
    const ctx = context([CALENDAR, SELLER_WORK], [ACQ_SELLER]);
    const { result } = renderHook(() => useOperationalHome(ctx));
    await waitFor(() => expect(apiGetCalendar).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(apiGetLeadsFiltered).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(result.current.leadsLoading).toBe(false));
    await waitFor(() => expect(result.current.calendarLoading).toBe(false));

    act(() => {
      result.current.refresh();
    });
    await waitFor(() => expect(apiGetCalendar).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(apiGetLeadsFiltered).toHaveBeenCalledTimes(2));
    expect(apiGetCalendar).toHaveBeenCalledTimes(2);
  });

  it('ignores stale calendar responses across scope A -> B -> A transitions', async () => {
    const callA1 = deferred<any>();
    const callB = deferred<any>();
    const callA2 = deferred<any>();
    apiGetCalendar
      .mockReturnValueOnce(callA1.promise)
      .mockReturnValueOnce(callB.promise)
      .mockReturnValueOnce(callA2.promise);

    const ctx = context([CALENDAR]);
    const { result, rerender } = renderHook(() => useOperationalHome(ctx));
    await waitFor(() => expect(apiGetCalendar).toHaveBeenCalledTimes(1));

    setUser({}, 'token-b');
    rerender();
    await waitFor(() => expect(apiGetCalendar).toHaveBeenCalledTimes(2));

    setUser({}, 'token-a');
    rerender();
    await waitFor(() => expect(apiGetCalendar).toHaveBeenCalledTimes(3));

    await act(async () => {
      callA2.resolve({
        ...EMPTY_CALENDAR,
        commitments: [
          {
            canonical_id: 'fresh-a',
            canonical_type: 'deal_handoff',
            label: 'Fresh A',
            due_at: '2026-12-31T15:00:00+00:00',
          },
        ],
      });
    });
    await waitFor(() =>
      expect(result.current.calendarCommitments?.map((c) => c.canonical_id)).toEqual(['fresh-a']),
    );

    await act(async () => {
      callA1.resolve({
        ...EMPTY_CALENDAR,
        commitments: [
          {
            canonical_id: 'stale-a',
            canonical_type: 'deal_handoff',
            label: 'Stale A',
            due_at: '2026-12-31T14:00:00+00:00',
          },
        ],
      });
      await Promise.resolve();
    });
    expect(result.current.calendarCommitments?.map((c) => c.canonical_id)).toEqual(['fresh-a']);
  });

  it('ignores stale personal seller lead responses across scope transitions', async () => {
    const leadsA1 = deferred<any>();
    const leadsB = deferred<any>();
    const leadsA2 = deferred<any>();
    apiGetLeadsFiltered
      .mockReturnValueOnce(leadsA1.promise)
      .mockReturnValueOnce(leadsB.promise)
      .mockReturnValueOnce(leadsA2.promise);

    const ctx = context([CALENDAR, SELLER_WORK], [ACQ_SELLER]);
    const { result, rerender } = renderHook(() => useOperationalHome(ctx));
    await waitFor(() => expect(apiGetLeadsFiltered).toHaveBeenCalledTimes(1));

    setUser({}, 'token-b');
    rerender();
    await waitFor(() => expect(apiGetLeadsFiltered).toHaveBeenCalledTimes(2));

    setUser({}, 'token-a');
    rerender();
    await waitFor(() => expect(apiGetLeadsFiltered).toHaveBeenCalledTimes(3));

    await act(async () => {
      leadsA2.resolve({
        items: [{ id: 'fresh-lead', address: 'Fresh', owner_name: 'Fresh Owner', kanban_stage: 'Ingested' }],
        total: 1,
        page: 1,
        per_page: 5,
        pages: 1,
      });
    });
    await waitFor(() =>
      expect(result.current.recentLeads?.map((lead) => lead.id)).toEqual(['fresh-lead']),
    );

    await act(async () => {
      leadsA1.resolve({
        items: [{ id: 'stale-lead', address: 'Stale', owner_name: 'Stale Owner', kanban_stage: 'Ingested' }],
        total: 1,
        page: 1,
        per_page: 5,
        pages: 1,
      });
      await Promise.resolve();
    });
    expect(result.current.recentLeads?.map((lead) => lead.id)).toEqual(['fresh-lead']);
  });
});
