/**
 * frontend/src/components/common/ListClaimControls.tsx
 *
 * Claim status badge + action button for one campaign list in the
 * Prospects/Agents sidebars. Renders:
 *   - "Unclaimed" badge + 📌 Claim List button
 *   - "Claimed by You" badge + Unclaim button
 *   - "Claimed by <name>" badge + Admin Release button (ADMIN only)
 */

import type { CampaignList } from '../../api/client';
import { Badge, Button } from '../ui';

export interface ListClaimControlsProps {
  list: CampaignList;
  busyListId: string | null;
  /** Whether the signed-in operator's scopes allow claiming this list type. */
  canClaimHere: boolean;
  /** ADMINs may force-release lists claimed by other callers. */
  canAdminRelease: boolean;
  isClaimedByMe: (claimedByUserId: string | null | undefined) => boolean;
  onClaimList: (listId: string) => void;
  onUnclaimList: (listId: string) => void;
}

export function ListClaimControls({
  list,
  busyListId,
  canClaimHere,
  canAdminRelease,
  isClaimedByMe,
  onClaimList,
  onUnclaimList,
}: ListClaimControlsProps) {
  const isBusy = busyListId === list.id;
  const claimedBy = list.claimed_by_user_id ?? null;
  const mine = isClaimedByMe(claimedBy);

  // Stop the surrounding list-selection button from firing when callers
  // interact with the claim controls.
  const stop = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
  };

  if (!claimedBy) {
    return (
      <span class="flex items-center gap-2 px-2 pb-2" onClick={stop}>
        <Badge variant="ghost" size="sm">Unclaimed</Badge>
        {canClaimHere && (
          <Button
            variant="ghost"
            size="xs"
            outline
            loading={isBusy}
            onClick={() => onClaimList(list.id)}
            testId={`claim-list-${list.id}`}
          >
            📌 Claim List
          </Button>
        )}
      </span>
    );
  }

  if (mine) {
    return (
      <span class="flex items-center gap-2 px-2 pb-2" onClick={stop}>
        <Badge variant="success" size="sm">Claimed by You</Badge>
        <Button
          variant="ghost"
          size="xs"
          outline
          loading={isBusy}
          onClick={() => onUnclaimList(list.id)}
          testId={`unclaim-list-${list.id}`}
        >
          Unclaim
        </Button>
      </span>
    );
  }

  return (
    <span class="flex items-center gap-2 px-2 pb-2" onClick={stop}>
      <Badge variant="warning" size="sm">
        Claimed by {list.claimed_by_name || 'another caller'}
      </Badge>
      {canAdminRelease && (
        <Button
          variant="error"
          size="xs"
          outline
          loading={isBusy}
          onClick={() => onUnclaimList(list.id)}
          testId={`admin-release-list-${list.id}`}
        >
          Admin Release
        </Button>
      )}
    </span>
  );
}
