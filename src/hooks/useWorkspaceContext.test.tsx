/**
 * frontend/src/hooks/useWorkspaceContext.test.tsx
 *
 * Phase 5E context loader contracts: one shared request across concurrent
 * consumers, scope-based refetch on capability changes, fallback to disabled
 * navigation on failure, and no request for training-restricted sessions or
 * after logout reset.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/preact';

const { apiGetWorkspaceContext, apiGetMe, apiLogin } = vi.hoisted(() => ({
  apiGetWorkspaceContext: vi.fn(),
  apiGetMe: vi.fn(),
  apiLogin: vi.fn(),
}));

vi.mock('../api/client', () => ({
  apiGetWorkspaceContext,
  apiGetMe,
  apiLogin,
  APIError: class MockAPIError extends Error {
    status = 500;
  },
}));

import { authState, removeToken } from '../lib/auth';
import {
  EMPTY_WORKSPACE_CONTEXT,
  resetWorkspaceContext,
  workspaceContextState,
} from '../lib/workspaceContext';
import { useWorkspaceContext } from './useWorkspaceContext';

function setUser(overrides: Record<string, unknown> = {}, token = 'token-1') {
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
      agent_dialer_access: false,
      buyer_dialer_access: false,
      organization_id: 'org-1',
      organization: { id: 'org-1', name: 'Org', is_approved: true },
      ...overrides,
    } as never,
  } as never;
}

const ENABLED_CONTEXT = {
  enabled: true,
  default_route: '/dashboard',
  primary_workspace_key: 'acquisitions',
  workspaces: [
    {
      key: 'acquisitions',
      label: 'Acquisitions',
      description: 'Acquisitions',
      href: '/workspaces/acquisitions',
      scope: 'personal' as const,
      modules: [],
    },
  ],
  personal_modules: [
    { key: 'personal.calendar', label: 'Calendar', description: 'Calendar', href: '/calendar', workspace: null },
  ],
};

describe('useWorkspaceContext', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetWorkspaceContext();
    localStorage.clear();
    setUser();
  });

  it('loads the canonical context once across concurrent consumers', async () => {
    apiGetWorkspaceContext.mockResolvedValue(ENABLED_CONTEXT);

    const { result } = renderHook(() => ({
      first: useWorkspaceContext(),
      second: useWorkspaceContext(),
    }));

    await waitFor(() => expect(result.current.first.loaded).toBe(true));
    expect(apiGetWorkspaceContext).toHaveBeenCalledTimes(1);
    expect(result.current.first.data.enabled).toBe(true);
    expect(result.current.second.data.primary_workspace_key).toBe('acquisitions');
  });

  it('never requests context for training-restricted sessions', async () => {
    setUser({ training_restricted: true, training_required: true });
    const { result } = renderHook(() => useWorkspaceContext());
    await act(async () => {
      await Promise.resolve();
    });
    expect(apiGetWorkspaceContext).not.toHaveBeenCalled();
    expect(result.current.loaded).toBe(false);
    expect(result.current.data).toEqual(EMPTY_WORKSPACE_CONTEXT);
  });

  it('falls back to disabled navigation on request failure', async () => {
    apiGetWorkspaceContext.mockRejectedValue(new Error('Workspace context unavailable'));
    const { result } = renderHook(() => useWorkspaceContext());
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(result.current.data.enabled).toBe(false);
    expect(result.current.error).toBe('Workspace context unavailable');
    expect(workspaceContextState.value.loaded).toBe(true);
  });

  it('refetches when effective capability scope changes', async () => {
    apiGetWorkspaceContext
      .mockResolvedValueOnce(ENABLED_CONTEXT)
      .mockResolvedValueOnce({
        ...ENABLED_CONTEXT,
        primary_workspace_key: 'dispositions',
        workspaces: [
          {
            key: 'dispositions',
            label: 'Dispositions',
            description: 'Dispositions',
            href: '/workspaces/dispositions',
            scope: 'personal',
            modules: [],
          },
        ],
      });

    const { result, rerender } = renderHook(() => useWorkspaceContext());
    await waitFor(() => expect(result.current.data.primary_workspace_key).toBe('acquisitions'));

    setUser({ can_view_deal_financials: true });
    rerender();
    expect(result.current.loaded).toBe(false);
    await waitFor(() => expect(result.current.data.primary_workspace_key).toBe('dispositions'));
    expect(apiGetWorkspaceContext).toHaveBeenCalledTimes(2);
  });

  it('clears context state when the token is removed', async () => {
    apiGetWorkspaceContext.mockResolvedValue(ENABLED_CONTEXT);
    const { result } = renderHook(() => useWorkspaceContext());
    await waitFor(() => expect(result.current.loaded).toBe(true));

    act(() => {
      removeToken();
    });
    expect(workspaceContextState.value.loaded).toBe(false);
    expect(workspaceContextState.value.data.enabled).toBe(false);
  });
});
