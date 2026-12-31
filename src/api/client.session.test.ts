/**
 * frontend/src/api/client.session.test.ts
 *
 * Verifies that a delayed 401 response from a superseded session token does
 * not clear a newer authenticated session, while a 401 for the current session
 * still logs out and redirects.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authState, removeToken, saveToken } from '../lib/auth';
import { apiGetMe, APIError } from './client';

describe('API client session-aware 401 handling', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    removeToken();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('does not clear a newer session when a stale request returns 401', async () => {
    let resolveFetch!: (response: Response) => void;
    const fetchMock = vi.fn().mockImplementationOnce(
      () => new Promise<Response>((resolve) => { resolveFetch = resolve; }),
    );
    vi.stubGlobal('fetch', fetchMock);

    saveToken('token-a');
    const pending = apiGetMe();

    saveToken('token-b');
    resolveFetch(new Response(JSON.stringify({ detail: 'unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    }));

    await expect(pending).rejects.toBeInstanceOf(APIError);
    expect(authState.value.isAuthenticated).toBe(true);
    expect(authState.value.token).toBe('token-b');
  });

  it('does not clear a re-login session that reuses the same token string', async () => {
    let resolveFetch!: (response: Response) => void;
    const fetchMock = vi.fn().mockImplementationOnce(
      () => new Promise<Response>((resolve) => { resolveFetch = resolve; }),
    );
    vi.stubGlobal('fetch', fetchMock);

    saveToken('token-a');
    const pending = apiGetMe();

    removeToken();
    saveToken('token-a');
    resolveFetch(new Response(JSON.stringify({ detail: 'unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    }));

    await expect(pending).rejects.toBeInstanceOf(APIError);
    expect(authState.value.isAuthenticated).toBe(true);
    expect(authState.value.token).toBe('token-a');
  });

  it('still clears the current session when its own request returns 401', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ detail: 'unauthorized' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      }),
    ));
    saveToken('token-a');
    await expect(apiGetMe()).rejects.toBeInstanceOf(APIError);
    expect(authState.value.isAuthenticated).toBe(false);
    expect(authState.value.token).toBeNull();
  });
});
