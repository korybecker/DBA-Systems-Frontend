/**
 * frontend/src/lib/geography.ts
 *
 * Shared US state list and buyer-market provenance labels (Task 0.4).
 * Mirrors backend markets/geography.py MARKET_PROVENANCE_* vocabulary.
 */

export const US_STATES = [
  'AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'FL', 'GA',
  'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY', 'LA', 'ME', 'MD',
  'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH', 'NJ',
  'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'RI', 'SC',
  'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY',
];

export const MARKET_PROVENANCE_LABELS: Record<string, string> = {
  manual_confirmation: 'Manual confirmation',
  buyer_self_registration: 'Buyer self-registration',
  campaign_import: 'Campaign import',
  historical_transaction: 'Historical transaction',
  legacy_inference: 'Legacy — needs review',
};

export function marketProvenanceLabel(provenance?: string | null): string {
  if (!provenance) return 'Manual confirmation';
  return MARKET_PROVENANCE_LABELS[provenance] ?? provenance;
}

export function isLegacyMarketProvenance(provenance?: string | null): boolean {
  return provenance === 'legacy_inference';
}
