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
  subtitle?: ComponentChildren;
  actions?: ComponentChildren;
  className?: string;
  class?: string;
}

export function PageHeader({ title, subtitle, actions, className = '', class: classAttr = '' }: PageHeaderProps) {
  return (
    <div class={`flex flex-wrap items-center justify-between gap-4 ${className} ${classAttr}`}>
      <div>
        <h1 class="text-3xl font-bold">{title}</h1>
        {subtitle && <p class="text-sm text-base-content/60 mt-1">{subtitle}</p>}
      </div>
      {actions && <div class="flex flex-wrap items-center justify-end gap-2 min-w-0">{actions}</div>}
    </div>
  );
}
