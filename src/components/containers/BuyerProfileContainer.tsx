/**
 * frontend/src/components/containers/BuyerProfileContainer.tsx
 *
 * Wires hooks/useBuyerProfile to BuyerProfilePresenter for the dedicated buyer
 * profile page (/buyers/:id, Task 1.1).
 */

import { useBuyerProfile } from '../../hooks/useBuyerProfile';
import { useOrgOperators } from '../../hooks/useOrgOperators';
import { authState } from '../../lib/auth';
import { BuyerProfilePresenter } from '../presenters/BuyerProfilePresenter';
import { ContactTimelineContainer } from './ContactTimelineContainer';

export interface BuyerProfileContainerProps {
  buyerId: string;
}

export function BuyerProfileContainer({ buyerId }: BuyerProfileContainerProps) {
  const profile = useBuyerProfile(buyerId);
  const { operators } = useOrgOperators();
  return (
    <BuyerProfilePresenter
      {...profile}
      orgOperators={operators}
      currentOperatorId={authState.value.profile?.id ?? null}
      timeline={<ContactTimelineContainer contactType="buyer" contactId={buyerId} />}
    />
  );
}
