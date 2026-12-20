/**
 * frontend/src/components/containers/DashboardContainer.tsx
 *
 * Dashboard container — wires useDashboard() to DashboardPresenter and the
 * manager/admin widgets (TeamLeaderboard + LiveCallMonitor) to their hooks.
 * All data fetching and state live in hooks/useDashboard.ts,
 * hooks/useTeamLeaderboard.ts, and hooks/useLiveCallMonitor.ts.
 */

import { DashboardPresenter } from '../presenters/DashboardPresenter';
import { RecentDocuments } from '../presenters/RecentDocuments';
import { TeamLeaderboard } from '../presenters/TeamLeaderboard';
import { LiveCallMonitor } from '../presenters/LiveCallMonitor';
import { useDashboard } from '../../hooks/useDashboard';
import { useRecentDocuments } from '../../hooks/useRecentDocuments';
import { useTeamLeaderboard } from '../../hooks/useTeamLeaderboard';
import { useLiveCallMonitor } from '../../hooks/useLiveCallMonitor';
import { canViewTeamMetrics } from '../../lib/auth';
import { useCallback } from 'preact/hooks';
import { useLocation } from 'wouter-preact';
import type { CalendarDayItem } from '../../lib/types';

export function DashboardContainer() {
  const [, navigate] = useLocation();
  const dashboard = useDashboard();
  const documents = useRecentDocuments(5);
  const team = useTeamLeaderboard();
  const monitor = useLiveCallMonitor();

  // Dashboard reminders open the relevant profile: buyers deep-link to the
  // Buyers page modal, agents to the Agents page modal, leads to LeadDetail.
  const handleViewDetails = useCallback(
    (event: CalendarDayItem) => {
      if (event.buyer_id != null) {
        navigate(`/buyers?buyer=${encodeURIComponent(event.buyer_id)}`);
      } else if (event.agent_id != null) {
        navigate(`/agents?agent=${encodeURIComponent(event.agent_id)}`);
      } else if (event.lead_id) {
        navigate(`/leads/${encodeURIComponent(event.lead_id)}`);
      }
    },
    [navigate],
  );

  return (
    <div class="space-y-6">
      <DashboardPresenter
        {...dashboard}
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
