/**
 * frontend/src/components/containers/AnalyticsContainer.tsx
 *
 * Analytics container — wires useAnalytics() to AnalyticsPresenter.
 * All data fetching and state live in hooks/useAnalytics.ts.
 */

import { AnalyticsPresenter } from '../presenters/AnalyticsPresenter';
import { useAnalytics } from '../../hooks/useAnalytics';

export function AnalyticsContainer() {
  const analytics = useAnalytics();
  return <AnalyticsPresenter {...analytics} />;
}
