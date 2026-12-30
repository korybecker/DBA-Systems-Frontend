/**
 * frontend/src/components/containers/LeadDealWorkflowPanel.tsx
 *
 * Resolves the canonical deal for a lead and renders the Phase 5D release /
 * departmental responsibility panel on Lead/Property Detail when a deal exists.
 */

import { useEffect, useState } from 'preact/hooks';
import { apiGetDealByLead } from '../../api/client';
import { DealWorkflowPanel } from '../presenters/DealWorkflowPanel';

interface LeadDealWorkflowPanelProps {
  leadId: string;
  onChanged?: () => void | Promise<void>;
}

export function LeadDealWorkflowPanel({ leadId, onChanged }: LeadDealWorkflowPanelProps) {
  const [dealId, setDealId] = useState<string | null>(null);
  const [resolved, setResolved] = useState(false);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    let active = true;
    setResolved(false);
    apiGetDealByLead(leadId)
      .then((res) => {
        if (!active) return;
        setDealId(res?.deal?.deal_exists ? res.deal.deal_id : null);
        setResolved(true);
      })
      .catch(() => {
        if (!active) return;
        setDealId(null);
        setHidden(true);
      });
    return () => { active = false; };
  }, [leadId]);

  if (hidden || !resolved || !dealId) return null;
  return <DealWorkflowPanel dealId={dealId} onChanged={onChanged} />;
}
