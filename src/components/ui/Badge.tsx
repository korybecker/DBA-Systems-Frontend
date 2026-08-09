/**
 * frontend/src/components/ui/Badge.tsx
 *
 * Standardized badge primitive wrapping DaisyUI `badge` classes.
 */

import type { ComponentChildren, JSX } from 'preact';

export type BadgeVariant =
  | 'primary'
  | 'secondary'
  | 'accent'
  | 'neutral'
  | 'ghost'
  | 'info'
  | 'success'
  | 'warning'
  | 'error'
  | 'outline';

export interface BadgeProps extends Omit<JSX.HTMLAttributes<HTMLSpanElement>, 'size'> {
  variant?: BadgeVariant;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  children: ComponentChildren;
  className?: string;
  testId?: string;
}

export function Badge({
  variant = 'neutral',
  size = 'md',
  children,
  className = '',
  testId,
  ...rest
}: BadgeProps) {
  return (
    <span
      class={`badge badge-${variant} ${size !== 'md' ? `badge-${size}` : ''} ${className}`}
      data-testid={testId}
      {...rest}
    >
      {children}
    </span>
  );
}
