/**
 * frontend/src/components/ui/Button.tsx
 *
 * Standardized button primitive wrapping DaisyUI `btn` classes.
 * Every button in the app should route through this component so variants,
 * sizes, and loading states stay consistent.
 */

import type { ComponentChildren, JSX } from 'preact';

export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'accent'
  | 'neutral'
  | 'ghost'
  | 'link'
  | 'info'
  | 'success'
  | 'warning'
  | 'error';

export type ButtonSize = 'xs' | 'sm' | 'md' | 'lg';

export interface ButtonProps extends Omit<JSX.IntrinsicElements['button'], 'size' | 'loading'> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Render as an outlined (ghost-fill) button. */
  outline?: boolean;
  /** Replace the label with a spinner and block interaction. */
  loading?: boolean;
  /** Stretch to fill the parent width. */
  block?: boolean;
  /** data-testid for tests and Playwright selectors. */
  testId?: string;
  /** Extra utility classes appended last (escape hatch). */
  className?: string;
  class?: string;
  children?: ComponentChildren;
}

export function Button({
  variant = 'primary',
  size = 'md',
  outline = false,
  loading = false,
  block = false,
  testId,
  className = '',
  class: classAttr = '',
  disabled,
  type = 'button',
  children,
  ...rest
}: ButtonProps) {
  const classes = [
    'btn',
    `btn-${variant}`,
    size !== 'md' ? `btn-${size}` : '',
    outline ? 'btn-outline' : '',
    block ? 'btn-block' : '',
    className,
    classAttr,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button type={type} class={classes} disabled={disabled || loading} data-testid={testId} {...rest}>
      {loading ? <span class="loading loading-spinner loading-sm"></span> : children}
    </button>
  );
}
