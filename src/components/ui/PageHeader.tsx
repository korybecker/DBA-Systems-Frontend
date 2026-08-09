/**
 * frontend/src/components/ui/PageHeader.tsx
 *
 * Standardized page header: canonical h1 + right-aligned action slot.
 * Replaces the repeated `flex items-center justify-between` + `text-3xl
 * font-bold` pattern used at the top of every page.
 */

import type { ComponentChildren } from 'preact';

export interface PageHeaderProps {
  title: ComponentChildren;
  actions?: ComponentChildren;
  className?: string;
  class?: string;
}

export function PageHeader({ title, actions, className = '', class: classAttr = '' }: PageHeaderProps) {
  return (
    <div class={`flex items-center justify-between ${className} ${classAttr}`}>
      <h1 class="text-3xl font-bold">{title}</h1>
      {actions && <div class="flex items-center gap-2">{actions}</div>}
    </div>
  );
}
