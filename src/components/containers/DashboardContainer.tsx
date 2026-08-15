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

export function DashboardContainer() {
  const dashboard = useDashboard();
  const documents = useRecentDocuments(5);
  const team = useTeamLeaderboard();
  const monitor = useLiveCallMonitor();

  return (
    <div class="space-y-6">
      <DashboardPresenter {...dashboard} rightColumnChildren={<RecentDocuments {...documents} />} />
      {canViewTeamMetrics.value && (
        <div class="grid gap-6 lg:grid-cols-2">
          <div class="min-w-0"><LiveCallMonitor {...monitor} /></div>
          <div class="min-w-0"><TeamLeaderboard {...team} /></div>
        </div>
      )}
    </div>
  );
}
