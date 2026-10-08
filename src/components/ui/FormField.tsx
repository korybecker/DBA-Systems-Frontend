/**
 * frontend/src/components/ui/FormField.tsx
 *
 * Standardized form primitives wrapping DaisyUI `form-control` classes.
 * FormField provides the canonical label / control / error-or-hint stack;
 * TextInput, SelectInput, and TextArea apply the bordered DaisyUI styles
 * (with `input-error` wiring) so every form in the app looks identical.
 */

import type { ComponentChildren, JSX, Ref } from 'preact';

export interface FormFieldProps {
  label: ComponentChildren;
  /** Validation message — renders in error color and marks the control. */
  error?: string;
  /** Secondary helper text shown when there is no error. */
  hint?: ComponentChildren;
  children: ComponentChildren;
  className?: string;
  class?: string;
}

export function FormField({ label, error, hint, children, className = '', class: classAttr = '' }: FormFieldProps) {
  return (
    <div class={`form-control ${className} ${classAttr}`}>
      <label class="label">
        <span class="label-text font-semibold">{label}</span>
      </label>
      {children}
      {error ? (
        <span class="text-error text-xs mt-1">{error}</span>
      ) : hint ? (
        <span class="text-xs text-base-content/60 mt-1">{hint}</span>
      ) : null}
    </div>
  );
}

export type TextInputProps = JSX.IntrinsicElements['input'] & {
  error?: boolean;
};

export function TextInput({ error = false, className = '', class: classAttr = '', ...rest }: TextInputProps) {
  return (
    <input
      class={`input input-bordered w-full ${error ? 'input-error' : ''} ${className} ${classAttr}`}
      {...rest}
    />
  );
}

export type SelectInputProps = JSX.IntrinsicElements['select'] & {
  error?: boolean;
};

export function SelectInput({ error = false, className = '', class: classAttr = '', children, ...rest }: SelectInputProps) {
  return (
    <select
      class={`select select-bordered w-full ${error ? 'select-error' : ''} ${className} ${classAttr}`}
      {...rest}
    >
      {children}
    </select>
  );
}

export type TextAreaProps = JSX.IntrinsicElements['textarea'] & {
  error?: boolean;
  /**
   * Forwarded to the inner <textarea>. A function component cannot receive a
   * `ref` prop directly, so callers that need imperative access (scroll/select,
   * e.g. the document editor) pass it here.
   */
  innerRef?: Ref<HTMLTextAreaElement>;
};

export function TextArea({ error = false, className = '', class: classAttr = '', innerRef, ...rest }: TextAreaProps) {
  return (
    <textarea
      ref={innerRef}
      class={`textarea textarea-bordered w-full ${error ? 'textarea-error' : ''} ${className} ${classAttr}`}
      {...rest}
    />
  );
}

export interface ToggleProps {
  label: ComponentChildren;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  /** Helper text rendered under the toggle row. */
  hint?: ComponentChildren;
  size?: 'sm' | 'md';
  variant?: 'primary' | 'secondary' | 'accent';
  className?: string;
  class?: string;
  testId?: string;
}

export function Toggle({
  label,
  checked,
  onChange,
  disabled = false,
  hint,
  size = 'md',
  variant = 'primary',
  className = '',
  class: classAttr = '',
  testId,
}: ToggleProps) {
  return (
    <div class={`form-control ${className} ${classAttr}`}>
      <label class="label cursor-pointer justify-start gap-3">
        <input
          type="checkbox"
          class={`toggle toggle-${variant} ${size === 'sm' ? 'toggle-sm' : ''}`}
          checked={checked}
          onChange={(e: any) => onChange(e.target.checked)}
          disabled={disabled}
          data-testid={testId}
        />
        <span class="label-text font-semibold">{label}</span>
      </label>
      {hint && <span class="text-xs text-base-content/60 pl-1">{hint}</span>}
    </div>
  );
}
