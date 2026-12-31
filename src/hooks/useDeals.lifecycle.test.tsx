/**
 * frontend/src/hooks/useDeals.lifecycle.test.tsx
 *
 * Phase 5E.5/5E.6 deal-page request lifecycle guards: stale filter responses,
 * previous selected-deal responses, prior-session requests, live buyer-access
 * revocation/revalidation and restricted deal revalidation on scope changes.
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

import { useDeals } from './useDeals';
import { authState, canAccessBuyers } from '../lib/auth';
import { trainingContextActive } from '../lib/academy';

function profile(overrides: Record<string, any> = {}) {
  return {
    id: 'op-1',
    username: 'dispo-a',
    email: null,
    first_name: 'Dispo',
    last_name: 'User',
    role: 'employee',
    manager_id: null,
    manager_name: null,
    prospect_dialer_access: false,
    agent_dialer_access: false,
    buyer_dialer_access: false,
    organization: { id: 'org-1', name: 'Org', is_demo: false },
    ...overrides,
  };
}

function setSession(token: string, overrides: Record<string, any> = {}) {
  (authState as any).value = {
    isAuthenticated: true,
    token,
    username: 'dispo-a',
    profile: profile(overrides),
  } as never;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function listPage(items: Array<{ lead_id: string }>) {
  return { items, total: items.length, page: 1, per_page: 25, pages: 1 } as any;
}

function dealDetail(leadId: string, overrides: Record<string, any> = {}) {
  return {
    lead: { id: leadId, address: `${leadId} St`, owner_name: 'Owner', city: 'City', state: 'TN', kanban_stage: 'Sent to Buyers', offer_price: null, contract_signed_at: null },
    deal: { deal_id: `deal-${leadId}`, lead_id: leadId, deal_exists: true, stage: 'buyer_interest', stage_label: 'Buyer Interest', permissions: {} },
    permissions: { can_read: true, phase5d: true },
    receipts: [],
    engagements: [],
    email_replies: [],
    events: [],
    contributions: [],
    ...overrides,
  } as any;
}

describe('useDeals request and scope lifecycle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    window.history.replaceState(null, '', '/deals');
    (trainingContextActive as any).value = false;
    (canAccessBuyers as any).value = false;
    setSession('token-a');
    api.apiListDeals.mockResolvedValue(listPage([{ lead_id: 'lead-1' }]));
    api.apiGetDealByLead.mockImplementation(async (leadId: string) => dealDetail(leadId));
    api.apiSearchDealBuyers.mockResolvedValue({ items: [{ id: 'b1', full_name: 'Buyer One', email: null, phone: null, qualification_status: null, purchasing_availability: null, relationship_status: null }] });
    api.apiGetOrgOperators.mockResolvedValue([]);
  });

  it('ignores stale filter responses when filters change rapidly', async () => {
    const first = deferred<any>();
    const second = deferred<any>();
    api.apiListDeals
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    const { result } = renderHook(() => useDeals());
    await waitFor(() => expect(api.apiListDeals).toHaveBeenCalledTimes(1));
    expect(api.apiSearchDealBuyers).not.toHaveBeenCalled();

    act(() => result.current.setStageFilter('buyer_interest'));
    await waitFor(() => expect(api.apiListDeals).toHaveBeenCalledTimes(2));
    const secondParams = api.apiListDeals.mock.calls[1][0];
    expect(secondParams.stage).toBe('buyer_interest');

    await act(async () => { second.resolve(listPage([{ lead_id: 'new-filter' }])); });
    await waitFor(() => expect(result.current.list?.items.map((i: any) => i.lead_id)).toEqual(['new-filter']));

    await act(async () => {
      first.resolve(listPage([{ lead_id: 'old-filter' }]));
      await Promise.resolve();
    });
    expect(result.current.list?.items.map((i: any) => i.lead_id)).toEqual(['new-filter']);
  });

  it('prevents a previous selected-deal response from overwriting the current selection', async () => {
    const detailA = deferred<any>();
    const detailB = deferred<any>();
    api.apiGetDealByLead
      .mockReturnValueOnce(detailA.promise)
      .mockReturnValueOnce(detailB.promise);
    const { result } = renderHook(() => useDeals());
    await waitFor(() => expect(api.apiListDeals).toHaveBeenCalledTimes(1));

    act(() => { void result.current.loadDetail('lead-a'); });
    act(() => { void result.current.loadDetail('lead-b'); });
    await waitFor(() => expect(api.apiGetDealByLead).toHaveBeenCalledTimes(2));

    await act(async () => { detailB.resolve(dealDetail('lead-b')); });
    await waitFor(() => expect(result.current.detail?.lead.id).toBe('lead-b'));

    await act(async () => {
      detailA.resolve(dealDetail('lead-a'));
      await Promise.resolve();
    });
    expect(result.current.detail?.lead.id).toBe('lead-b');
  });

  it('ignores prior-session list/detail responses and revalidates on live access changes', async () => {
    const staleList = deferred<any>();
    const freshList = deferred<any>();
    api.apiListDeals
      .mockReturnValueOnce(staleList.promise)
      .mockReturnValueOnce(freshList.promise);
    const detailOld = deferred<any>();
    const detailNew = deferred<any>();
    api.apiGetDealByLead
      .mockReturnValueOnce(detailOld.promise)
      .mockReturnValueOnce(detailNew.promise);
    const { result } = renderHook(() => useDeals());
    await waitFor(() => expect(api.apiListDeals).toHaveBeenCalledTimes(1));

    act(() => { void result.current.loadDetail('lead-1'); });
    await waitFor(() => expect(api.apiGetDealByLead).toHaveBeenCalledTimes(1));

    act(() => { setSession('token-b', { can_view_deal_financials: false }); });
    await waitFor(() => expect(api.apiListDeals).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(api.apiGetDealByLead).toHaveBeenCalledTimes(2));
    expect(result.current.detail).toBeNull();

    await act(async () => { detailNew.resolve(dealDetail('lead-1', { permissions: { can_read: true, phase5d: true, can_view_disposition_financials: false } })); });
    await waitFor(() => expect(result.current.detail?.permissions.can_view_disposition_financials).toBe(false));
    await act(async () => { freshList.resolve(listPage([{ lead_id: 'fresh' }])); });
    await waitFor(() => expect(result.current.list?.items.map((i: any) => i.lead_id)).toEqual(['fresh']));

    await act(async () => {
      detailOld.resolve(dealDetail('lead-1'));
      staleList.resolve(listPage([{ lead_id: 'stale' }]));
      await Promise.resolve();
    });
    expect(result.current.list?.items.map((i: any) => i.lead_id)).toEqual(['fresh']);
    expect(result.current.detail?.permissions.can_view_disposition_financials).toBe(false);
  });

  it('clears buyer options on live revocation and revalidates them when restored', async () => {
    act(() => {
      (canAccessBuyers as any).value = true;
      setSession('token-a', { buyer_dialer_access: true });
    });
    const { result } = renderHook(() => useDeals());
    await waitFor(() => expect(api.apiSearchDealBuyers).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(result.current.buyers.length).toBe(1));

    act(() => {
      (canAccessBuyers as any).value = false;
      setSession('token-a', { buyer_dialer_access: false });
    });
    await waitFor(() => expect(result.current.buyers).toEqual([]));
    expect(api.apiSearchDealBuyers).toHaveBeenCalledTimes(1);

    act(() => {
      (canAccessBuyers as any).value = true;
      setSession('token-a', { buyer_dialer_access: true });
    });
    await waitFor(() => expect(api.apiSearchDealBuyers).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(result.current.buyers.length).toBe(1));
  });
});
