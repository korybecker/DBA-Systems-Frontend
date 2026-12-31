/**
 * frontend/src/components/containers/OperationalHomeContainer.tsx
 *
 * Wires the Phase 5E.3 operational Home hook to its presenter. Home Refresh
 * revalidates the canonical workspace context as well as the authorized daily
 * card data so live capability/responsibility/task-only changes are picked up.
 */

import { useCallback } from 'preact/hooks';
import { useLocation } from 'wouter-preact';
import type { WorkspaceContextResponse } from '../../api/client';
import { operatorDisplayName } from '../../lib/auth';
import type { CalendarDayItem } from '../../lib/types';
import { useOperationalHome } from '../../hooks/useOperationalHome';
import { useWorkspaceContext } from '../../hooks/useWorkspaceContext';
import { OperationalHomePresenter } from '../presenters/OperationalHomePresenter';

export function OperationalHomeContainer({ context }: { context: WorkspaceContextResponse }) {
  const [, navigate] = useLocation();
  const home = useOperationalHome(context);
  const workspaceState = useWorkspaceContext();

  const handleRefresh = useCallback(() => {
    void workspaceState.revalidate({ force: true });
    home.refresh();
  }, [workspaceState, home]);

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
      commitmentSummary={home.commitmentSummary}
      commitmentSummaryLoading={home.commitmentSummaryLoading}
      commitmentSummaryError={home.commitmentSummaryError}
      calendarLoading={home.calendarLoading}
      calendarError={home.calendarError}
      recentLeads={home.recentLeads}
      leadsLoading={home.leadsLoading}
      leadsError={home.leadsError}
      onRefresh={handleRefresh}
      onViewDetails={handleViewDetails}
    />
  );
}
