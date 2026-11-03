/**
 * frontend/src/pages/Buyers.tsx
 *
 * ADMIN-only Buyers page (/admin/buyers): buyer management (manual add,
 * edit, soft-delete), the public signup intake, and the buyer blast approval
 * queue (approve/cancel/requeue). Thin route entry — delegates to
 * BuyersContainer.
 */

import { BuyersContainer } from '../components/containers/BuyersContainer';

export function Buyers() {
  return <BuyersContainer />;
}
