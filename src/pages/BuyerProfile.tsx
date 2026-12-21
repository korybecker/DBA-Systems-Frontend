/**
 * frontend/src/pages/BuyerProfile.tsx
 *
 * Buyer profile page (/buyers/:id, Task 1.1). Thin route entry that delegates
 * to BuyerProfileContainer.
 */

import { BuyerProfileContainer } from '../components/containers/BuyerProfileContainer';

interface BuyerProfileProps {
  params: { id: string };
}

export function BuyerProfile({ params }: BuyerProfileProps) {
  return <BuyerProfileContainer buyerId={params.id} />;
}
