/**
 * frontend/src/lib/marketingEmail.ts
 *
 * Pure helpers mirroring the backend marketing email subject rule
 * (backend/marketing/service.py `_street_of` / `_offer_subject`) so the
 * Marketing page's subject preview matches the email that is actually sent.
 *
 * Agent-offer subject lists the subject property streets (city/state/zip
 * stripped):
 *   one  -> "Offer: 123 Test"
 *   two  -> "Offer: 123 Test & 246 Test W"
 *   three+ -> "Offer: 123 Test, 246 Test W, & 369 Test E"
 */

/** Street portion of a "Street, City, ST ZIP" address (before the first comma). */
export function streetFromAddress(address: string | null | undefined): string {
  if (!address) return '';
  return address.split(',')[0].trim();
}

/** Agent-offer subject from an ordered list of street addresses. */
export function offerSubject(streets: string[]): string {
  const cleaned = streets.map((s) => (s || '').trim()).filter(Boolean);
  if (cleaned.length === 0) return 'Offer: Property';
  if (cleaned.length === 1) return `Offer: ${cleaned[0]}`;
  if (cleaned.length === 2) return `Offer: ${cleaned[0]} & ${cleaned[1]}`;
  return `Offer: ${cleaned.slice(0, -1).join(', ')}, & ${cleaned[cleaned.length - 1]}`;
}

/** The current documents' streets, de-duplicated and in order. */
export function contractStreets(
  docs: { is_current: boolean; lead_address: string | null }[],
): string[] {
  const streets: string[] = [];
  for (const doc of docs) {
    if (!doc.is_current) continue;
    const street = streetFromAddress(doc.lead_address);
    if (street && !streets.includes(street)) streets.push(street);
  }
  return streets;
}
