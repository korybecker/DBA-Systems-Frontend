/**
 * frontend/src/pages/Analytics.tsx
 *
 * Phase 4 Performance & Analytics page. Replaces the legacy org-wide-only
 * Analytics page with the canonical role-scoped PerformanceContainer while
 * keeping the /analytics route stable.
 */

import { PerformanceContainer } from '../components/containers/PerformanceContainer';

export function Analytics() {
  return <PerformanceContainer />;
}
