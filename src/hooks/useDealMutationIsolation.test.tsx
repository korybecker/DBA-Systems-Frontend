/**
 * frontend/src/hooks/useDealMutationIsolation.test.tsx
 *
 * Phase 5E.6 integrity correction regression: selection changes, clear/reopen,
 * concurrent detail refresh, logout/login and permission/scope changes must
 * invalidate outdated mutation UI responses (errors, success text, loading and
 * returned detail) while durable server-side recording still completes and the
 * authoritative detail is reconciled.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/preact';

const api = vi.hoisted(() => ({
  APIError: class APIError extends Error {
    status: number;
    constructor(message: string, status = 500) {
      super(message);
      this.status = status;
    }
  },
  apiListDeals: vi.fn(),
  apiGetDealByLead: vi.fn(),
  apiSearchDealBuyers: vi.fn(),
  apiGetOrgOperators: vi.fn(),
  apiUpdateDeal: vi.fn(),
  apiCreateBuyerEngagement: vi.fn(),
  apiUpdateBuyerEngagement: vi.fn(),
  apiRecordDealEmailReply: vi.fn(),
  apiCreateDealReceipt: vi.fn(),
  apiUpdateDealReceipt: vi.fn(),
  apiVoidDealReceipt: vi.fn(),
}));

vi.mock('../api/client', () => api);

vi.mock('../lib/auth', async () => {
  const { signal } = await import('@preact/signals');
  return {
    authState: signal(null),
    canAccessBuyers: signal(false),
  };
});

vi.mock('../lib/academy', async () => {
  const { signal } = await import('@preact/signals');
  return { trainingContextActive: signal(false) };
});

import { useDealDetail } from './useDealDetail';
import { authState } from '../lib/auth';
import { trainingContextActive } from '../lib/academy';

function profile(overrides: Record<string, any> = {}) {
  return {
    id: 'op-tc',
    username: 'phase5.qa.tcowner',
    email: null,
    first_name: 'Coordinator',
    last_name: 'QA',
    role: 'employee',
    manager_id: null,
    manager_name: null,
    prospect_dialer_access: false,
    agent_dialer_access: false,
    buyer_dialer_access: false,
    can_coordinate_transactions: true,
    organization: { id: 'org-driven-by-assets', name: 'Org', is_demo: false },
    ...overrides,
  };
}

function setSession(token: string | null, overrides: Record<string, any> = {}) {
  (authState as any).value = token ? {
    isAuthenticated: true,
    token,
    username: profile().username,
    profile: profile(overrides),
  } : null;
}

function dealDetail(leadId: string, marker: string) {
  return {
    lead: {
      id: leadId,
      address: marker,
      owner_name: 'Owner',
      city: 'City',
      state: 'TN',
      kanban_stage: 'Under Contract',
      offer_price: null,
      contract_signed_at: null,
    },
    deal: {
      deal_id: `deal-${leadId}`,
      lead_id: leadId,
      deal_exists: true,
      stage: 'assignment_pending',
      stage_label: 'Assignment Pending',
      permissions: {},
    },
    permissions: { can_read: true, phase5d: true },
    receipts: [],
    engagements: [],
    email_replies: [],
    events: [],
    contributions: [],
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

describe('useDealDetail mutation lifecycle isolation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    (trainingContextActive as any).value = false;
    setSession('token-a');
    api.apiSearchDealBuyers.mockResolvedValue({ items: [] });
    api.apiGetOrgOperators.mockResolvedValue([]);
  });

  it('ignores a delayed failed mutation and loading state after A → B selection change', async () => {
    api.apiGetDealByLead.mockImplementation(async (leadId: string) => dealDetail(leadId, `${leadId}-detail`));
    const receipt = deferred<any>();
    api.apiCreateDealReceipt.mockReturnValueOnce(receipt.promise);

    const { result } = renderHook(() => useDealDetail());
    await act(async () => { await result.current.loadDetail('lead-a'); });
    await waitFor(() => expect(result.current.detail?.lead?.address).toBe('lead-a-detail'));

    let mutation!: Promise<boolean>;
    act(() => {
      mutation = result.current.createReceipt({ amount: 100 });
    });
    expect(result.current.saving).toBe(true);

    await act(async () => { await result.current.loadDetail('lead-b'); });
    await waitFor(() => expect(result.current.detail?.lead?.address).toBe('lead-b-detail'));
    expect(result.current.saving).toBe(false);
    expect(result.current.error).toBeNull();
    expect(result.current.success).toBeNull();

    await act(async () => {
      receipt.reject(new Error('A mutation failed'));
      await mutation;
    });

    expect(result.current.detail?.lead?.address).toBe('lead-b-detail');
    expect(result.current.error).toBeNull();
    expect(result.current.success).toBeNull();
    expect(result.current.saving).toBe(false);
    expect(api.apiCreateDealReceipt).toHaveBeenCalledTimes(1);
  });

  it('does not overwrite a reopened A view with a stale successful mutation and reconciles authoritative detail', async () => {
    api.apiGetDealByLead
      .mockResolvedValueOnce(dealDetail('lead-a', 'A-initial'))
      .mockResolvedValueOnce(dealDetail('lead-b', 'B-initial'))
      .mockResolvedValueOnce(dealDetail('lead-a', 'A-reopened'))
      .mockResolvedValueOnce(dealDetail('lead-a', 'A-authoritative'));
    const receipt = deferred<any>();
    api.apiCreateDealReceipt.mockReturnValueOnce(receipt.promise);

    const { result } = renderHook(() => useDealDetail());
    await act(async () => { await result.current.loadDetail('lead-a'); });
    await waitFor(() => expect(result.current.detail?.lead?.address).toBe('A-initial'));

    let mutation!: Promise<boolean>;
    act(() => {
      mutation = result.current.createReceipt({ amount: 500 });
    });

    await act(async () => { await result.current.loadDetail('lead-b'); });
    await waitFor(() => expect(result.current.detail?.lead?.address).toBe('B-initial'));
    await act(async () => { await result.current.loadDetail('lead-a'); });
    await waitFor(() => expect(result.current.detail?.lead?.address).toBe('A-reopened'));

    let applied = true;
    await act(async () => {
      receipt.resolve(dealDetail('lead-a', 'A-stale-mutation'));
      applied = await mutation;
    });

    expect(applied).toBe(false);
    await waitFor(() => expect(api.apiGetDealByLead).toHaveBeenCalledTimes(4));
    await waitFor(() => expect(result.current.detail?.lead?.address).toBe('A-authoritative'));
    expect(result.current.success).toBeNull();
    expect(result.current.error).toBeNull();
    expect(result.current.saving).toBe(false);
    expect(api.apiCreateDealReceipt).toHaveBeenCalledTimes(1);
  });

  it('invalidates clear and reopen UI ownership while still reconciling a durable success', async () => {
    api.apiGetDealByLead
      .mockResolvedValueOnce(dealDetail('lead-a', 'A-initial'))
      .mockResolvedValueOnce(dealDetail('lead-a', 'A-reopened'))
      .mockResolvedValueOnce(dealDetail('lead-a', 'A-authoritative'));
    const receipt = deferred<any>();
    api.apiCreateDealReceipt.mockReturnValueOnce(receipt.promise);

    const { result } = renderHook(() => useDealDetail());
    await act(async () => { await result.current.loadDetail('lead-a'); });
    await waitFor(() => expect(result.current.detail?.lead?.address).toBe('A-initial'));

    let mutation!: Promise<boolean>;
    act(() => {
      mutation = result.current.createReceipt({ amount: 700 });
    });
    expect(result.current.saving).toBe(true);

    act(() => { result.current.clearDetail(); });
    expect(result.current.detail).toBeNull();
    expect(result.current.saving).toBe(false);

    await act(async () => { await result.current.loadDetail('lead-a'); });
    await waitFor(() => expect(result.current.detail?.lead?.address).toBe('A-reopened'));

    let applied = true;
    await act(async () => {
      receipt.resolve(dealDetail('lead-a', 'A-stale-mutation'));
      applied = await mutation;
    });
    expect(applied).toBe(false);
    await waitFor(() => expect(api.apiGetDealByLead).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(result.current.detail?.lead?.address).toBe('A-authoritative'));
    expect(result.current.success).toBeNull();
    expect(result.current.saving).toBe(false);
    expect(api.apiCreateDealReceipt).toHaveBeenCalledTimes(1);
  });

  it('ignores a delayed failed mutation after clear', async () => {
    api.apiGetDealByLead.mockResolvedValueOnce(dealDetail('lead-a', 'A-initial'));
    const receipt = deferred<any>();
    api.apiCreateDealReceipt.mockReturnValueOnce(receipt.promise);

    const { result } = renderHook(() => useDealDetail());
    await act(async () => { await result.current.loadDetail('lead-a'); });
    await waitFor(() => expect(result.current.detail?.lead?.address).toBe('A-initial'));

    let mutation!: Promise<boolean>;
    act(() => { mutation = result.current.createReceipt({ amount: 900 }); });
    act(() => { result.current.clearDetail(); });
    await act(async () => {
      receipt.reject(new Error('Stale clear failure'));
      await mutation;
    });
    expect(result.current.detail).toBeNull();
    expect(result.current.error).toBeNull();
    expect(result.current.success).toBeNull();
    expect(result.current.saving).toBe(false);
    expect(api.apiCreateDealReceipt).toHaveBeenCalledTimes(1);
  });

  it('retains pending mutation ownership across a same-record background refresh and ignores its stale response', async () => {
    const refresh = deferred<any>();
    api.apiGetDealByLead
      .mockResolvedValueOnce(dealDetail('lead-a', 'A-initial'))
      .mockReturnValueOnce(refresh.promise);
    const receipt = deferred<any>();
    api.apiCreateDealReceipt.mockReturnValueOnce(receipt.promise);

    const { result } = renderHook(() => useDealDetail());
    await act(async () => { await result.current.loadDetail('lead-a'); });
    await waitFor(() => expect(result.current.detail?.lead?.address).toBe('A-initial'));

    let mutation!: Promise<boolean>;
    act(() => { mutation = result.current.createReceipt({ amount: 1200 }); });
    expect(result.current.saving).toBe(true);
    let refreshPromise!: Promise<void>;
    act(() => { refreshPromise = result.current.reloadDetail(); });
    // Background refresh keeps the mounted detail and busy ownership.
    expect(result.current.detailLoading).toBe(false);
    expect(result.current.detail?.lead?.address).toBe('A-initial');
    expect(result.current.saving).toBe(true);
    expect(result.current.success).toBeNull();

    let applied = false;
    await act(async () => {
      receipt.resolve(dealDetail('lead-a', 'A-saved'));
      applied = await mutation;
    });
    expect(applied).toBe(true);
    expect(result.current.detail?.lead?.address).toBe('A-saved');
    expect(result.current.saving).toBe(false);
    expect(result.current.success).not.toBeNull();

    await act(async () => {
      refresh.resolve(dealDetail('lead-a', 'A-stale-refresh'));
      await refreshPromise;
    });
    // The older in-flight background refresh must not overwrite the durable
    // mutation response.
    expect(result.current.detail?.lead?.address).toBe('A-saved');
    expect(result.current.success).not.toBeNull();
    expect(result.current.error).toBeNull();
    expect(api.apiGetDealByLead).toHaveBeenCalledTimes(2);
    expect(api.apiCreateDealReceipt).toHaveBeenCalledTimes(1);
  });

  it('isolates logout/login from a delayed mutation and does not restore stale detail', async () => {
    api.apiGetDealByLead.mockResolvedValueOnce(dealDetail('lead-a', 'A-initial'));
    const receipt = deferred<any>();
    api.apiCreateDealReceipt.mockReturnValueOnce(receipt.promise);

    const { result } = renderHook(() => useDealDetail());
    await act(async () => { await result.current.loadDetail('lead-a'); });
    await waitFor(() => expect(result.current.detail?.lead?.address).toBe('A-initial'));

    let mutation!: Promise<boolean>;
    act(() => { mutation = result.current.createReceipt({ amount: 1500 }); });
    act(() => { setSession(null); });
    await waitFor(() => expect(result.current.detail).toBeNull());
    expect(result.current.saving).toBe(false);

    let applied = true;
    await act(async () => {
      receipt.resolve(dealDetail('lead-a', 'A-stale-mutation'));
      applied = await mutation;
    });
    expect(applied).toBe(false);

    act(() => { setSession('token-b'); });
    await act(async () => { await Promise.resolve(); });
    expect(result.current.detail).toBeNull();
    expect(result.current.error).toBeNull();
    expect(result.current.success).toBeNull();
    expect(result.current.saving).toBe(false);
    expect(api.apiGetDealByLead).toHaveBeenCalledTimes(1);
    expect(api.apiCreateDealReceipt).toHaveBeenCalledTimes(1);
  });

  it('invalidates mutation UI and stale returned detail on permission/scope changes', async () => {
    api.apiGetDealByLead
      .mockResolvedValueOnce(dealDetail('lead-a', 'A-initial'))
      .mockRejectedValueOnce(new api.APIError('Access revoked', 403));
    const receipt = deferred<any>();
    api.apiCreateDealReceipt.mockReturnValueOnce(receipt.promise);

    const { result } = renderHook(() => useDealDetail());
    await act(async () => { await result.current.loadDetail('lead-a'); });
    await waitFor(() => expect(result.current.detail?.lead?.address).toBe('A-initial'));

    let mutation!: Promise<boolean>;
    act(() => { mutation = result.current.createReceipt({ amount: 1800 }); });
    act(() => { setSession('token-a', { can_coordinate_transactions: false }); });

    await waitFor(() => expect(api.apiGetDealByLead).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(result.current.detailStatus).toBe('forbidden'));
    expect(result.current.detail).toBeNull();
    expect(result.current.saving).toBe(false);

    let applied = true;
    await act(async () => {
      receipt.resolve(dealDetail('lead-a', 'A-stale-mutation'));
      applied = await mutation;
    });
    expect(applied).toBe(false);
    expect(result.current.detail).toBeNull();
    expect(result.current.detailStatus).toBe('forbidden');
    expect(result.current.success).toBeNull();
    expect(result.current.error).toBe('Access revoked');
    expect(result.current.saving).toBe(false);
    expect(api.apiCreateDealReceipt).toHaveBeenCalledTimes(1);
  });
});
