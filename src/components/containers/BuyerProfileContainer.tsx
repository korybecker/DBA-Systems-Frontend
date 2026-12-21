/**
 * frontend/src/components/containers/BuyerProfileContainer.tsx
 *
 * Wires hooks/useBuyerProfile to BuyerProfilePresenter for the dedicated buyer
 * profile page (/buyers/:id, Task 1.1).
 */

import { useBuyerProfile } from '../../hooks/useBuyerProfile';
import { BuyerProfilePresenter } from '../presenters/BuyerProfilePresenter';

export interface BuyerProfileContainerProps {
  buyerId: string;
}

export function BuyerProfileContainer({ buyerId }: BuyerProfileContainerProps) {
  const profile = useBuyerProfile(buyerId);
  return <BuyerProfilePresenter {...profile} />;
}
