/**
 * frontend/src/components/common/FacebookIcon.tsx
 *
 * Inline Facebook "f" brand glyph. Used on the Buyers page to mark a
 * Facebook-source buyer's profile link. Inherits `currentColor` so it picks
 * up DaisyUI theme colors from its container.
 */

interface FacebookIconProps {
  /** Rendered square size in px (default 16). */
  size?: number;
  class?: string;
  className?: string;
}

export function FacebookIcon({ size = 16, class: classAttr = '', className = '' }: FacebookIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
      class={`${classAttr} ${className}`}
    >
      <path d="M22 12.06C22 6.5 17.52 2 12 2S2 6.5 2 12.06c0 5.02 3.66 9.18 8.44 9.94v-7.03H7.9v-2.9h2.54V9.85c0-2.52 1.5-3.91 3.77-3.91 1.09 0 2.24.2 2.24.2v2.46h-1.26c-1.24 0-1.63.78-1.63 1.57v1.89h2.78l-.44 2.9h-2.34V22c4.78-.76 8.44-4.92 8.44-9.94Z" />
    </svg>
  );
}
