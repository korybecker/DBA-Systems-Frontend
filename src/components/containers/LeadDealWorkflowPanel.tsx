/**
 * frontend/src/components/containers/LeadDealWorkflowPanel.tsx
 *
 * Resolves the canonical deal for a lead and renders the Phase 5D release /
 * departmental responsibility panel on Lead/Property Detail when a deal exists.
 * Deep links into a linked deal/task/handoff are validated against the resolved
 * deal so mismatched, deleted or revoked targets never render misleading
 * actions on this prospect-capable route. Revalidates on the bounded workspace
 * context success signal.
 */

import { useEffect, useRef, useState } from 'preact/hooks';
import { apiGetDealByLead } from '../../api/client';
import { useWorkspaceRevalidationTick } from '../../hooks/useWorkspaceRevalidation';
import { Alert } from '../ui';
import { DealWorkflowPanel } from '../presenters/DealWorkflowPanel';

interface LeadDealWorkflowPanelProps {
  leadId: string;
  onChanged?: () => void | Promise<void>;
  focusDealId?: string | null;
  focusTaskId?: string | null;
  focusHandoffId?: string | null;
}

export function LeadDealWorkflowPanel({
  leadId,
  onChanged,
  focusDealId = null,
  focusTaskId = null,
  focusHandoffId = null,
}: LeadDealWorkflowPanelProps) {
  const [dealId, setDealId] = useState<string | null>(null);
  const [resolved, setResolved] = useState(false);
  const [hidden, setHidden] = useState(false);
  const { scopeKey, tick } = useWorkspaceRevalidationTick();
  const requestSeqRef = useRef(0);
  const hasFocusTarget = Boolean(focusDealId || focusTaskId || focusHandoffId);

  useEffect(() => {
    const seq = ++requestSeqRef.current;
    const requestScope = scopeKey;
    setResolved(false);
    apiGetDealByLead(leadId)
      .then((res) => {
        if (seq !== requestSeqRef.current || requestScope !== scopeKey) return;
        setDealId(res?.deal?.deal_exists ? res.deal.deal_id : null);
        setHidden(false);
        setResolved(true);
      })
      .catch(() => {
        if (seq !== requestSeqRef.current || requestScope !== scopeKey) return;
        setDealId(null);
        setHidden(true);
        setResolved(true);
      });
    return () => {
      if (seq === requestSeqRef.current) requestSeqRef.current += 1;
    };
  }, [leadId, scopeKey, tick]);

  if (!resolved) return null;

  if (hasFocusTarget) {
    if (hidden || !dealId) {
      return (
        <Alert variant="warning">
          <span data-testid="lead-deal-unavailable">
            The linked deal context is unavailable or no longer exists for this lead.
          </span>
        </Alert>
      );
    }
    if (focusDealId && dealId !== focusDealId) {
      return (
        <Alert variant="warning">
          <span data-testid="lead-deal-context-mismatch">
            The linked deal does not match this lead's deal.
          </span>
        </Alert>
      );
    }
  }

  if (hidden || !dealId) return null;
  return (
    <DealWorkflowPanel
      dealId={dealId}
      onChanged={onChanged}
      focusTaskId={focusTaskId}
      focusHandoffId={focusHandoffId}
    />
  );
}
