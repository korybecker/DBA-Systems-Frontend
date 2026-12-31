/**
 * frontend/src/hooks/shellNavBadges.test.tsx
 *
 * Shell-only SMS/calls badge hooks must not call their endpoints for roles
 * without the corresponding domain/call access.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/preact';

const { apiGetSmsWorkspaceSummary, apiGetCallbackSummary } = vi.hoisted(() => ({
  apiGetSmsWorkspaceSummary: vi.fn(),
  apiGetCallbackSummary: vi.fn(),
}));

vi.mock('../api/client', () => ({
  apiGetSmsWorkspaceSummary,
  apiGetCallbackSummary,
}));

import { useSmsNavBadge } from './useSmsNavBadge';
import { useCallsNavBadge } from './useCallsNavBadge';

describe('shell navigation badge hooks', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiGetSmsWorkspaceSummary.mockResolvedValue({ counts: { badge: 3 } });
    apiGetCallbackSummary.mockResolvedValue({ badge: 2 });
  });

  it('skips SMS summary when messages are not accessible', async () => {
    const { result } = renderHook(() => useSmsNavBadge(false));
    await waitFor(() => expect(result.current).toBe(0));
    expect(apiGetSmsWorkspaceSummary).not.toHaveBeenCalled();
  });

  it('loads SMS summary when messages are accessible', async () => {
    const { result } = renderHook(() => useSmsNavBadge(true));
    await waitFor(() => expect(result.current).toBe(3));
    expect(apiGetSmsWorkspaceSummary).toHaveBeenCalledTimes(1);
  });

  it('skips callback summary when calls are not accessible', async () => {
    const { result } = renderHook(() => useCallsNavBadge(false));
    await waitFor(() => expect(result.current.badge).toBe(0));
    expect(apiGetCallbackSummary).not.toHaveBeenCalled();
  });

  it('loads callback summary when calls are accessible', async () => {
    const { result } = renderHook(() => useCallsNavBadge(true));
    await waitFor(() => expect(result.current.badge).toBe(2));
    expect(apiGetCallbackSummary).toHaveBeenCalledTimes(1);
  });
});
