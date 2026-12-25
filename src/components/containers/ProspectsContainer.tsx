/**
 * frontend/src/components/containers/ProspectsContainer.tsx
 *
 * Wires the Prospects page's hooks to its pure presenter:
 * - useProspects owns the list/tab/search/pagination shell;
 * - useSourceProspects owns the "Source Prospects" modal flow and refreshes
 *   the campaign-list sidebar after a successful commit.
 */

import { ProspectsPresenter } from '../presenters/ProspectsPresenter';
import { useProspects } from '../../hooks/useProspects';
import { useSourceProspects } from '../../hooks/useSourceProspects';
import { isDemo } from '../../lib/auth';

export function ProspectsContainer() {
  const prospects = useProspects();
  const sourcing = useSourceProspects({
    onCommitted: prospects.refetchCampaignLists,
  });

  return <ProspectsPresenter {...prospects} sourcing={sourcing} isDemo={isDemo.value} />;
}
