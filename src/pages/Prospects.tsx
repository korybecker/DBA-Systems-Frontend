/**
 * frontend/src/pages/Prospects.tsx
 *
 * Route entry for the IDE-style Prospects page. Thin by design: the container
 * composes useProspects + useSourceProspects and renders the pure presenter.
 */

import { ProspectsContainer } from '../components/containers/ProspectsContainer';

export function Prospects() {
  return <ProspectsContainer />;
}
