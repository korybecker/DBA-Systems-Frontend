/**
 * frontend/src/components/presenters/WorkspaceContextErrorState.test.tsx
 *
 * Recoverable initial context failure renders an error plus working Retry.
 */

import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/preact';
import { WorkspaceContextErrorState } from './WorkspaceContextErrorState';

describe('WorkspaceContextErrorState', () => {
  it('renders the failure message and invokes retry', () => {
    const onRetry = vi.fn();
    render(<WorkspaceContextErrorState error="Context down" onRetry={onRetry} />);
    expect(screen.getByTestId('workspace-context-error-state').textContent).toContain('Context down');
    fireEvent.click(screen.getByTestId('workspace-context-retry'));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('uses a safe fallback message and shows retrying state', () => {
    render(<WorkspaceContextErrorState error={null} onRetry={vi.fn()} retrying />);
    expect(screen.getByTestId('workspace-context-error-state').textContent).toContain(
      'The workspace context could not be loaded. Please try again.',
    );
    expect(screen.getByTestId('workspace-context-retry').textContent).toContain('Retrying...');
  });
});
