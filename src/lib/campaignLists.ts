/**
 * frontend/src/lib/campaignLists.ts
 *
 * Canonical agent campaign-list vocabulary shared by the Agents page sidebar,
 * the agent details modal, and the power dialer.
 *
 * SYSTEM_AGENT_LISTS mirrors backend/db/system_lists.py's AGENT entries:
 * these are seeded shared infrastructure and are never offered as custom
 * lists (they have their own fixed sidebar shortcuts). Keep the IDs in sync
 * with the backend registry — the Agents page previously inlined this filter
 * in two places.
 */

import type { CampaignList } from '../api/client';

export const SYSTEM_AGENT_LISTS: Record<string, string> = {
  'agent-nurture-list': 'Nurture',
  'agent-active-deals-list': 'Active Deals',
  'agent-no-answer-list': 'No Answer',
  'agent-texted-back-list': 'Texted Back',
  'agent-callbacks-list': 'Callbacks',
  'agent-call-again-list': 'Call Again',
  'agent-facebook-list': 'Facebook',
  'agent-referral-list': 'Referral',
  'agent-website-list': 'Website',
};

export const SYSTEM_AGENT_LIST_IDS: ReadonlySet<string> = new Set(
  Object.keys(SYSTEM_AGENT_LISTS),
);

/** True for an operator-created list (not seeded system infrastructure). */
export function isCustomAgentList(list: Pick<CampaignList, 'id'>): boolean {
  return !SYSTEM_AGENT_LIST_IDS.has(list.id);
}

/** The agent campaign lists an operator may freely move agents between. */
export function customAgentLists(lists: CampaignList[]): CampaignList[] {
  return lists.filter(isCustomAgentList);
}

// ── Buyer dialer lists (migration 073) ──────────────────────────────────
// Mirrors backend/db/system_lists.py's BUYER entries. These are seeded
// system infrastructure with fixed sidebar shortcuts; operator-created
// BUYER lists are the custom lists.
export const SYSTEM_BUYER_LISTS: Record<string, string> = {
  'buyer-active-deals-list': 'Active Deals',
  'buyer-nurture-list': 'Nurture',
  'buyer-no-answer-list': 'No Answer',
  'buyer-call-again-list': 'Call Again',
  'buyer-texted-back-list': 'Texted Back',
  'buyer-callbacks-list': 'Callbacks',
};

export const SYSTEM_BUYER_LIST_IDS: ReadonlySet<string> = new Set(
  Object.keys(SYSTEM_BUYER_LISTS),
);

/** True for an operator-created buyer list (not seeded infrastructure). */
export function isCustomBuyerList(list: Pick<CampaignList, 'id'>): boolean {
  return !SYSTEM_BUYER_LIST_IDS.has(list.id);
}

export function customBuyerLists(lists: CampaignList[]): CampaignList[] {
  return lists.filter(isCustomBuyerList);
}
