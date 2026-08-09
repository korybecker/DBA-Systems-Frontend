/**
 * frontend/src/components/containers/DashboardContainer.tsx
 *
 * Dashboard container — wires useDashboard() to DashboardPresenter.
 * All data fetching and state live in hooks/useDashboard.ts.
 */

import { DashboardPresenter } from '../presenters/DashboardPresenter';
import { useDashboard } from '../../hooks/useDashboard';

export function DashboardContainer() {
  const dashboard = useDashboard();
  return <DashboardPresenter {...dashboard} />;
}
