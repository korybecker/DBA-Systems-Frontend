/**
 * frontend/src/components/ui/ButtonGroup.tsx
 *
 * Standardized segmented control wrapping DaisyUI `join` classes.
 * Used for mutually-exclusive option switching (e.g. Daily/Monthly/Yearly).
 */

import type { ComponentChildren } from 'preact';

export interface ButtonGroupOption<T extends string> {
  value: T;
  label: ComponentChildren;
}

export interface ButtonGroupProps<T extends string> {
  options: ReadonlyArray<ButtonGroupOption<T>>;
  value: T;
  onChange: (value: T) => void;
  size?: 'xs' | 'sm' | 'md';
  /** Variant applied to the active segment (inactive segments are ghost). */
  activeVariant?: 'primary' | 'secondary' | 'accent';
  className?: string;
  class?: string;
}

export function ButtonGroup<T extends string>({
  options,
  value,
  onChange,
  size = 'sm',
  activeVariant = 'primary',
  className = '',
  class: classAttr = '',
}: ButtonGroupProps<T>) {
  return (
    <div class={`join ${className} ${classAttr}`}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          class={`join-item btn btn-${size} ${value === option.value ? `btn-${activeVariant}` : 'btn-ghost'}`}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
