/**
 * frontend/src/components/containers/BuyersContainer.tsx
 *
 * Buyers container — wires useBuyers() to BuyersPresenter and supplies the
 * admin flag (buyer CRUD, list deletion, and batch text stay admin-only while
 * the dialer page itself is prospect-scoped). All data fetching and state
 * live in hooks/useBuyers.ts.
 */

import { BuyersPresenter } from '../presenters/BuyersPresenter';
import { useBuyers } from '../../hooks/useBuyers';
import { isAdmin } from '../../lib/auth';

export function BuyersContainer() {
  const admin = isAdmin.value;
  const buyers = useBuyers(admin);
  return <BuyersPresenter {...buyers} isAdmin={admin} />;
}
