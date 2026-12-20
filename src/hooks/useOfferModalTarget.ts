/**
 * frontend/src/hooks/useOfferModalTarget.ts
 *
 * Derives the shared OfferModal prop-bag from a normalized "offer target"
 * entity. Extracted in PR 4 §8.4: the same six props (target id, dialer
 * source, and the four identity prefill fields) were duplicated verbatim at
 * pages/Agents.tsx, CalendarContainer.tsx, PowerDialerContainer.tsx and
 * LeadDetail.tsx. Each call site still supplies its own extra per-call props
 * (isOpen, onClose, onSuccess, agentId, canEditDocument, …) by spreading this
 * bundle and overriding.
 *
 * The entity is intentionally normalized by the caller (the four call sites
 * read different source shapes — Agent, CalendarDayItem, dialer queue entity,
 * Lead) so the shared derivation lives in exactly one place.
 */

import { useMemo } from 'preact/hooks';
import { usableAgentEmail } from '../lib/email';

/** Normalized offer target. All fields optional/nullable — a missing entity
 * yields the prospect-flow blanks that OfferModal treats as "nothing". */
export interface OfferModalTargetEntity {
  /** Target lead/agent id (`prospectOrLeadId`). */
  id?: string | null;
  /** 'agents' switches OfferModal into the agent-agreement flow. */
  source?: 'prospects' | 'agents';
  /** Seller/owner email prefill (`defaultEmail`). */
  email?: string | null;
  /** Seller/owner name prefill (`defaultSellerName`). */
  sellerName?: string | null;
  /** Listing-agent name prefill (`defaultAgentName`). */
  agentName?: string | null;
  /** Listing-agent email prefill (`defaultAgentEmail`). */
  agentEmail?: string | null;
}

/** The shared subset of OfferModal's props derived from the target entity. */
export interface OfferModalTargetProps {
  prospectOrLeadId: string | undefined;
  dialerSource: 'prospects' | 'agents';
  defaultEmail: string;
  defaultSellerName: string;
  defaultAgentName: string;
  defaultAgentEmail: string;
}

export function useOfferModalTarget(entity: OfferModalTargetEntity | null): OfferModalTargetProps {
  return useMemo(
    () => ({
      prospectOrLeadId: entity?.id ?? undefined,
      dialerSource: entity?.source ?? 'prospects',
      defaultEmail: usableAgentEmail(entity?.email) ?? '',
      defaultSellerName: entity?.sellerName ?? '',
      defaultAgentName: entity?.agentName ?? '',
      defaultAgentEmail: usableAgentEmail(entity?.agentEmail) ?? '',
    }),
    // Primitive deps: call sites build the entity literal inline each render.
    [
      entity?.id,
      entity?.source,
      entity?.email,
      entity?.sellerName,
      entity?.agentName,
      entity?.agentEmail,
    ],
  );
}
