/**
 * frontend/src/pages/Analytics.tsx
 *
 * Analytics route with Phase 4 compatibility: canonical Performance page when
 * enabled, legacy Analytics page when disabled/rollback.
 */

import { LoadingBlock } from '../components/ui';
import { PerformanceContainer } from '../components/containers/PerformanceContainer';
import { AnalyticsContainer } from '../components/containers/AnalyticsContainer';
import { usePhase4Config } from '../hooks/usePhase4Config';

export function Analytics() {
  const config = usePhase4Config();
  if (!config.loaded) return <LoadingBlock />;
  return config.enabled ? <PerformanceContainer /> : <AnalyticsContainer />;
}
