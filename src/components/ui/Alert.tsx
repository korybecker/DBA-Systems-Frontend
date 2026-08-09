/**
 * frontend/src/components/ui/Alert.tsx
 *
 * Standardized alert primitive wrapping DaisyUI `alert` classes.
 * Ships with the canonical SVG icon per variant so every inline banner
 * (errors, success toasts, warnings) looks identical.
 */

import type { ComponentChildren, JSX } from 'preact';

export type AlertVariant = 'info' | 'success' | 'warning' | 'error';

const ICONS: Record<AlertVariant, ComponentChildren> = {
  info: (
    <svg xmlns="http://www.w3.org/2000/svg" class="stroke-current shrink-0 h-6 w-6" fill="none" viewBox="0 0 24 24">
      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  ),
  success: (
    <svg xmlns="http://www.w3.org/2000/svg" class="stroke-current shrink-0 h-6 w-6" fill="none" viewBox="0 0 24 24">
      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  ),
  warning: (
    <svg xmlns="http://www.w3.org/2000/svg" class="stroke-current shrink-0 h-6 w-6" fill="none" viewBox="0 0 24 24">
      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
    </svg>
  ),
  error: (
    <svg xmlns="http://www.w3.org/2000/svg" class="stroke-current shrink-0 h-6 w-6" fill="none" viewBox="0 0 24 24">
      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  ),
};

export interface AlertProps {
  variant?: AlertVariant;
  children: ComponentChildren;
  /** Show the variant's canonical icon (default true). */
  icon?: boolean;
  className?: string;
  class?: string;
  testId?: string;
  role?: JSX.HTMLAttributes<HTMLDivElement>['role'];
}

export function Alert({
  variant = 'info',
  children,
  icon = true,
  className = '',
  class: classAttr = '',
  testId,
  role,
}: AlertProps) {
  return (
    <div class={`alert alert-${variant} ${className} ${classAttr}`} role={role} data-testid={testId}>
      {icon && ICONS[variant]}
      <span>{children}</span>
    </div>
  );
}
