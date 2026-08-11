/**
 * frontend/src/components/containers/BillingContainer.tsx
 *
 * Billing container — wires useBilling() to BillingPresenter.
 * All data fetching and state live in hooks/useBilling.ts.
 */

import { BillingPresenter } from '../presenters/BillingPresenter';
import { useBilling } from '../../hooks/useBilling';

export function BillingContainer() {
  const billing = useBilling();
  return <BillingPresenter {...billing} />;
}
