/**
 * frontend/src/components/containers/MarketingContainer.tsx
 *
 * Marketing container — wires useMarketing() to MarketingPresenter.
 * All data fetching and state live in hooks/useMarketing.ts.
 */

import { MarketingPresenter } from '../presenters/MarketingPresenter';
import { useMarketing } from '../../hooks/useMarketing';

export function MarketingContainer() {
  const marketing = useMarketing();
  return <MarketingPresenter {...marketing} />;
}
