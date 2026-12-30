/**
 * frontend/src/components/containers/DashboardContainer.tsx
 *
 * Dashboard container with Phase 4 feature-flag compatibility. When Phase 4
 * is disabled or the config check fails, renders the legacy Dashboard so
 * existing workflows remain usable. Enabled renders the canonical scoped
 * performance snapshot while calendar reminders/recent activity load
 * independently of analytics requests.
 */

import { DashboardPerformancePresenter } from '../presenters/DashboardPerformancePresenter';
import { RecentDocuments } from '../presenters/RecentDocuments';
import { LiveCallMonitor } from '../presenters/LiveCallMonitor';
import { LegacyDashboardContainer } from './LegacyDashboardContainer';
import { useDashboardSnapshot } from '../../hooks/useDashboardSnapshot';
import { useRecentDocuments } from '../../hooks/useRecentDocuments';
import { useLiveCallMonitor } from '../../hooks/useLiveCallMonitor';
import { usePhase4Config } from '../../hooks/usePhase4Config';
import { useCommitmentSummary } from '../../hooks/useCommitmentSummary';
import { canViewTeamMetrics } from '../../lib/auth';
import { useCallback } from 'preact/hooks';
import { useLocation } from 'wouter-preact';
import type { CalendarDayItem } from '../../lib/types';

function Phase4DashboardContainer() {
  const [, navigate] = useLocation();
  const snapshot = useDashboardSnapshot();
  const commitments = useCommitmentSummary();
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
        commitmentSummary={commitments.summary}
        commitmentSummaryLoading={commitments.isLoading}
        commitmentSummaryError={commitments.error}
        onViewDetails={handleViewDetails}
        rightColumnChildren={<RecentDocuments {...documents} />}
      />
      {canViewTeamMetrics.value && (
        <div class="min-w-0"><LiveCallMonitor {...monitor} /></div>
      )}
    </div>
  );
}

export function DashboardContainer() {
  const config = usePhase4Config();
  if (!config.loaded) {
    // Legacy dashboard is safe to render while availability resolves; it does
    // not call Phase 4 endpoints.
    return <LegacyDashboardContainer />;
  }
  return config.enabled ? <Phase4DashboardContainer /> : <LegacyDashboardContainer />;
}
