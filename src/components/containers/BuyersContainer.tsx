/**
 * frontend/src/components/containers/BuyersContainer.tsx
 *
 * Buyers container — wires useBuyers() to BuyersPresenter and supplies the
 * admin + buyer-scope flags: buyer relationship-field editing is available to
 * any buyer-scoped operator, while buyer CRUD, list deletion, markets editing
 * and batch text stay admin-only. All data fetching and state live in
 * hooks/useBuyers.ts.
 */

import { BuyersPresenter } from '../presenters/BuyersPresenter';
import { ContactTimelineContainer } from './ContactTimelineContainer';
import { useBuyers } from '../../hooks/useBuyers';
import { useOrgOperators } from '../../hooks/useOrgOperators';
import { authState, canAccessBuyers, isAdmin } from '../../lib/auth';

export function BuyersContainer() {
  const admin = isAdmin.value;
  const profile = authState.value.profile;
  const canPrepareMarketing = admin || Boolean(profile?.can_prepare_buyer_marketing);
  const canApproveMarketing = admin || Boolean(profile?.can_approve_buyer_marketing);
  const buyers = useBuyers(admin || canPrepareMarketing || canApproveMarketing);
  const { operators } = useOrgOperators();
  return (
    <BuyersPresenter
      {...buyers}
      isAdmin={admin}
      canPrepareMarketing={canPrepareMarketing}
      canApproveMarketing={canApproveMarketing}
      canEditProfile={canAccessBuyers.value}
      orgOperators={operators}
      currentOperatorId={authState.value.profile?.id ?? null}
      renderTimeline={(buyerId) => (
        <ContactTimelineContainer contactType="buyer" contactId={buyerId} />
      )}
    />
  );
}
