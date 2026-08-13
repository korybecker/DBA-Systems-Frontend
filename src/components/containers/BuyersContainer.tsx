/**
 * frontend/src/components/containers/BuyersContainer.tsx
 *
 * Buyers container — wires useBuyers() to BuyersPresenter.
 * All data fetching and state live in hooks/useBuyers.ts.
 */

import { BuyersPresenter } from '../presenters/BuyersPresenter';
import { useBuyers } from '../../hooks/useBuyers';

export function BuyersContainer() {
  const buyers = useBuyers();
  return <BuyersPresenter {...buyers} />;
}
