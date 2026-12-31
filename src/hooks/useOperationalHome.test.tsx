/**
 * frontend/src/hooks/useOperationalHome.test.tsx
 *
 * Operational Home only requests data for personal modules present in the
 * canonical context: calendar always (when granted), commitments when granted,
 * and recent seller leads only for seller/acquisition access. Capability-only,
 * agent-only and task-only contracts never request hidden module data.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/preact';
import type { WorkspaceContextResponse, WorkspaceModuleDescriptor } from '../api/client';

const { apiGetCalendar, apiGetCommitmentSummary, apiGetLeads, apiGetMe, apiLogin } = vi.hoisted(() => ({
  apiGetCalendar: vi.fn(),
  apiGetCommitmentSummary: vi.fn(),
  apiGetLeads: vi.fn(),
  apiGetMe: vi.fn(),
  apiLogin: vi.fn(),
}));

vi.mock('../api/client', () => ({
  apiGetCalendar,
  apiGetCommitmentSummary,
  apiGetLeads,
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

const CALENDAR = mod('personal.calendar', 'Calendar', '/calendar');
const COMMITMENTS = mod('personal.commitments', 'Commitments', '/calendar');
const SELLER_WORK = mod('personal.seller_work', 'Seller Work', '/work?domain=lead');
const AGENT_WORK = mod('personal.agent_work', 'Agent Work', '/work?domain=agent');
const ACQ_SELLER = mod('acquisitions.direct_to_seller', 'Direct-to-Seller', '/work?domain=lead');
const TC_TASKS = mod('transaction_coordination.tasks', 'Transaction Tasks', '/work?view=transaction_tasks');
const DEAL_FINANCE = mod('dispositions.deal_financials', 'Deal Financials', '/deals?scope=mine');

describe('useOperationalHome module-scoped requests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    authState.value = {
      isAuthenticated: true,
      token: 'token-1',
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
      } as never,
    } as never;
    apiGetCalendar.mockResolvedValue({ days: {} });
    apiGetCommitmentSummary.mockResolvedValue({
      operator_id: 'op-1',
      generated_at: '2026-12-30T12:00:00Z',
      timezone: 'UTC',
      definitions: {},
      due_today: 0,
      overdue: 0,
      total_open: 0,
      by_domain: {},
      domains: [],
    });
    apiGetLeads.mockResolvedValue({ items: [], total: 0, page: 1, per_page: 5, pages: 0 });
  });

  it('requests only calendar for a financial-only capability contract', async () => {
    const ctx = context([CALENDAR], [DEAL_FINANCE]);
    const { result } = renderHook(() => useOperationalHome(ctx));
    await waitFor(() => expect(apiGetCalendar).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(result.current.calendarLoading).toBe(false));
    expect(apiGetCommitmentSummary).not.toHaveBeenCalled();
    expect(apiGetLeads).not.toHaveBeenCalled();
  });

  it('requests calendar and commitments but not seller leads for an agent-only contract', async () => {
    const ctx = context([CALENDAR, COMMITMENTS, AGENT_WORK]);
    const { result } = renderHook(() => useOperationalHome(ctx));
    await waitFor(() => expect(apiGetCalendar).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(apiGetCommitmentSummary).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(result.current.commitmentLoading).toBe(false));
    expect(apiGetLeads).not.toHaveBeenCalled();
  });

  it('requests all daily cards for seller/acquisition work and loads them incrementally', async () => {
    const ctx = context([CALENDAR, COMMITMENTS, SELLER_WORK], [ACQ_SELLER]);
    const { result } = renderHook(() => useOperationalHome(ctx));
    await waitFor(() => expect(apiGetCalendar).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(apiGetCommitmentSummary).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(apiGetLeads).toHaveBeenCalledWith(5, expect.any(Object)));
    await waitFor(() => expect(result.current.leadsLoading).toBe(false));
    expect(result.current.calendarError).toBeNull();
    expect(result.current.commitmentError).toBeNull();
    expect(result.current.leadsError).toBeNull();
  });

  it('requests only calendar for a task-only contract', async () => {
    const ctx = context([CALENDAR, TC_TASKS], [TC_TASKS]);
    const { result } = renderHook(() => useOperationalHome(ctx));
    await waitFor(() => expect(apiGetCalendar).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(result.current.calendarLoading).toBe(false));
    expect(apiGetCommitmentSummary).not.toHaveBeenCalled();
    expect(apiGetLeads).not.toHaveBeenCalled();
  });

  it('refreshes only the authorized sections on demand', async () => {
    const ctx = context([CALENDAR]);
    const { result } = renderHook(() => useOperationalHome(ctx));
    await waitFor(() => expect(apiGetCalendar).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(result.current.calendarLoading).toBe(false));

    result.current.refresh();
    await waitFor(() => expect(apiGetCalendar).toHaveBeenCalledTimes(2));
    expect(apiGetCommitmentSummary).not.toHaveBeenCalled();
    expect(apiGetLeads).not.toHaveBeenCalled();
  });

  it('isolates a commitments error without blocking calendar or leads', async () => {
    apiGetCommitmentSummary.mockRejectedValueOnce(new Error('Commitments down'));
    const ctx = context([CALENDAR, COMMITMENTS, SELLER_WORK], [ACQ_SELLER]);
    const { result } = renderHook(() => useOperationalHome(ctx));
    await waitFor(() => expect(result.current.commitmentError).toBe('Commitments down'));
    expect(result.current.calendarError).toBeNull();
    expect(apiGetLeads).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(result.current.leadsLoading).toBe(false));
  });
});
