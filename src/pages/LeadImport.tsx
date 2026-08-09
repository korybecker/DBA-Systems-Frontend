/**
 * pages/LeadImport.tsx
 *
 * Off-Market CSV bulk import page.
 * Pure wiring — file parsing, state management, and API calls live in
 * hooks/useLeadImport.ts (parsing itself in lib/csv.ts).
 * Renders via LeadImportPresenter.
 */

import { LeadImportPresenter } from '../components/presenters/LeadImportPresenter';
import { useLeadImport } from '../hooks/useLeadImport';

export function LeadImport() {
  const leadImport = useLeadImport();
  return <LeadImportPresenter {...leadImport} />;
}
