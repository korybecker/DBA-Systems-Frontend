/**
 * frontend/src/components/ui/Card.tsx
 *
 * Standardized card primitives wrapping DaisyUI `card` classes.
 * Enforces the canonical surface (bg-base-100 + shadow) and padding rhythm.
 */

import type { ComponentChildren } from 'preact';

export interface CardProps {
  children: ComponentChildren;
  className?: string;
  class?: string;
  testId?: string;
}

export function Card({ children, className = '', class: classAttr = '', testId }: CardProps) {
  return (
    <div class={`card bg-base-100 shadow ${className} ${classAttr}`} data-testid={testId}>
      {children}
    </div>
  );
}

export interface CardBodyProps {
  children: ComponentChildren;
  className?: string;
  class?: string;
}

export function CardBody({ children, className = '', class: classAttr = '' }: CardBodyProps) {
  return <div class={`card-body ${className} ${classAttr}`}>{children}</div>;
}

export interface CardTitleProps {
  children: ComponentChildren;
  /** Visual weight — 'lg' (default) for section cards, '2xl' for hero titles. */
  size?: 'sm' | 'base' | 'lg' | '2xl';
  className?: string;
  class?: string;
}

export function CardTitle({ children, size = 'lg', className = '', class: classAttr = '' }: CardTitleProps) {
  const sizeClass =
    size === '2xl' ? 'text-2xl' : size === 'base' ? 'text-base' : size === 'sm' ? 'text-sm' : 'text-lg';
  return <h3 class={`card-title ${sizeClass} ${className} ${classAttr}`}>{children}</h3>;
}

export interface CardActionsProps {
  children: ComponentChildren;
  className?: string;
  class?: string;
}

export function CardActions({ children, className = '', class: classAttr = '' }: CardActionsProps) {
  return <div class={`card-actions ${className} ${classAttr}`}>{children}</div>;
}
