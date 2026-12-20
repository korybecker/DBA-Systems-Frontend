/**
 * frontend/src/components/ui/Stat.tsx
 *
 * Standardized stat primitives wrapping DaisyUI `stats` / `stat` classes.
 * Stats renders the canonical shadowed group; StatItem renders one metric
 * with optional semantic value color and extra content (e.g. progress bar).
 */

import type { ComponentChildren } from 'preact';

export interface StatsProps {
  children: ComponentChildren;
  /** Breakpoint at which the group flips from vertical to horizontal. */
  responsive?: 'sm' | 'lg' | 'none';
  className?: string;
  class?: string;
}

export function Stats({ children, responsive = 'lg', className = '', class: classAttr = '' }: StatsProps) {
  const layout =
    responsive === 'none'
      ? ''
      : responsive === 'sm'
        ? 'stats-vertical sm:stats-horizontal'
        : 'stats-vertical lg:stats-horizontal';
  return <div class={`stats ${layout} shadow w-full ${className} ${classAttr}`}>{children}</div>;
}

export interface StatItemProps {
  title: ComponentChildren;
  value: ComponentChildren;
  desc?: ComponentChildren;
  /** Concise metric explanation rendered as a native tooltip on the title. */
  tooltip?: string;
  /** Semantic color applied to the value. */
  variant?: 'primary' | 'secondary' | 'accent' | 'info' | 'success' | 'warning' | 'error';
  /** Compact density (py-3, text-lg value) for secondary strips. */
  compact?: boolean;
  /** Extra content rendered after the value (e.g. a progress bar). */
  children?: ComponentChildren;
}

export function StatItem({ title, value, desc, tooltip, variant, compact = false, children }: StatItemProps) {
  return (
    <div class={`stat ${compact ? 'py-3' : ''}`}>
      <div class="stat-title" title={tooltip} aria-label={tooltip}>
        {title}
      </div>
      <div class={`stat-value ${variant ? `text-${variant}` : ''} ${compact ? 'text-lg' : ''}`}>
        {value}
      </div>
      {desc && <div class="stat-desc">{desc}</div>}
      {children}
    </div>
  );
}
