/**
 * frontend/src/components/containers/PerformanceContainer.tsx
 *
 * Wires usePerformance() (state, scoped API, drilldowns, settings) to the
 * pure PerformancePresenter. Role-aware tabs are determined from the hydrated
 * auth profile.
 */

import { PerformancePresenter } from '../presenters/PerformancePresenter';
import { usePerformance } from '../../hooks/usePerformance';

export function PerformanceContainer() {
  const performance = usePerformance();
  return (
    <PerformancePresenter
      {...performance}
      saveSettings={performance.saveSettings}
    />
  );
}
