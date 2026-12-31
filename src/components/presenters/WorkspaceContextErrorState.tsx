/**
 * frontend/src/components/presenters/WorkspaceContextErrorState.tsx
 *
 * Recoverable error surface for a failed canonical workspace context request.
 * Rendered instead of legacy Dashboard data hooks when context loading fails
 * before any authoritative snapshot is available.
 */

import { Alert, Button, Card, CardBody, CardTitle } from '../ui';

export interface WorkspaceContextErrorStateProps {
  error: string | null;
  onRetry: () => void;
  retrying?: boolean;
}

export function WorkspaceContextErrorState({
  error,
  onRetry,
  retrying = false,
}: WorkspaceContextErrorStateProps) {
  return (
    <Card testId="workspace-context-error-state">
      <CardBody class="gap-3">
        <CardTitle className="text-base">Workspace navigation unavailable</CardTitle>
        <Alert variant="error">
          {error || 'The workspace context could not be loaded. Please try again.'}
        </Alert>
        <div>
          <Button
            size="sm"
            variant="primary"
            onClick={onRetry}
            disabled={retrying}
            data-testid="workspace-context-retry"
          >
            {retrying ? 'Retrying...' : 'Retry'}
          </Button>
        </div>
      </CardBody>
    </Card>
  );
}
