/**
 * frontend/src/hooks/useDebounce.ts
 *
 * Returns a debounced copy of a value that only updates after `delayMs`
 * has elapsed without further changes. Standardizes the search-input
 * debounce pattern previously hand-rolled with setTimeout in components.
 */

import { useState, useEffect } from 'preact/hooks';

export function useDebounce<T>(value: T, delayMs: number = 300): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);

  return debounced;
}
