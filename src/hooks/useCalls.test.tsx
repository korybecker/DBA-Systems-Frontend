/**
 * frontend/src/hooks/useCalls.test.tsx
 *
 * Phase 2B Calls hook contract:
 * - Historical views default to a 30-day window.
 * - Needs Callback omits the implicit date window so old outstanding work
 *   remains visible until the employee explicitly sets a date filter.
 * - Specific Employee defaults to self when available.
 * - 403 list/detail responses surface as restricted states.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/preact';

vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client')>();
  return {
    ...actual,
    apiListCalls: vi.fn(),
    apiListNeedsCallback: vi.fn(),
    apiGetCallFilterOptions: vi.fn(),
    apiGetCallDetail: vi.fn(),
    apiGetCallObligation: vi.fn(),
  };
});

import {
  APIError,
  apiGetCallDetail,
  apiGetCallFilterOptions,
  apiListCalls,
  apiListNeedsCallback,
} from '../api/client';
import { authState, type OperatorProfile } from '../lib/auth';
import { useCalls } from './useCalls';

const listCallsMock = vi.mocked(apiListCalls);
const listNeedsMock = vi.mocked(apiListNeedsCallback);
const filterOptionsMock = vi.mocked(apiGetCallFilterOptions);
const detailMock = vi.mocked(apiGetCallDetail);

function setProfile(id = 'op-1', role: OperatorProfile['role'] = 'employee') {
  const profile: OperatorProfile = {
    username: 'rep',
    id,
    email: null,
    first_name: 'Rita',
    last_name: 'Rep',
    role,
    manager_id: null,
    manager_name: null,
    prospect_dialer_access: true,
    agent_dialer_access: true,
    buyer_dialer_access: true,
    receives_inbound_calls: true,
    organization: { id: 'org-1', name: 'Org', is_approved: true },
  };
  authState.value = {
    isAuthenticated: true,
    token: 'test-token',
    username: 'rep',
    profile,
  };
}

const EMPTY_OPTIONS = {
  operators: [
    { id: 'op-1', name: 'Rita Rep', role: 'employee' },
    { id: 'op-2', name: 'Eli Employee', role: 'employee' },
  ],
  campaigns: [],
  markets: [],
  contact_types: [],
  outcomes: [],
  resolution_statuses: [],
  relationship_statuses: [],
  directions: ['inbound', 'outbound'],
};

const EMPTY_RESPONSE = { items: [], total: 0, page: 1, per_page: 25, pages: 0 };

beforeEach(() => {
  listCallsMock.mockReset();
  listNeedsMock.mockReset();
  filterOptionsMock.mockReset();
  detailMock.mockReset();
  listCallsMock.mockResolvedValue(EMPTY_RESPONSE as any);
  listNeedsMock.mockResolvedValue(EMPTY_RESPONSE as any);
  filterOptionsMock.mockResolvedValue(EMPTY_OPTIONS as any);
  detailMock.mockRejectedValue(new APIError('Not found', 404));
  setProfile();
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('useCalls', () => {
  it('defaults historical call activity to the last 30 days', async () => {
    const { result } = renderHook(() => useCalls());
    await waitFor(() => expect(listCallsMock).toHaveBeenCalled());

    const q = listCallsMock.mock.calls[0][0] as any;
    expect(q.view).toBe('all');
    expect(q.per_page).toBe(25);
    expect(q.page).toBe(1);
    expect(q.date_from).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(q.date_to).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(result.current.isCallbackView).toBe(false);
  });

  it('omits implicit dates for Needs Callback and honors an explicit date filter', async () => {
    const { result } = renderHook(() => useCalls());
    await waitFor(() => expect(listCallsMock).toHaveBeenCalled());

    act(() => result.current.setView('needs_callback'));
    await waitFor(() => expect(listNeedsMock).toHaveBeenCalled());
    await waitFor(() => {
      expect(result.current.dateFrom).toBe('');
      expect(result.current.dateTo).toBe('');
    });
    await waitFor(() => {
      const calls = listNeedsMock.mock.calls;
      const q = calls[calls.length - 1]?.[0] as any;
      expect(q).toBeTruthy();
      expect(q.date_from).toBeUndefined();
      expect(q.date_to).toBeUndefined();
    });

    act(() => result.current.setDateFrom('2026-01-01'));
    await waitFor(() => {
      const calls = listNeedsMock.mock.calls;
      const q = calls[calls.length - 1]?.[0] as any;
      expect(q.date_from).toBe('2026-01-01');
      expect(q.date_to).toBeUndefined();
    });
  });

  it('defaults Specific Employee to self when authorized', async () => {
    const { result } = renderHook(() => useCalls());
    await waitFor(() => expect(filterOptionsMock).toHaveBeenCalled());

    act(() => result.current.setResponsibility('employee'));
    await waitFor(() => expect(result.current.specificOperatorId).toBe('op-1'));
    await waitFor(() => {
      const calls = listCallsMock.mock.calls;
      const q = calls[calls.length - 1]?.[0] as any;
      expect(q.responsibility).toBe('employee');
      expect(q.operator_id).toBe('op-1');
    });
  });

  it('surfaces list 403 as a restricted state', async () => {
    listCallsMock.mockRejectedValue(new APIError('You do not have Calls access', 403));
    const { result } = renderHook(() => useCalls());
    await waitFor(() => expect(result.current.isRestricted).toBe(true));
    expect(result.current.error).toContain('Calls access');
  });

  it('loads call details and surfaces detail 403 separately', async () => {
    detailMock.mockResolvedValue({
      call: { id: 'call-1' },
      contact: {},
      notes: [],
      obligations: [],
      recent_calls: [],
      recent_messages: [],
      associated_context: {},
    } as any);
    const { result } = renderHook(() => useCalls());
    await waitFor(() => expect(listCallsMock).toHaveBeenCalled());

    act(() => result.current.selectCall('call-1'));
    await waitFor(() => expect(detailMock).toHaveBeenCalledWith('call-1'));
    await waitFor(() => expect(result.current.callDetail?.call.id).toBe('call-1'));

    detailMock.mockRejectedValue(new APIError('Forbidden', 403));
    act(() => result.current.selectCall('call-2'));
    await waitFor(() => expect(result.current.detailRestricted).toBe(true));
  });
});
