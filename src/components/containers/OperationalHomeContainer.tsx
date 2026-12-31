/**
 * frontend/src/components/containers/OperationalHomeContainer.tsx
 *
 * Wires the Phase 5E operational Home hook to its presenter. Used by
 * DashboardContainer when the canonical workspace context is enabled.
 */

import { useCallback } from 'preact/hooks';
import { useLocation } from 'wouter-preact';
import type { WorkspaceContextResponse } from '../../api/client';
import { operatorDisplayName } from '../../lib/auth';
import type { CalendarDayItem } from '../../lib/types';
import { useOperationalHome } from '../../hooks/useOperationalHome';
import { OperationalHomePresenter } from '../presenters/OperationalHomePresenter';

export function OperationalHomeContainer({ context }: { context: WorkspaceContextResponse }) {
  const [, navigate] = useLocation();
  const home = useOperationalHome(context);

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
    <OperationalHomePresenter
      context={context}
      displayName={operatorDisplayName.value}
      todaysFollowUps={home.todaysFollowUps}
      calendarLoading={home.calendarLoading}
      calendarError={home.calendarError}
      commitmentSummary={home.commitmentSummary}
      commitmentLoading={home.commitmentLoading}
      commitmentError={home.commitmentError}
      recentLeads={home.recentLeads}
      leadsLoading={home.leadsLoading}
      leadsError={home.leadsError}
      onRefresh={home.refresh}
      onViewDetails={handleViewDetails}
    />
  );
}
