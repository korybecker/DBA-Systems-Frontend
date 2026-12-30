/**
 * frontend/src/components/containers/LegacyDashboardContainer.tsx
 *
 * Pre-Phase-4 Dashboard container preserved for Phase 4-disabled
 * compatibility and rollback. Reuses existing hooks/presenters unchanged.
 */

import { DashboardPresenter } from '../presenters/DashboardPresenter';
import { RecentDocuments } from '../presenters/RecentDocuments';
import { TeamLeaderboard } from '../presenters/TeamLeaderboard';
import { LiveCallMonitor } from '../presenters/LiveCallMonitor';
import { useDashboard } from '../../hooks/useDashboard';
import { useRecentDocuments } from '../../hooks/useRecentDocuments';
import { useTeamLeaderboard } from '../../hooks/useTeamLeaderboard';
import { useLiveCallMonitor } from '../../hooks/useLiveCallMonitor';
import { useCommitmentSummary } from '../../hooks/useCommitmentSummary';
import { canViewTeamMetrics } from '../../lib/auth';
import { useCallback } from 'preact/hooks';
import { useLocation } from 'wouter-preact';
import type { CalendarDayItem } from '../../lib/types';

export function LegacyDashboardContainer() {
  const [, navigate] = useLocation();
  const dashboard = useDashboard();
  const commitments = useCommitmentSummary();
  const documents = useRecentDocuments(5);
  const team = useTeamLeaderboard();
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
      <DashboardPresenter
        {...dashboard}
        commitmentSummary={commitments.summary}
        commitmentSummaryLoading={commitments.isLoading}
        commitmentSummaryError={commitments.error}
        onViewDetails={handleViewDetails}
        rightColumnChildren={<RecentDocuments {...documents} />}
      />
      {canViewTeamMetrics.value && (
        <div class="grid gap-6 lg:grid-cols-2">
          <div class="min-w-0"><LiveCallMonitor {...monitor} /></div>
          <div class="min-w-0"><TeamLeaderboard {...team} /></div>
        </div>
      )}
    </div>
  );
}
