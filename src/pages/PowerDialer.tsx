/**
 * frontend/src/pages/PowerDialer.tsx
 *
 * Power Dialer page component.
 * Receives listId from the router and delegates to PowerDialerContainer.
 */

import { PowerDialerContainer } from '../components/containers/PowerDialerContainer';
import { AD_HOC_DIALER_LIST_ID } from '../lib/campaignLists';

interface PowerDialerProps {
  listId?: string;
}

export function PowerDialer(props: PowerDialerProps) {
  if (!props.listId) {
    return (
      <div class="flex justify-center items-center h-64">
        <p class="text-base-content/50">No list specified.</p>
      </div>
    );
  }

  // Read the ?type= param from the URL (defaults to 'prospect' if missing).
  // 'buyer' = the Buyers page's buyer-table queue (migration 073). The optional
  // ?market=City, STATE scopes the queue (and the buyer No-Answer floor).
  const queryParams = new URLSearchParams(window.location.search);
  const typeParam = (queryParams.get('type') || 'prospect').toLowerCase();
  const isAgentList = typeParam === 'agent';
  const isBuyerEntity = typeParam === 'buyer';
  const market = queryParams.get('market');
  // The synthetic "all" list id is the filtered/ad-hoc queue launched from the
  // three All views. Its queue is built from the remaining URL filters.
  const adHoc = props.listId === AD_HOC_DIALER_LIST_ID;
  const modeParam = (queryParams.get('mode') || 'shared').toLowerCase();
  const queueMode =
    modeParam === 'mine' || modeParam === 'owner' ? modeParam : 'shared';

  return (
    <PowerDialerContainer
      listId={props.listId}
      queueMode={queueMode}
      ownerQueueOperatorId={queryParams.get('owner')}
      isAgentList={isAgentList}
      isBuyerEntity={isBuyerEntity}
      market={market}
      adHoc={adHoc}
      search={queryParams.get('search')}
      buyerType={queryParams.get('buyer_type')}
      buyerSource={queryParams.get('source')}
      qualificationStatus={queryParams.get('qualification_status')}
      purchasingAvailability={queryParams.get('purchasing_availability')}
      investmentStrategy={queryParams.get('investment_strategy')}
      fundingMethod={queryParams.get('funding_method')}
      assignedRepresentativeId={queryParams.get('assigned_representative_id')}
      minTransactions={queryParams.get('min_transactions')}
      maxTransactions={queryParams.get('max_transactions')}
      minPropertiesOwned={queryParams.get('min_properties_owned')}
      maxPropertiesOwned={queryParams.get('max_properties_owned')}
      minAvgSalePrice={queryParams.get('min_avg_sale_price')}
      maxAvgSalePrice={queryParams.get('max_avg_sale_price')}
      sortBy={queryParams.get('sort_by')}
      sortDir={queryParams.get('sort_dir')}
    />
  );
}
