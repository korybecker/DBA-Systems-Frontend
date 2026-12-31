/**
 * frontend/src/lib/auth.test.ts
 *
 * Carry-forward authentication refresh lifecycle contracts: delayed profile
 * responses after logout/login, account A -> B -> A transitions, overlapping
 * out-of-order refreshes, stale 401 logout protection, and isolated training
 * transitions during an outstanding refresh.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const { apiGetMe, apiLogin, APIError: MockAPIError } = vi.hoisted(() => {
  class APIError extends Error {
    status: number;
    constructor(message: string, status: number) {
      super(message);
      this.status = status;
    }
  }
  return { apiGetMe: vi.fn(), apiLogin: vi.fn(), APIError };
});

vi.mock('../api/client', () => ({
  apiGetMe,
  apiLogin,
  APIError: MockAPIError,
}));

import {
  authState,
  fetchMe,
  removeToken,
  saveToken,
  type OperatorProfile,
} from './auth';
import { trainingContextActive } from './academy';

function profile(username: string, overrides: Partial<OperatorProfile> = {}): OperatorProfile {
  return {
    username,
    id: `op-${username}`,
    email: null,
    first_name: null,
    last_name: null,
    role: 'employee',
    manager_id: null,
    manager_name: null,
    prospect_dialer_access: true,
    agent_dialer_access: false,
    buyer_dialer_access: false,
    organization: { id: 'org-1', name: 'Org', is_approved: true },
    ...overrides,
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

describe('authentication refresh lifecycle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    removeToken();
    trainingContextActive.value = false;
  });

  it('ignores a delayed profile response after logout and login', async () => {
    saveToken('token-a');
    const pending = deferred<OperatorProfile>();
    apiGetMe.mockReturnValueOnce(pending.promise);
    const refresh = fetchMe();

    removeToken();
    saveToken('token-b');
    expect(authState.value.token).toBe('token-b');

    pending.resolve(profile('account-a'));
    await refresh;

    expect(authState.value.token).toBe('token-b');
    expect(authState.value.isAuthenticated).toBe(true);
    expect(authState.value.profile).toBeNull();
  });

  it('never applies an old A response during A -> B -> A transitions', async () => {
    saveToken('token-a1');
    const first = deferred<OperatorProfile>();
    apiGetMe.mockReturnValueOnce(first.promise);
    const refreshA1 = fetchMe();

    saveToken('token-b');
    const middle = deferred<OperatorProfile>();
    apiGetMe.mockReturnValueOnce(middle.promise);
    const refreshB = fetchMe();
    middle.resolve(profile('account-b'));
    await refreshB;
    expect(authState.value.profile?.username).toBe('account-b');

    saveToken('token-a2');
    const newest = deferred<OperatorProfile>();
    apiGetMe.mockReturnValueOnce(newest.promise);
    const refreshA2 = fetchMe();
    newest.resolve(profile('account-a', { agent_dialer_access: true }));
    await refreshA2;
    expect(authState.value.profile?.username).toBe('account-a');
    expect(authState.value.profile?.agent_dialer_access).toBe(true);

    first.resolve(profile('account-a', { agent_dialer_access: false }));
    await refreshA1;
    expect(authState.value.token).toBe('token-a2');
    expect(authState.value.profile?.agent_dialer_access).toBe(true);
  });

  it('applies only the latest overlapping profile refresh when responses arrive out of order', async () => {
    saveToken('token-a');
    const older = deferred<OperatorProfile>();
    const newer = deferred<OperatorProfile>();
    apiGetMe
      .mockReturnValueOnce(older.promise)
      .mockReturnValueOnce(newer.promise);

    const first = fetchMe();
    const second = fetchMe();

    newer.resolve(profile('account-a', { can_manage_dispositions: true }));
    await second;
    expect(authState.value.profile?.can_manage_dispositions).toBe(true);

    older.resolve(profile('account-a', { can_manage_dispositions: false }));
    await first;
    expect(authState.value.profile?.can_manage_dispositions).toBe(true);
  });

  it('does not log out a newer session when a stale refresh returns 401', async () => {
    saveToken('token-a');
    const stale = deferred<OperatorProfile>();
    apiGetMe.mockReturnValueOnce(stale.promise);
    const refresh = fetchMe();

    saveToken('token-b');
    stale.reject(new MockAPIError('Unauthorized', 401));
    await refresh;

    expect(authState.value.token).toBe('token-b');
    expect(authState.value.isAuthenticated).toBe(true);
  });

  it('still logs out the current session on its own 401', async () => {
    saveToken('token-a');
    apiGetMe.mockRejectedValueOnce(new MockAPIError('Unauthorized', 401));
    await fetchMe();
    expect(authState.value.isAuthenticated).toBe(false);
    expect(authState.value.token).toBeNull();
  });

  it('ignores a refresh that resolves after entering isolated training', async () => {
    saveToken('token-a');
    const pending = deferred<OperatorProfile>();
    apiGetMe.mockReturnValueOnce(pending.promise);
    const refresh = fetchMe();

    trainingContextActive.value = true;
    pending.resolve(profile('account-a'));
    await refresh;
    expect(authState.value.profile).toBeNull();

    trainingContextActive.value = false;
    apiGetMe.mockResolvedValueOnce(profile('account-a'));
    await fetchMe();
    expect(authState.value.profile?.username).toBe('account-a');
  });

  it('ignores a refresh that resolves after exiting isolated training', async () => {
    trainingContextActive.value = true;
    saveToken('token-a');
    const pending = deferred<OperatorProfile>();
    apiGetMe.mockReturnValueOnce(pending.promise);
    const refresh = fetchMe();

    trainingContextActive.value = false;
    pending.resolve(profile('account-a'));
    await refresh;
    expect(authState.value.profile).toBeNull();
  });

  it('aborts an outstanding profile refresh when the session is invalidated', async () => {
    saveToken('token-a');
    const pending = deferred<OperatorProfile>();
    let capturedSignal: AbortSignal | undefined;
    apiGetMe.mockImplementationOnce((options?: { signal?: AbortSignal }) => {
      capturedSignal = options?.signal;
      return pending.promise;
    });
    const refresh = fetchMe();
    expect(capturedSignal).toBeDefined();
    expect(capturedSignal?.aborted).toBe(false);

    removeToken();
    expect(capturedSignal?.aborted).toBe(true);
    pending.resolve(profile('account-a'));
    await refresh;
    expect(authState.value.profile).toBeNull();
  });

  it('aborts an older in-flight refresh when a newer refresh supersedes it', async () => {
    saveToken('token-a');
    const older = deferred<OperatorProfile>();
    const newer = deferred<OperatorProfile>();
    let olderSignal: AbortSignal | undefined;
    apiGetMe
      .mockImplementationOnce((options?: { signal?: AbortSignal }) => {
        olderSignal = options?.signal;
        return older.promise;
      })
      .mockReturnValueOnce(newer.promise);
    const first = fetchMe();
    const second = fetchMe();
    expect(olderSignal?.aborted).toBe(true);
    newer.resolve(profile('account-a'));
    await second;
    expect(authState.value.profile?.username).toBe('account-a');
    older.resolve(profile('account-a'));
    await first;
    expect(authState.value.profile?.username).toBe('account-a');
  });
});
