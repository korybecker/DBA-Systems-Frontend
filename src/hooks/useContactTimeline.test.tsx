/**
 * frontend/src/hooks/useContactTimeline.test.tsx
 *
 * Phase 5A correction tests for timeline request lifecycle: pagination
 * loading reset on contact/filter change, request cancellation, stale-response
 * isolation, retryable pagination failures and authorization-scope/logout
 * invalidation.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/preact';

const { apiGetContactTimeline } = vi.hoisted(() => ({
  apiGetContactTimeline: vi.fn(),
}));
vi.mock('../api/client', () => ({ apiGetContactTimeline }));

import { authState } from '../lib/auth';
import { setTrainingContextActive } from '../lib/academy';
import { useContactTimeline } from './useContactTimeline';

function setUser(id: string, organizationId = 'org-1', role = 'employee') {
  authState.value = {
    isAuthenticated: true,
    token: `token-${id}-${organizationId}`,
    username: id,
    profile: {
      id,
      username: id,
      email: null,
      first_name: null,
      last_name: null,
      role,
      organization_id: organizationId,
      organization: { id: organizationId, name: 'Org', is_approved: true },
      agent_dialer_access: true,
      buyer_dialer_access: true,
      prospect_dialer_access: true,
      receives_inbound_calls: false,
      manager_id: null,
      training_required: false,
      training_restricted: false,
    } as never,
  } as never;
}

function setLoggedOut() {
  authState.value = {
    isAuthenticated: false,
    token: '',
    username: null,
    profile: null,
  } as never;
}

function page(contactId: string, itemIds: string[], nextCursor: string | null = null) {
  return {
    contact: {
      type: 'lead',
      id: contactId,
      name: `Contact ${contactId}`,
      href: `/leads/${contactId}`,
    },
    categories: ['calls', 'sms', 'commitments', 'notes', 'relationship', 'property', 'deal', 'bulk'],
    items: itemIds.map((id) => ({
      event_id: id,
      event_type: 'internal_note',
      category: 'notes',
      occurred_at: '2026-12-29T12:00:00+00:00',
      summary: `Item ${id}`,
      source: { entity: 'communication_note', record_id: id },
      metadata: { body: id },
    })),
    next_cursor: nextCursor,
    has_more: Boolean(nextCursor),
    upcoming_commitments: [],
    generated_at: '2026-12-29T12:00:00+00:00',
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: any) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('useContactTimeline request lifecycle', () => {
  beforeEach(() => {
    setUser('op-1');
    setTrainingContextActive(false);
    apiGetContactTimeline.mockReset();
  });
  afterEach(() => {
    setLoggedOut();
    setTrainingContextActive(false);
    vi.clearAllMocks();
  });

  it('clears isLoadingMore and aborts pagination when the contact changes', async () => {
    const page2 = deferred<any>();
    const signals: Array<AbortSignal | undefined> = [];
    apiGetContactTimeline.mockImplementation((_ctype, cid, params, opts) => {
      signals.push(opts?.signal);
      if (cid === 'lead-1' && !params.cursor) {
        return Promise.resolve(page('lead-1', ['n1', 'n2'], 'cursor-2'));
      }
      if (cid === 'lead-1' && params.cursor === 'cursor-2') {
        return page2.promise;
      }
      return Promise.resolve(page(cid, [`${cid}-item`], null));
    });

    const { result, rerender } = renderHook(
      (props: { id: string }) => useContactTimeline('lead', props.id, { pageSize: 2 }),
      { initialProps: { id: 'lead-1' } },
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.items.map((i) => i.event_id)).toEqual(['n1', 'n2']);

    let loadPromise: Promise<void> = Promise.resolve();
    act(() => {
      loadPromise = result.current.loadMore();
    });
    await waitFor(() => expect(result.current.isLoadingMore).toBe(true));
    const paginationSignal = signals[1];
    expect(paginationSignal?.aborted).toBe(false);

    rerender({ id: 'lead-2' });
    await waitFor(() => expect(result.current.contact?.id).toBe('lead-2'));
    expect(result.current.isLoadingMore).toBe(false);
    expect(paginationSignal?.aborted).toBe(true);

    // Obsolete pagination response must not change the new contact's state.
    await act(async () => {
      page2.resolve(page('lead-1', ['stale-item'], null));
      await loadPromise;
    });
    expect(result.current.items.map((i) => i.event_id)).toEqual(['lead-2-item']);
    expect(result.current.isLoadingMore).toBe(false);
  });

  it('keeps failed pagination retryable without losing the current page', async () => {
    apiGetContactTimeline
      .mockResolvedValueOnce(page('lead-1', ['n1', 'n2'], 'cursor-2'))
      .mockRejectedValueOnce(new Error('Temporary failure'))
      .mockResolvedValueOnce(page('lead-1', ['n3'], null));

    const { result } = renderHook(() => useContactTimeline('lead', 'lead-1', { pageSize: 2 }));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(async () => {
      await result.current.loadMore();
    });
    expect(result.current.error).toBe('Temporary failure');
    expect(result.current.isLoadingMore).toBe(false);
    expect(result.current.hasMore).toBe(true);
    expect(result.current.items.map((i) => i.event_id)).toEqual(['n1', 'n2']);

    await act(async () => {
      await result.current.loadMore();
    });
    expect(result.current.error).toBeNull();
    expect(result.current.items.map((i) => i.event_id)).toEqual(['n1', 'n2', 'n3']);
    expect(result.current.hasMore).toBe(false);
    expect(apiGetContactTimeline).toHaveBeenCalledTimes(3);
  });

  it('invalidates loaded data and aborts stale requests on scope change and logout', async () => {
    const pendingA = deferred<any>();
    const signals: Array<AbortSignal | undefined> = [];
    apiGetContactTimeline.mockImplementation((_ctype, cid, _params, opts) => {
      signals.push(opts?.signal);
      if (cid === 'lead-1' && signals.length === 1) return pendingA.promise;
      return Promise.resolve(page(cid, [`${cid}-${signals.length}`], null));
    });

    const { result, rerender } = renderHook(() => useContactTimeline('lead', 'lead-1', { pageSize: 2 }));
    expect(signals[0]?.aborted).toBe(false);

    // Permission/organization/training scope change while request A is pending.
    setTrainingContextActive(true);
    setUser('op-2', 'org-2', 'admin');
    rerender();
    expect(signals[0]?.aborted).toBe(true);
    expect(result.current.items).toEqual([]);
    await waitFor(() => expect(result.current.contact?.id).toBe('lead-1'));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    // Late response for old scope must be ignored.
    const itemsBefore = result.current.items.map((i) => i.event_id);
    await act(async () => {
      pendingA.resolve(page('lead-1', ['stale-scope-item'], null));
    });
    expect(result.current.items.map((i) => i.event_id)).toEqual(itemsBefore);

    // Logout clears all timeline information and does not issue new requests.
    const callsBeforeLogout = apiGetContactTimeline.mock.calls.length;
    setLoggedOut();
    rerender();
    expect(result.current.contact).toBeNull();
    expect(result.current.items).toEqual([]);
    expect(result.current.upcomingCommitments).toEqual([]);
    expect(result.current.isLoading).toBe(false);
    expect(result.current.isLoadingMore).toBe(false);
    expect(apiGetContactTimeline).toHaveBeenCalledTimes(callsBeforeLogout);
  });
});
