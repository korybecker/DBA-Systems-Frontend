/**
 * frontend/src/pages/Work.tsx
 *
 * Route entry for My Work (/work). Phase 5E.4 resolves the canonical workspace
 * context and renders the universal personal execution surface; authoritative
 * disabled contexts preserve the legacy Phase 3 domain-gated page.
 */

import { WorkRoute } from '../components/containers/WorkRoute';

export function Work() {
  return <WorkRoute />;
}
