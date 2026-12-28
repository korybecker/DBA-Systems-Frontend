/**
 * frontend/src/components/common/ListClaimControls.tsx
 *
 * Inline claim status dot + action for one campaign list in the
 * Prospects/Agents sidebars. Designed to render INSIDE the list's menu
 * button, beside the list name:
 *   - hollow green dot = Unclaimed (+ Claim button when allowed)
 *   - solid green dot  = Claimed by You (+ Unclaim button)
 *   - solid red dot    = Claimed by <name> (+ Admin Release button, ADMIN only)
 *
 * The action is a <span role="button"> rather than a <button> because the
 * control lives inside the list-selection <button> and nested buttons are
 * invalid HTML.
 */

import type { CampaignList } from '../../api/client';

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
  /** Phase 3: allocation retires list claiming; callers hide controls. */
  hidden?: boolean;
}

export function ListClaimControls({
  list,
  busyListId,
  canClaimHere,
  canAdminRelease,
  isClaimedByMe,
  onClaimList,
  onUnclaimList,
  hidden = false,
}: ListClaimControlsProps) {
  if (hidden) return null;
  const isBusy = busyListId === list.id;
  const claimedBy = list.claimed_by_user_id ?? null;
  const mine = isClaimedByMe(claimedBy);

  // Stop the surrounding list-selection button from firing when callers
  // interact with the claim controls.
  const stop = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const dot = !claimedBy ? (
    <span
      class="inline-block h-2.5 w-2.5 rounded-full border-2 border-success flex-shrink-0"
      title="Unclaimed"
      data-testid={`claim-status-${list.id}`}
    />
  ) : mine ? (
    <span
      class="inline-block h-2.5 w-2.5 rounded-full bg-success flex-shrink-0"
      title="Claimed by you"
      data-testid={`claim-status-${list.id}`}
    />
  ) : (
    <span
      class="inline-block h-2.5 w-2.5 rounded-full bg-error flex-shrink-0"
      title={`Claimed by ${list.claimed_by_name || 'another caller'}`}
      data-testid={`claim-status-${list.id}`}
    />
  );

  const renderAction = (
    label: string,
    variantClass: string,
    testId: string,
    handler: () => void,
  ) => (
    <span
      role="button"
      tabIndex={0}
      class={`btn ${variantClass} btn-xs`}
      data-testid={testId}
      onClick={handler}
      onKeyDown={(e: KeyboardEvent) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handler();
        }
      }}
    >
      {label}
    </span>
  );

  let action = null;
  if (isBusy) {
    action = <span class="loading loading-spinner loading-xs"></span>;
  } else if (!claimedBy && canClaimHere) {
    action = renderAction('Claim', 'btn-ghost btn-outline', `claim-list-${list.id}`, () =>
      onClaimList(list.id),
    );
  } else if (claimedBy && mine) {
    action = renderAction('Unclaim', 'btn-ghost btn-outline', `unclaim-list-${list.id}`, () =>
      onUnclaimList(list.id),
    );
  } else if (claimedBy && !mine && canAdminRelease) {
    action = renderAction('Release', 'btn-error btn-outline', `admin-release-list-${list.id}`, () =>
      onUnclaimList(list.id),
    );
  }

  return (
    <span class="ml-auto flex items-center gap-1.5 flex-shrink-0" onClick={stop}>
      {dot}
      {action}
    </span>
  );
}
