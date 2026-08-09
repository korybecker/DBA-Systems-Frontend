/**
 * frontend/src/hooks/useLocalStorageState.ts
 *
 * useState counterpart persisted to localStorage. Reads the stored value
 * lazily on mount and writes through on every update.
 */

import { useState, useCallback } from 'preact/hooks';

export function useLocalStorageState<T>(
  key: string,
  defaultValue: T,
): [T, (value: T | ((prev: T) => T)) => void] {
  const [state, setState] = useState<T>(() => {
    try {
      const stored = localStorage.getItem(key);
      if (stored !== null) return stored as unknown as T;
    } catch {
      // Storage unavailable — fall back to the default.
    }
    return defaultValue;
  });

  const setPersistedState = useCallback(
    (value: T | ((prev: T) => T)) => {
      setState((prev) => {
        const next = typeof value === 'function' ? (value as (p: T) => T)(prev) : value;
        try {
          if (next === null || next === undefined) {
            localStorage.removeItem(key);
          } else {
            localStorage.setItem(key, String(next));
          }
        } catch {
          // Storage unavailable — state still updates in memory.
        }
        return next;
      });
    },
    [key],
  );

  return [state, setPersistedState];
}
