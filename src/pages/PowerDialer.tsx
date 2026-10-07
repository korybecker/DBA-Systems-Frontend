/**
 * frontend/src/pages/PowerDialer.tsx
 *
 * Power Dialer page component.
 * Receives listId from the router and delegates to PowerDialerContainer.
 */

import { PowerDialerContainer } from '../components/containers/PowerDialerContainer';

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
  // 'buyer' marks a buyer-list prospect queue: the dialer offers
  // "Qualify to Buyer" instead of "Qualify to Lead".
  const queryParams = new URLSearchParams(window.location.search);
  const typeParam = queryParams.get('type') || 'prospect';
  const isAgentList = typeParam.toLowerCase() === 'agent';
  const isBuyerList = typeParam.toLowerCase() === 'buyer';

  return (
    <PowerDialerContainer
      listId={props.listId}
      isAgentList={isAgentList}
      isBuyerList={isBuyerList}
    />
  );
}