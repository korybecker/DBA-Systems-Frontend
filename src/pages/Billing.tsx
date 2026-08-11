/**
 * frontend/src/pages/Billing.tsx
 *
 * ADMIN-only Billing & Infrastructure Expenses page (/admin/billing).
 * Thin route entry — delegates to BillingContainer.
 */

import { BillingContainer } from '../components/containers/BillingContainer';

export function Billing() {
  return <BillingContainer />;
}
