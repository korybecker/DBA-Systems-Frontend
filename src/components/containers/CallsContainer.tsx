/**
 * frontend/src/components/containers/CallsContainer.tsx
 *
 * Wires useCalls to the pure CallsPresenter.
 */

import { useCalls } from '../../hooks/useCalls';
import { CallsPresenter } from '../presenters/CallsPresenter';

export function CallsContainer() {
  const calls = useCalls();
  return <CallsPresenter calls={calls} />;
}
