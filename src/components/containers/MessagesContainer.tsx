/**
 * frontend/src/components/containers/MessagesContainer.tsx
 *
 * Phase 2E container: wires useMessagesWorkspace to the pure
 * MessagesWorkspacePresenter and supplies demo/read-only state.
 */

import { useMessagesWorkspace } from '../../hooks/useMessagesWorkspace';
import { isDemo } from '../../lib/auth';
import { MessagesWorkspacePresenter } from '../presenters/MessagesWorkspacePresenter';

export function MessagesContainer() {
  const workspace = useMessagesWorkspace();
  return <MessagesWorkspacePresenter workspace={workspace} isDemo={isDemo.value} />;
}
