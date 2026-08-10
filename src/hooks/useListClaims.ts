/**
 * frontend/src/hooks/useListClaims.ts
 *
 * Shared state/actions for the explicit List Claiming engine, used by both
 * the Prospects and Agents pages. Wraps the claim/unclaim endpoints, tracks
 * the in-flight list, and surfaces backend error messages (claim limit,
 * already claimed, scope violations) for display as alerts.
 */

import { useCallback, useState } from 'preact/hooks';
import { apiClaimList, apiUnclaimList, APIError } from '../api/client';
import { authState, isAdmin } from '../lib/auth';

export interface UseListClaimsResult {
  /** ID of the list currently processing a claim/release, if any. */
  busyListId: string | null;
  /** Latest backend error message (e.g. the max-2 claim limit alert). */
  claimError: string | null;
  clearClaimError: () => void;
  claimList: (listId: string) => Promise<void>;
  unclaimList: (listId: string) => Promise<void>;
  /** True when the list is claimed by the signed-in operator. */
  isClaimedByMe: (claimedByUserId: string | null | undefined) => boolean;
  /** True when the signed-in operator may force-release others' lists. */
  canAdminRelease: boolean;
}

export function useListClaims(refetchLists: () => Promise<unknown>): UseListClaimsResult {
  const [busyListId, setBusyListId] = useState<string | null>(null);
  const [claimError, setClaimError] = useState<string | null>(null);

  const clearClaimError = useCallback(() => setClaimError(null), []);

  const run = useCallback(
    async (listId: string, action: (id: string) => Promise<unknown>) => {
      setBusyListId(listId);
      setClaimError(null);
      try {
        await action(listId);
        await refetchLists();
      } catch (err) {
        setClaimError(err instanceof APIError ? err.message : 'Request failed. Please try again.');
      } finally {
        setBusyListId(null);
      }
    },
    [refetchLists],
  );

  const claimList = useCallback((listId: string) => run(listId, apiClaimList), [run]);
  const unclaimList = useCallback((listId: string) => run(listId, apiUnclaimList), [run]);

  const isClaimedByMe = useCallback(
    (claimedByUserId: string | null | undefined) =>
      !!claimedByUserId && claimedByUserId === authState.value.profile?.id,
    [],
  );

  return {
    busyListId,
    claimError,
    clearClaimError,
    claimList,
    unclaimList,
    isClaimedByMe,
    canAdminRelease: isAdmin.value,
  };
}
