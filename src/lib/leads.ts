/**
 * frontend/src/lib/leads.ts
 *
 * Lead display helpers shared by the pipeline surfaces (board, list, detail).
 *
 * The Meta Lead Ads Instant Form runs under Meta's housing special ad category,
 * which forbids asking for a street address, so ingest creates the lead with
 * the ADDRESS_FALLBACK sentinel and only name + phone. The seller completes the
 * property address later on the website cash-offer form, which merges the real
 * address onto the same lead. Until that happens every Meta lead shares the
 * identical sentinel address, so the pipeline titles them by owner name
 * instead. The check is on the sentinel value alone: once a real address is
 * merged in, the comparison fails and the address renders again.
 *
 * ADDRESS_FALLBACK mirrors backend core/models.py (and facebook_leads.schemas).
 */

export const ADDRESS_FALLBACK = '[Address Pending - Meta Lead]';

interface LeadIdentity {
  address: string;
  owner_name?: string | null;
}

/**
 * The value to render as a lead's title.
 *
 * Meta-ad leads still awaiting their website-submitted property address render
 * the owner name instead of the shared sentinel; everything else (and Meta
 * leads once the address is filled in) renders the address.
 */
export function leadDisplayTitle(lead: LeadIdentity): string {
  if (lead.address === ADDRESS_FALLBACK && lead.owner_name) {
    return lead.owner_name;
  }
  return lead.address;
}
