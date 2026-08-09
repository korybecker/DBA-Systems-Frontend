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
}

export function LoadingBlock({ height = 'h-64', size = 'lg', testId }: LoadingBlockProps) {
  return (
    <div class={`flex justify-center items-center ${height}`} data-testid={testId}>
      <Spinner size={size} />
    </div>
  );
}
