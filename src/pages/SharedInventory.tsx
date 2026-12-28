/**
 * frontend/src/pages/SharedInventory.tsx
 *
 * Route entry for Phase 3 Shared Inventory (/inventory): campaign depletion
 * counts, default available view, transactional allocation, archive/restore,
 * Needs Review, and "Allocate One & Dial". Gated in App.tsx by domain scopes.
 */

import { SharedInventoryContainer } from '../components/containers/SharedInventoryContainer';

export function SharedInventory() {
  return <SharedInventoryContainer />;
}
