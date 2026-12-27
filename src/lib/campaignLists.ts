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
import { AGENT_ACTIVE_DEALS_LIST_ID, BUYER_ACTIVE_DEALS_LIST_ID } from '../api/client';

/**
 * Synthetic route marker for the filtered/ad-hoc power dialer. It is not a
 * campaign list and is never persisted; campaign list ids are UUIDs or seeded
 * slugs, so `all` cannot collide. The dialer translates it into "no list_id +
 * page filters" and turns on the ad-hoc disposition rules.
 */
export const AD_HOC_DIALER_LIST_ID = 'all';

export const SYSTEM_AGENT_LISTS: Record<string, string> = {
  'agent-nurture-list': 'Nurture',
  // Legacy id preserved; label follows the relationship lifecycle vocabulary
  // (Phase 1). "Active Deals" is reserved for transaction opportunities.
  'agent-active-deals-list': 'Active Relationships',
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
export function isCustomAgentList(list: Pick<CampaignList, 'id' | 'is_directory'>): boolean {
  return !SYSTEM_AGENT_LIST_IDS.has(list.id) && !list.is_directory;
}

/** The agent campaign lists an operator may freely move agents between. */
export function customAgentLists(lists: CampaignList[]): CampaignList[] {
  return lists.filter(isCustomAgentList);
}

/**
 * Directory lists are AGENT lists operationally (claimable, dialable) but are
 * kept out of the confirmed Campaign Lists picker/section. They render in their
 * own Directory section and disappear when the backend auto-prunes the last
 * emptied list.
 */
export function directoryAgentLists(lists: CampaignList[]): CampaignList[] {
  return lists.filter((list) => Boolean(list.is_directory));
}

/**
 * True when an agent came from a directory import: either the importer's
 * phone_type='directory' marker (durable across list moves) or membership in
 * an is_directory campaign list. Mirrors AgentService._is_directory_agent so
 * the dialer and API agree on who may record a personal phone number.
 */
export function isDirectoryAgent(
  agent: {
    phone_type?: string | null;
    list_id?: string | null;
    acquisition_method?: string | null;
    is_directory_origin?: boolean;
  },
  lists: CampaignList[],
): boolean {
  // Durable original acquisition attribution survives phone promotion, list
  // moves, and repeat listing scrapes; legacy markers remain accepted.
  if (agent.is_directory_origin) return true;
  if (agent.acquisition_method === 'directory_scrape') return true;
  if ((agent.phone_type || '').toLowerCase() === 'directory') return true;
  if (!agent.list_id) return false;
  return lists.some((list) => list.id === agent.list_id && Boolean(list.is_directory));
}

/**
 * True when an agent currently has an Active relationship. In Phase 1 the
 * relationship status is authoritative; legacy list_id is accepted as a
 * compatibility signal for older payloads.
 */
export function isAgentInActiveDeals(agent: {
  connection_status?: string | null;
  relationship_status?: string | null;
  list_id?: string | null;
}): boolean {
  const status = agent.relationship_status ?? agent.connection_status;
  return status === 'Active' || status === 'Active Deals' || agent.list_id === AGENT_ACTIVE_DEALS_LIST_ID;
}

/**
 * True when a buyer currently has an Active relationship. Phase 1: the
 * relationship_status field is authoritative; legacy list_id compatibility.
 */
export function isBuyerInActiveDeals(buyer: {
  relationship_status?: string | null;
  list_id?: string | null;
}): boolean {
  if (buyer.relationship_status) {
    return buyer.relationship_status === 'Active' || buyer.relationship_status === 'Active Deals';
  }
  return buyer.list_id === BUYER_ACTIVE_DEALS_LIST_ID;
}

// ── Buyer dialer lists (migration 073) ──────────────────────────────────
// Mirrors backend/db/system_lists.py's BUYER entries. These are seeded
// system infrastructure with fixed sidebar shortcuts; operator-created
// BUYER lists are the custom lists.
export const SYSTEM_BUYER_LISTS: Record<string, string> = {
  'buyer-active-deals-list': 'Active Relationships',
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
