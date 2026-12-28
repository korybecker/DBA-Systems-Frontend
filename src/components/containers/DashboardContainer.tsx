/**
 * frontend/src/components/containers/DashboardContainer.tsx
 *
 * Phase 4 dashboard container — wires the scoped canonical performance
 * snapshot (useDashboardSnapshot) to DashboardPerformancePresenter, plus
 * recent documents and the manager/admin live-call monitor. Legacy static
 * target widgets and the universal team leaderboard are replaced by the
 * role-aware Performance page.
 */

import { DashboardPerformancePresenter } from '../presenters/DashboardPerformancePresenter';
import { RecentDocuments } from '../presenters/RecentDocuments';
import { LiveCallMonitor } from '../presenters/LiveCallMonitor';
import { useDashboardSnapshot } from '../../hooks/useDashboardSnapshot';
import { useRecentDocuments } from '../../hooks/useRecentDocuments';
import { useLiveCallMonitor } from '../../hooks/useLiveCallMonitor';
import { canViewTeamMetrics } from '../../lib/auth';
import { useCallback } from 'preact/hooks';
import { useLocation } from 'wouter-preact';
import type { CalendarDayItem } from '../../lib/types';

export function DashboardContainer() {
  const [, navigate] = useLocation();
  const snapshot = useDashboardSnapshot();
  const documents = useRecentDocuments(5);
  const monitor = useLiveCallMonitor();

  const handleViewDetails = useCallback((event: CalendarDayItem) => {
    if (event.buyer_id != null) {
      navigate(`/buyers?buyer=${encodeURIComponent(event.buyer_id)}`);
    } else if (event.agent_id != null) {
      navigate(`/agents?agent=${encodeURIComponent(event.agent_id)}`);
    } else if (event.lead_id) {
      navigate(`/leads/${encodeURIComponent(event.lead_id)}`);
    }
  }, [navigate]);

  return (
    <div class="space-y-6">
      <DashboardPerformancePresenter
        {...snapshot}
        onViewDetails={handleViewDetails}
        rightColumnChildren={<RecentDocuments {...documents} />}
      />
      {canViewTeamMetrics.value && (
        <div class="min-w-0"><LiveCallMonitor {...monitor} /></div>
      )}
    </div>
  );
}
