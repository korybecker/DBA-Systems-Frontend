/**
 * frontend/src/hooks/useDisclosure.ts
 *
 * Shared open/close boolean primitive for modals, dropdowns, and popovers
 * (S-16). Replaces the ad-hoc `useState(false)` + `setX(true)/setX(false)`
 * pairs that were copy-pasted across presenters and containers. The shape is
 * intentionally identical to the ad-hoc boolean so a call site can migrate by
 * swapping `const [isOpen, setIsOpen] = useState(false)` for
 * `const { isOpen, setOpen: setIsOpen } = useDisclosure()` without touching
 * the children.
 */

import { useCallback, useState } from 'preact/hooks';

export interface UseDisclosureResult {
  isOpen: boolean;
  open: () => void;
  close: () => void;
  toggle: () => void;
  setOpen: (value: boolean) => void;
}

export function useDisclosure(initial = false): UseDisclosureResult {
  const [isOpen, setOpen] = useState(initial);

  const open = useCallback(() => setOpen(true), []);
  const close = useCallback(() => setOpen(false), []);
  const toggle = useCallback(() => setOpen((prev) => !prev), []);

  return { isOpen, open, close, toggle, setOpen };
}
