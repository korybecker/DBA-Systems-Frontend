/**
 * frontend/src/pages/Buyers.tsx
 *
 * Buyers dialer page (/buyers, prospect-scoped). Buyer queues and power
 * dialing live here; Blast History (the buyer blast approval queue) is a page
 * tab. /admin/buyers redirects here for existing bookmarks. Thin route entry —
 * delegates to BuyersContainer.
 */

import { BuyersContainer } from '../components/containers/BuyersContainer';

export function Buyers() {
  return <BuyersContainer />;
}
