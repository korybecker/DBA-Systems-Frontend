/**
 * frontend/src/components/ui/Spinner.tsx
 *
 * Standardized loading primitives. Spinner is the raw DaisyUI loading
 * indicator; LoadingBlock is the canonical centered full-section loading
 * state used while page data loads.
 */

export interface SpinnerProps {
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
  class?: string;
}

export function Spinner({ size = 'md', className = '', class: classAttr = '' }: SpinnerProps) {
  return <span class={`loading loading-spinner loading-${size} ${className} ${classAttr}`}></span>;
}

export interface LoadingBlockProps {
  /** Tailwind height utility for the centered container. */
  height?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  testId?: string;
  /** Optional status text shown under the spinner. */
  message?: string;
}

export function LoadingBlock({ height = 'h-64', size = 'lg', testId, message }: LoadingBlockProps) {
  return (
    <div class={`flex flex-col gap-2 justify-center items-center ${height}`} data-testid={testId}>
      <Spinner size={size} />
      {message && <span class="text-xs text-base-content/60">{message}</span>}
    </div>
  );
}
