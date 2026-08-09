/**
 * frontend/src/hooks/useTheme.ts
 *
 * Global theme hook. Returns the active theme id, the full theme registry,
 * and the setTheme() action. Backed by the themeState signal in lib/theme.ts,
 * so components re-render automatically when the theme changes.
 */

import { themeState, setTheme, THEMES, type ThemeMeta } from '../lib/theme';

export interface UseThemeResult {
  /** Active DaisyUI theme id (currently applied to <html data-theme>). */
  theme: string;
  /** Full theme registry for building selectors. */
  themes: ThemeMeta[];
  /** Validate, persist, and apply a new theme. */
  setTheme: (themeId: string) => void;
}

export function useTheme(): UseThemeResult {
  return {
    theme: themeState.value,
    themes: THEMES,
    setTheme,
  };
}
