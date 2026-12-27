/**
 * frontend/src/pages/Calls.tsx
 *
 * Route entry for the Phase 2B centralized Calls workspace. The route is
 * gated in App.tsx to admins, any communication scope, or inbound eligibility.
 */

import { CallsContainer } from '../components/containers/CallsContainer';

export function Calls() {
  return <CallsContainer />;
}
