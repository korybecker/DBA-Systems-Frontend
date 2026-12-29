/**
 * frontend/src/pages/Messages.tsx
 *
 * Route entry for the Phase 2E Messages workspace (/messages), gated in App.tsx
 * to users with any communication domain scope.
 */

import { MessagesContainer } from '../components/containers/MessagesContainer';

export function Messages() {
  return <MessagesContainer />;
}
