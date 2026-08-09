/**
 * pages/Prospects.tsx
 *
 * IDE-style Prospects page.
 * Pure wiring — all state, side effects, and API calls live in
 * hooks/useProspects.ts. Renders via ProspectsPresenter.
 */

import { ProspectsPresenter } from '../components/presenters/ProspectsPresenter';
import { useProspects } from '../hooks/useProspects';

export function Prospects() {
  const prospects = useProspects();
  return <ProspectsPresenter {...prospects} />;
}
