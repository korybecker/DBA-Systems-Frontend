/**
 * frontend/src/components/ui/EmptyState.tsx
 *
 * Standardized empty-state block: centered, muted text used whenever a
 * list, table, or section has no content to show.
 */

import type { ComponentChildren } from 'preact';

export interface EmptyStateProps {
  children: ComponentChildren;
  className?: string;
  class?: string;
  testId?: string;
}

export function EmptyState({ children, className = '', class: classAttr = '', testId }: EmptyStateProps) {
  return (
    <div class={`text-center py-8 text-base-content/50 ${className} ${classAttr}`} data-testid={testId}>
      {children}
    </div>
  );
}
