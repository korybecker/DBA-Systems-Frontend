/**
 * frontend/src/lib/marketingEmail.ts
 *
 * Pure helpers mirroring the backend marketing email subject rule
 * (backend/marketing/service.py `_offer_subject` / `_contract_subject_data`)
 * so the Marketing page's subject preview matches the email that is actually
 * sent.
 *
 * Agent-offer subject:
 *   one property     -> "Offer: 123 Test"
 *   two properties   -> "Offer: 123 Test & 246 Test W"
 *   three properties -> "Offer: 123 Test, 246 Test W, & 369 Test E"
 *   more than three  -> "Offers: n contracts"
 *
 * More than three properties is the truncation rule: the subject reports the
 * number of contract PDFs instead of an unreadable street list. A joint
 * contract covering two homes is one contract, not two.
 */

/** Street portion of a "Street, City, ST ZIP" address (before the first comma). */
export function streetFromAddress(address: string | null | undefined): string {
  if (!address) return '';
  return address.split(',')[0].trim();
}

export interface MarketingEmailDocument {
  is_current: boolean;
  lead_address: string | null;
  property_addresses?: string[] | null;
}

/** Every address covered by one contract (joint contracts cover several). */
export function documentAddresses(doc: MarketingEmailDocument): string[] {
  const many = (doc.property_addresses ?? []).map((a) => (a || '').trim()).filter(Boolean);
  if (many.length > 0) return many;
  const single = (doc.lead_address ?? '').trim();
  return single ? [single] : [];
}

export interface OfferSubjectCounts {
  /** Number of distinct properties across the current contracts. */
  propertyCount: number;
  /** Number of current contract PDFs (joint contracts count once). */
  contractCount: number;
}

/** Agent-offer subject from an ordered list of street addresses. */
export function offerSubject(streets: string[], counts?: OfferSubjectCounts): string {
  const cleaned = streets.map((s) => (s || '').trim()).filter(Boolean);
  const properties = counts?.propertyCount ?? cleaned.length;
  if (properties > 3 && counts) {
    const noun = counts.contractCount === 1 ? 'contract' : 'contracts';
    return `Offers: ${counts.contractCount} ${noun}`;
  }
  if (cleaned.length === 0) return 'Offer: Property';
  if (cleaned.length === 1) return `Offer: ${cleaned[0]}`;
  if (cleaned.length === 2) return `Offer: ${cleaned[0]} & ${cleaned[1]}`;
  return `Offer: ${cleaned.slice(0, -1).join(', ')}, & ${cleaned[cleaned.length - 1]}`;
}

/** The current documents' streets, de-duplicated and in order. */
export function contractStreets(docs: MarketingEmailDocument[]): string[] {
  const streets: string[] = [];
  for (const doc of docs) {
    if (!doc.is_current) continue;
    for (const address of documentAddresses(doc)) {
      const street = streetFromAddress(address);
      if (street && !streets.includes(street)) streets.push(street);
    }
  }
  return streets;
}

/** Distinct full addresses covered by the current contracts. */
export function contractPropertyCount(docs: MarketingEmailDocument[]): number {
  const seen = new Set<string>();
  for (const doc of docs) {
    if (!doc.is_current) continue;
    for (const address of documentAddresses(doc)) {
      const token = address.trim().toLowerCase();
      if (token) seen.add(token);
    }
  }
  return seen.size;
}

/** Number of current contract PDFs (the send attaches one per contract). */
export function contractCount(docs: MarketingEmailDocument[]): number {
  return docs.filter((doc) => doc.is_current).length;
}

/** Subject for an agent offer built from the entry's current documents. */
export function offerSubjectForDocuments(docs: MarketingEmailDocument[]): string {
  return offerSubject(contractStreets(docs), {
    propertyCount: contractPropertyCount(docs),
    contractCount: contractCount(docs),
  });
}
