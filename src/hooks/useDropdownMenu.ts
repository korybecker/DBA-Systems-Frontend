/**
 * frontend/src/hooks/useDropdownMenu.ts
 *
 * Controlled open/close state for DaisyUI dropdowns that must behave like a
 * real toggle (click the trigger again to close, outside click, Escape).
 *
 * DaisyUI's stock dropdown is pure CSS (`:focus-within`), so clicking an
 * already-focused trigger does nothing. The `dropdown-controlled` utility in
 * index.css suppresses that focus-within auto-open; this hook then owns the
 * one source of truth. Consumers add `dropdown-controlled` + `dropdown-open`
 * to the dropdown wrapper and wire `containerRef` to the wrapper.
 */

import { useCallback, useEffect, useRef, useState } from 'preact/hooks';

export interface UseDropdownMenuResult {
  isOpen: boolean;
  open: () => void;
  close: () => void;
  toggle: () => void;
  setOpen: (value: boolean) => void;
  containerRef: { current: HTMLDivElement | null };
}

export function useDropdownMenu(initial = false): UseDropdownMenuResult {
  const [isOpen, setOpen] = useState(initial);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const open = useCallback(() => setOpen(true), []);
  const close = useCallback(() => setOpen(false), []);
  const toggle = useCallback(() => setOpen((prev) => !prev), []);

  useEffect(() => {
    if (!isOpen) return;

    const handleDocumentClick = (event: MouseEvent) => {
      const container = containerRef.current;
      if (container && !container.contains(event.target as Node)) close();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };

    document.addEventListener('click', handleDocumentClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('click', handleDocumentClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, close]);

  return { isOpen, open, close, toggle, setOpen, containerRef };
}
