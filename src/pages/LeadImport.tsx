/**
 * pages/LeadImport.tsx
 *
 * Off-Market CSV bulk import page.
 * Pure wiring — file parsing, state management, and API calls live in
 * hooks/useLeadImport.ts (parsing itself in lib/csv.ts).
 * Renders via LeadImportPresenter.
 *
 * `?mode=buyers` is the Buyers-page entry point: it locks the import to a
 * buyer list and defaults the source to Propwire Buyer. The generic `/import`
 * page keeps the seller/prospect flow (and the manual buyer-list toggle).
 */

import { LeadImportPresenter } from '../components/presenters/LeadImportPresenter';
import { useLeadImport } from '../hooks/useLeadImport';

function isBuyerImportMode(): boolean {
  const mode = (new URLSearchParams(window.location.search).get('mode') || '').toLowerCase();
  return mode === 'buyers' || mode === 'buyer';
}

export function LeadImport() {
  const leadImport = useLeadImport({ buyerMode: isBuyerImportMode() });
  return <LeadImportPresenter {...leadImport} />;
}
