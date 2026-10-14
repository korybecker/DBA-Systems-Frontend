/**
 * frontend/src/pages/Marketing.tsx
 *
 * ADMIN-only Marketing page (/marketing): broadcast property fliers to buyers
 * and dispatch offers to agents, with a "markets to source" coverage panel.
 * Thin route entry — delegates to MarketingContainer.
 */

import { MarketingContainer } from '../components/containers/MarketingContainer';

export function Marketing() {
  return <MarketingContainer />;
}
