/**
 * frontend/src/components/containers/DealsContainer.tsx
 *
 * Wires useDeals() to DealsPresenter. All data loading, mutations and errors
 * live in the hook; the presenter renders the practical deal workflow.
 */

import { DealsPresenter } from '../presenters/DealsPresenter';
import { useDeals } from '../../hooks/useDeals';

export function DealsContainer() {
  const deals = useDeals();
  return <DealsPresenter {...deals} />;
}
