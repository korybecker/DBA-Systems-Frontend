/**
 * frontend/src/components/ui/Modal.tsx
 *
 * Standardized modal primitive wrapping DaisyUI `modal` classes.
 * Renders nothing when closed; provides the canonical modal-box surface,
 * close button, title slot, action row, and dismissible backdrop.
 */

import type { ComponentChildren } from 'preact';

export interface ModalProps {
  /** Modal renders null unless open. */
  open: boolean;
  onClose: () => void;
  /** Optional bold header rendered above the body. */
  title?: ComponentChildren;
  children: ComponentChildren;
  /** Optional footer content wrapped in `modal-action`. */
  actions?: ComponentChildren;
  /** modal-box max width utility. */
  maxWidth?: 'md' | 'lg' | '2xl' | '3xl';
  /** Disable ✕ button and backdrop dismissal (e.g. while an action runs). */
  lockClose?: boolean;
  /** Extra classes for the modal-box. */
  className?: string;
  class?: string;
  /** Extra classes for the modal-action row. */
  actionsClassName?: string;
  testId?: string;
}

export function Modal({
  open,
  onClose,
  title,
  children,
  actions,
  maxWidth,
  lockClose = false,
  className = '',
  class: classAttr = '',
  actionsClassName = '',
  testId,
}: ModalProps) {
  if (!open) return null;

  return (
    <div class="modal modal-open" role="dialog" aria-modal="true" data-testid={testId}>
      <div class={`modal-box relative ${maxWidth ? `max-w-${maxWidth}` : ''} ${className} ${classAttr}`}>
        <button
          type="button"
          class="btn btn-sm btn-circle btn-ghost absolute right-2 top-2"
          onClick={onClose}
          disabled={lockClose}
          aria-label="Close"
        >
          ✕
        </button>

        {title && <h3 class="font-bold text-lg mb-4">{title}</h3>}

        {children}

        {actions && <div class={`modal-action ${actionsClassName}`}>{actions}</div>}
      </div>
      <div class="modal-backdrop" onClick={lockClose ? undefined : onClose}></div>
    </div>
  );
}
