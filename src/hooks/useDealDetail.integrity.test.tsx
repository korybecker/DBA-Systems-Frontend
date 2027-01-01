/**
 * frontend/src/hooks/useDealDetail.integrity.test.tsx
 *
 * Phase 5F.2 integrity regression: a persisted Deal mutation must revalidate
 * selection, session, authorization scope, request generation and mutation
 * ownership after awaiting onChanged so a late response can never reconcile
 * into a different (or reopened) deal view.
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

function profile() {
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
  };
}

function setSession(token: string | null) {
  (authState as any).value = token ? {
    isAuthenticated: true,
    token,
    username: profile().username,
    profile: profile(),
  } : null;
}

function dealDetail(leadId: string, marker: string, notes = '') {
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
      notes,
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

describe('useDealDetail post-onChanged mutation reconciliation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    (trainingContextActive as any).value = false;
    setSession('token-a');
    api.apiSearchDealBuyers.mockResolvedValue({ items: [] });
    api.apiGetOrgOperators.mockResolvedValue([]);
  });

  it('returns null and does not touch the new deal when selection changes while onChanged awaits', async () => {
    api.apiGetDealByLead.mockImplementation(async (leadId: string) => dealDetail(leadId, `${leadId}-detail`));
    api.apiUpdateDeal.mockResolvedValueOnce(dealDetail('lead-a', 'A-persisted', 'Persisted A'));
    const changed = deferred<void>();
    const onChanged = vi.fn(() => changed.promise);

    const { result } = renderHook(() => useDealDetail({ onChanged }));
    await act(async () => { await result.current.loadDetail('lead-a'); });
    await waitFor(() => expect(result.current.detail?.lead?.address).toBe('lead-a-detail'));

    let savePromise!: Promise<any>;
    act(() => {
      savePromise = result.current.saveDeal({ notes: 'Persisted A' });
    });
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(result.current.detail?.lead?.address).toBe('A-persisted'));

    await act(async () => { await result.current.loadDetail('lead-b'); });
    await waitFor(() => expect(result.current.detail?.lead?.address).toBe('lead-b-detail'));
    expect(result.current.saving).toBe(false);

    let persisted: any;
    await act(async () => {
      changed.resolve();
      persisted = await savePromise;
    });

    expect(persisted).toBeNull();
    expect(result.current.detail?.lead?.address).toBe('lead-b-detail');
    expect(result.current.success).toBeNull();
    expect(result.current.error).toBeNull();
    expect(result.current.saving).toBe(false);
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(api.apiGetDealByLead).toHaveBeenCalledTimes(2);
  });

  it('handles A → B → A while onChanged awaits: returns null and reloads authoritative A', async () => {
    api.apiGetDealByLead
      .mockResolvedValueOnce(dealDetail('lead-a', 'A-initial'))
      .mockResolvedValueOnce(dealDetail('lead-b', 'B-initial'))
      .mockResolvedValueOnce(dealDetail('lead-a', 'A-reopened'))
      .mockResolvedValueOnce(dealDetail('lead-a', 'A-authoritative', 'Authoritative A'));
    api.apiUpdateDeal.mockResolvedValueOnce(dealDetail('lead-a', 'A-persisted', 'Persisted A'));
    const changed = deferred<void>();
    const onChanged = vi.fn(() => changed.promise);

    const { result } = renderHook(() => useDealDetail({ onChanged }));
    await act(async () => { await result.current.loadDetail('lead-a'); });
    await waitFor(() => expect(result.current.detail?.lead?.address).toBe('A-initial'));

    let savePromise!: Promise<any>;
    act(() => {
      savePromise = result.current.saveDeal({ notes: 'Persisted A' });
    });
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(result.current.detail?.lead?.address).toBe('A-persisted'));

    await act(async () => { await result.current.loadDetail('lead-b'); });
    await waitFor(() => expect(result.current.detail?.lead?.address).toBe('B-initial'));
    await act(async () => { await result.current.loadDetail('lead-a'); });
    await waitFor(() => expect(result.current.detail?.lead?.address).toBe('A-reopened'));

    let persisted: any;
    await act(async () => {
      changed.resolve();
      persisted = await savePromise;
    });

    expect(persisted).toBeNull();
    await waitFor(() => expect(api.apiGetDealByLead).toHaveBeenCalledTimes(4));
    await waitFor(() => expect(result.current.detail?.lead?.address).toBe('A-authoritative'));
    expect(result.current.success).toBeNull();
    expect(result.current.error).toBeNull();
    expect(result.current.saving).toBe(false);
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('preserves the persisted response for authorized same-record reconciliation', async () => {
    api.apiGetDealByLead.mockResolvedValue(dealDetail('lead-a', 'A-initial'));
    api.apiUpdateDeal.mockResolvedValueOnce(dealDetail('lead-a', 'A-persisted', 'Persisted A'));
    const onChanged = vi.fn(async () => undefined);

    const { result } = renderHook(() => useDealDetail({ onChanged }));
    await act(async () => { await result.current.loadDetail('lead-a'); });
    await waitFor(() => expect(result.current.detail?.lead?.address).toBe('A-initial'));

    let persisted: any;
    await act(async () => {
      persisted = await result.current.saveDeal({ notes: 'Persisted A' });
    });

    expect(persisted?.lead?.id).toBe('lead-a');
    expect(persisted?.deal?.notes).toBe('Persisted A');
    expect(result.current.detail?.lead?.address).toBe('A-persisted');
    expect(result.current.success).toBe('Deal updated.');
    expect(result.current.saving).toBe(false);
    expect(api.apiUpdateDeal).toHaveBeenCalledWith('lead-a', { notes: 'Persisted A' });
  });
});
