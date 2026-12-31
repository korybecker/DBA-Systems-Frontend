/**
 * frontend/src/hooks/useOperationalHome.test.tsx
 *
 * Operational Home only requests data for personal modules present in the
 * canonical context: calendar appointments when granted, the complete
 * canonical commitment summary (not Calendar's monthly projection) when
 * commitments are granted, and personally scoped seller leads only for
 * seller/acquisition work. Capability-only, agent-only and task-only contracts
 * never request hidden module data. Generation guards prevent stale responses
 * from applying after scope transitions.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/preact';
import type { WorkspaceContextResponse, WorkspaceModuleDescriptor } from '../api/client';

const {
  apiGetCalendar,
  apiGetCommitmentSummary,
  apiGetLeadsFiltered,
  apiGetMe,
  apiLogin,
} = vi.hoisted(() => ({
  apiGetCalendar: vi.fn(),
  apiGetCommitmentSummary: vi.fn(),
  apiGetLeadsFiltered: vi.fn(),
  apiGetMe: vi.fn(),
  apiLogin: vi.fn(),
}));

vi.mock('../api/client', () => ({
  apiGetCalendar,
  apiGetCommitmentSummary,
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

function summary(overrides: Record<string, unknown> = {}) {
  return {
    operator_id: 'op-1',
    generated_at: '2026-12-31T12:00:00+00:00',
    timezone: 'America/Chicago',
    definitions: {},
    due_today: 0,
    overdue: 0,
    total_open: 0,
    by_domain: {},
    domains: ['lead'],
    includes_deal_commitments: false,
    preview: [],
    errors: [],
    ...overrides,
  };
}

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
    apiGetCommitmentSummary.mockResolvedValue(summary());
    apiGetLeadsFiltered.mockResolvedValue({ items: [], total: 0, page: 1, per_page: 5, pages: 0 });
  });

  it('requests only calendar for a financial-only capability contract', async () => {
    const ctx = context([CALENDAR], [DEAL_FINANCE]);
    const { result } = renderHook(() => useOperationalHome(ctx));
    await waitFor(() => expect(apiGetCalendar).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(result.current.calendarLoading).toBe(false));
    expect(apiGetCommitmentSummary).not.toHaveBeenCalled();
    expect(apiGetLeadsFiltered).not.toHaveBeenCalled();
    expect(result.current.commitmentSummary).toBeNull();
    expect(result.current.commitmentSummaryError).toBeNull();
  });

  it('requests calendar and canonical commitments for an agent-only contract', async () => {
    const ctx = context([CALENDAR, COMMITMENTS, AGENT_WORK]);
    const { result } = renderHook(() => useOperationalHome(ctx));
    await waitFor(() => expect(apiGetCalendar).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(apiGetCommitmentSummary).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(result.current.commitmentSummaryLoading).toBe(false));
    expect(apiGetLeadsFiltered).not.toHaveBeenCalled();
    expect(result.current.commitmentSummary?.timezone).toBe('America/Chicago');
  });

  it('uses canonical commitments rather than the calendar monthly projection', async () => {
    apiGetCalendar.mockResolvedValue({
      ...EMPTY_CALENDAR,
      commitments: [
        {
          canonical_id: 'stale-calendar-only',
          canonical_type: 'follow_up',
          label: 'Calendar projection only',
        },
      ],
      commitments_count: 1,
    });
    apiGetCommitmentSummary.mockResolvedValue(summary({
      due_today: 1,
      overdue: 1,
      total_open: 3,
      preview: [
        {
          commitment_id: 'transaction_task:task-1',
          type: 'transaction_task',
          commitment_type: 'transaction_task',
          label: 'Order title search',
          status: 'open',
          contact_type: 'lead',
          contact_id: 'lead-1',
          due_at: '2026-11-15T18:00:00+00:00',
          deadline: '2026-11-15T18:00:00+00:00',
          overdue: true,
          due_today: false,
          source_entity: 'lead',
          source_record_id: 'task-1',
        },
      ],
    }));
    const ctx = context([CALENDAR, COMMITMENTS, SELLER_WORK], [ACQ_SELLER]);
    const { result } = renderHook(() => useOperationalHome(ctx));
    await waitFor(() => expect(apiGetCalendar).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(apiGetCommitmentSummary).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(result.current.commitmentSummary?.total_open).toBe(3));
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
    expect(result.current.commitmentSummary?.preview?.map((c) => c.commitment_id))
      .toEqual(['transaction_task:task-1']);
    expect(result.current.commitmentSummaryError).toBeNull();
    expect(result.current.calendarError).toBeNull();
  });

  it('keeps authorized transaction commitments for task-only users', async () => {
    apiGetCommitmentSummary.mockResolvedValue(summary({
      domains: [],
      includes_deal_commitments: true,
      by_domain: { deal: { due_today: 0, overdue: 1 } },
      overdue: 1,
      total_open: 1,
      preview: [
        {
          commitment_id: 'transaction_task:task-1',
          type: 'transaction_task',
          commitment_type: 'transaction_task',
          label: 'Order title search',
          status: 'open',
          contact_type: 'lead',
          contact_id: 'lead-1',
          due_at: '2026-12-30T18:00:00+00:00',
          deadline: '2026-12-30T18:00:00+00:00',
          overdue: true,
          due_today: false,
          source_entity: 'lead',
          source_record_id: 'task-1',
        },
      ],
    }));
    const ctx = context([CALENDAR, COMMITMENTS, TC_TASKS], [TC_TASKS]);
    const { result } = renderHook(() => useOperationalHome(ctx));
    await waitFor(() => expect(result.current.commitmentSummary?.overdue).toBe(1));
    expect(result.current.commitmentSummary?.preview?.[0].type).toBe('transaction_task');
    expect(apiGetLeadsFiltered).not.toHaveBeenCalled();
  });

  it('surfaces partial commitment failures from the canonical summary', async () => {
    apiGetCommitmentSummary.mockResolvedValue(summary({
      errors: [{ source: 'lead', message: 'The lead commitments could not be loaded.' }],
    }));
    const ctx = context([CALENDAR, COMMITMENTS]);
    const { result } = renderHook(() => useOperationalHome(ctx));
    await waitFor(() => expect(result.current.commitmentSummaryLoading).toBe(false));
    expect(result.current.commitmentSummary?.errors).toEqual([
      { source: 'lead', message: 'The lead commitments could not be loaded.' },
    ]);
    expect(result.current.commitmentSummaryError).toBeNull();
  });

  it('surfaces a full commitment failure without pretending there are zero commitments', async () => {
    apiGetCommitmentSummary.mockRejectedValue(new Error('Commitments service down.'));
    const ctx = context([CALENDAR, COMMITMENTS]);
    const { result } = renderHook(() => useOperationalHome(ctx));
    await waitFor(() => expect(result.current.commitmentSummaryLoading).toBe(false));
    expect(result.current.commitmentSummary).toBeNull();
    expect(result.current.commitmentSummaryError).toBe('Commitments service down.');
    expect(result.current.calendarError).toBeNull();
  });

  it('refreshes only the authorized sections on demand', async () => {
    const ctx = context([CALENDAR, COMMITMENTS, SELLER_WORK], [ACQ_SELLER]);
    const { result } = renderHook(() => useOperationalHome(ctx));
    await waitFor(() => expect(apiGetCalendar).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(apiGetCommitmentSummary).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(apiGetLeadsFiltered).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(result.current.calendarLoading).toBe(false));
    await waitFor(() => expect(result.current.commitmentSummaryLoading).toBe(false));
    await waitFor(() => expect(result.current.leadsLoading).toBe(false));

    act(() => {
      result.current.refresh();
    });
    await waitFor(() => expect(apiGetCalendar).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(apiGetCommitmentSummary).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(apiGetLeadsFiltered).toHaveBeenCalledTimes(2));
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

    const now = new Date();
    const key = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    await act(async () => {
      callA2.resolve({
        ...EMPTY_CALENDAR,
        days: { [key]: [{ id: 'fresh-a', event_time: '2026-12-31T15:00:00Z', event_purpose: 'appointment' }] },
      });
    });
    await waitFor(() =>
      expect(result.current.todaysFollowUps?.map((e) => e.id)).toEqual(['fresh-a']),
    );

    await act(async () => {
      callA1.resolve({
        ...EMPTY_CALENDAR,
        days: { [key]: [{ id: 'stale-a', event_time: '2026-12-31T14:00:00Z', event_purpose: 'appointment' }] },
      });
      await Promise.resolve();
    });
    expect(result.current.todaysFollowUps?.map((e) => e.id)).toEqual(['fresh-a']);
  });

  it('ignores stale commitment summary responses across scope transitions', async () => {
    const summaryA1 = deferred<any>();
    const summaryB = deferred<any>();
    const summaryA2 = deferred<any>();
    apiGetCommitmentSummary
      .mockReturnValueOnce(summaryA1.promise)
      .mockReturnValueOnce(summaryB.promise)
      .mockReturnValueOnce(summaryA2.promise);

    const ctx = context([CALENDAR, COMMITMENTS]);
    const { result, rerender } = renderHook(() => useOperationalHome(ctx));
    await waitFor(() => expect(apiGetCommitmentSummary).toHaveBeenCalledTimes(1));

    setUser({}, 'token-b');
    rerender();
    await waitFor(() => expect(apiGetCommitmentSummary).toHaveBeenCalledTimes(2));

    setUser({}, 'token-a');
    rerender();
    await waitFor(() => expect(apiGetCommitmentSummary).toHaveBeenCalledTimes(3));

    await act(async () => {
      summaryA2.resolve(summary({ total_open: 1, preview: [{ commitment_id: 'fresh-a' }] }));
    });
    await waitFor(() => expect(result.current.commitmentSummary?.preview?.[0]?.commitment_id).toBe('fresh-a'));

    await act(async () => {
      summaryA1.resolve(summary({ total_open: 1, preview: [{ commitment_id: 'stale-a' }] }));
      await Promise.resolve();
    });
    expect(result.current.commitmentSummary?.preview?.[0]?.commitment_id).toBe('fresh-a');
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
