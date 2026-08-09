/**
 * frontend/src/lib/theme.ts
 *
 * Central theme registry + global theme state for the unified design system.
 *
 * The active DaisyUI theme is applied through the `data-theme` attribute on
 * the root <html> element and persisted to localStorage. State lives in a
 * @preact/signals signal (same pattern as lib/auth.ts), so any component that
 * reads `themeState.value` during render re-renders automatically on change.
 *
 * The registry below MUST stay in sync with the `daisyui.themes` list in
 * tailwind.config.js — a theme that is not compiled by DaisyUI cannot be
 * selected at runtime.
 */

import { signal } from '@preact/signals';

export type ThemeGroup = 'light' | 'dark' | 'creative';

export interface ThemeMeta {
  /** DaisyUI theme id — applied verbatim as `data-theme`. */
  id: string;
  /** Human-readable label shown in the ThemeSelector. */
  label: string;
  /** Grouping used to section the ThemeSelector menu. */
  group: ThemeGroup;
  /** True when the theme has a dark base surface. */
  dark: boolean;
  /** [primary, secondary, accent] preview colors for the selector swatch. */
  swatch: [string, string, string];
}

/**
 * Every selectable theme. Order inside each group is the display order.
 */
export const THEMES: ThemeMeta[] = [
  // ── Industry-standard light themes ────────────────────────────────
  { id: 'light', label: 'Light', group: 'light', dark: false, swatch: ['oklch(49.12% 0.3096 275.75)', 'oklch(69.71% 0.329 342.55)', 'oklch(76.76% 0.184 183.61)'] },
  { id: 'corporate', label: 'Corporate', group: 'light', dark: false, swatch: ['oklch(60.39% 0.228 269.1)', '#7b92b2', '#67cba0'] },
  { id: 'nord', label: 'Nord', group: 'light', dark: false, swatch: ['#5E81AC', '#81A1C1', '#88C0D0'] },
  { id: 'emerald', label: 'Emerald', group: 'light', dark: false, swatch: ['#66cc8a', '#377cfb', '#f68067'] },
  { id: 'cupcake', label: 'Cupcake', group: 'light', dark: false, swatch: ['#65c3c8', '#ef9fbc', '#eeaf3a'] },
  { id: 'bumblebee', label: 'Bumblebee', group: 'light', dark: false, swatch: ['oklch(89.51% 0.2132 96.61)', 'oklch(80.39% 0.194 70.76)', 'oklch(81.27% 0.157 56.52)'] },
  { id: 'lofi', label: 'Lo-Fi', group: 'light', dark: false, swatch: ['#0D0D0D', '#1A1919', '#262626'] },
  { id: 'pastel', label: 'Pastel', group: 'light', dark: false, swatch: ['#d1c1d7', '#f6cbd1', '#b4e9d6'] },
  { id: 'wireframe', label: 'Wireframe', group: 'light', dark: false, swatch: ['#b8b8b8', '#b8b8b8', '#b8b8b8'] },
  { id: 'cmyk', label: 'CMYK', group: 'light', dark: false, swatch: ['#45AEEE', '#E8488A', '#FFF232'] },
  { id: 'autumn', label: 'Autumn', group: 'light', dark: false, swatch: ['#8C0327', '#D85251', '#D59B6A'] },
  { id: 'lemonade', label: 'Lemonade', group: 'light', dark: false, swatch: ['oklch(58.92% 0.199 134.6)', 'oklch(77.75% 0.196 111.09)', 'oklch(85.39% 0.201 100.73)'] },
  { id: 'winter', label: 'Winter', group: 'light', dark: false, swatch: ['oklch(56.86% 0.255 257.57)', '#463AA2', '#C148AC'] },
  { id: 'garden', label: 'Garden', group: 'light', dark: false, swatch: ['oklch(62.45% 0.278 3.84)', '#8E4162', '#5c7f67'] },
  { id: 'retro', label: 'Retro', group: 'light', dark: false, swatch: ['#ef9995', '#a4cbb4', '#DC8850'] },

  // ── Industry-standard dark themes ─────────────────────────────────
  { id: 'dark', label: 'Dark', group: 'dark', dark: true, swatch: ['oklch(65.69% 0.196 275.75)', 'oklch(74.8% 0.26 342.55)', 'oklch(74.51% 0.167 183.61)'] },
  { id: 'business', label: 'Business', group: 'dark', dark: true, swatch: ['#1C4E80', '#7C909A', '#EA6947'] },
  { id: 'night', label: 'Night', group: 'dark', dark: true, swatch: ['#38bdf8', '#818CF8', '#F471B5'] },
  { id: 'dracula', label: 'Dracula', group: 'dark', dark: true, swatch: ['#ff79c6', '#bd93f9', '#ffb86c'] },
  { id: 'black', label: 'Black', group: 'dark', dark: true, swatch: ['#373737', '#373737', '#373737'] },
  { id: 'luxury', label: 'Luxury', group: 'dark', dark: true, swatch: ['oklch(100% 0 0)', '#152747', '#513448'] },
  { id: 'coffee', label: 'Coffee', group: 'dark', dark: true, swatch: ['#DB924B', '#263E3F', '#10576D'] },
  { id: 'dim', label: 'Dim', group: 'dark', dark: true, swatch: ['#9FE88D', '#FF7D5C', '#C792E9'] },
  { id: 'forest', label: 'Forest', group: 'dark', dark: true, swatch: ['#1eb854', '#1DB88E', '#1DB8AB'] },
  { id: 'aqua', label: 'Aqua', group: 'dark', dark: true, swatch: ['#09ecf3', '#966fb3', '#ffe999'] },
  { id: 'sunset', label: 'Sunset', group: 'dark', dark: true, swatch: ['#FF865B', '#FD6F9C', '#B387FA'] },

  // ── Creative themes (custom entries marked ✦) ─────────────────────
  { id: 'midnight', label: 'Midnight ✦', group: 'creative', dark: true, swatch: ['#8b5cf6', '#6366f1', '#22d3ee'] },
  { id: 'oceanic', label: 'Oceanic ✦', group: 'creative', dark: true, swatch: ['#06b6d4', '#0ea5e9', '#2dd4bf'] },
  { id: 'desertdusk', label: 'Desert Dusk ✦', group: 'creative', dark: false, swatch: ['#ea580c', '#b45309', '#dc2626'] },
  { id: 'monochrome', label: 'Monochrome ✦', group: 'creative', dark: false, swatch: ['#171717', '#404040', '#737373'] },
  { id: 'cyberpunk', label: 'Cyberpunk', group: 'creative', dark: false, swatch: ['oklch(74.22% 0.209 6.35)', 'oklch(83.33% 0.184 204.72)', 'oklch(71.86% 0.2176 310.43)'] },
  { id: 'synthwave', label: 'Synthwave', group: 'creative', dark: true, swatch: ['#e779c1', '#58c7f3', 'oklch(88.04% 0.206 93.72)'] },
  { id: 'valentine', label: 'Valentine', group: 'creative', dark: false, swatch: ['#e96d7b', '#a991f7', '#66b1b3'] },
  { id: 'halloween', label: 'Halloween', group: 'creative', dark: true, swatch: ['oklch(77.48% 0.204 60.62)', 'oklch(45.98% 0.248 305.03)', 'oklch(64.8% 0.223 136.07)'] },
  { id: 'acid', label: 'Acid', group: 'creative', dark: false, swatch: ['oklch(71.9% 0.357 330.76)', 'oklch(73.37% 0.224 48.25)', 'oklch(92.78% 0.264 122.96)'] },
  { id: 'fantasy', label: 'Fantasy', group: 'creative', dark: false, swatch: ['oklch(37.45% 0.189 325.02)', 'oklch(53.92% 0.162 241.36)', 'oklch(75.98% 0.204 56.72)'] },
];

const THEME_IDS = new Set(THEMES.map((t) => t.id));

export const THEME_STORAGE_KEY = 'dba-theme';
export const DEFAULT_THEME = 'light';

/** Global active-theme signal. Read `.value` in render to subscribe. */
export const themeState = signal<string>(DEFAULT_THEME);

/** Apply a theme id to the root <html> element. */
export function applyTheme(themeId: string): void {
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', themeId);
  }
}

/**
 * Validate, persist, and apply a new theme. Unknown ids are ignored so a
 * corrupted localStorage value can never break rendering.
 */
export function setTheme(themeId: string): void {
  if (!THEME_IDS.has(themeId)) return;
  themeState.value = themeId;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, themeId);
  } catch {
    // Storage unavailable — theme still applies for the session.
  }
  applyTheme(themeId);
}

/**
 * Resolve the initial theme (localStorage → OS preference → default) and
 * apply it. Called once from main.tsx before the app mounts; index.html also
 * contains a pre-hydration snippet that applies the stored theme before first
 * paint to avoid a flash of the wrong theme.
 */
export function initTheme(): void {
  let initial = DEFAULT_THEME;
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    if (stored && THEME_IDS.has(stored)) {
      initial = stored;
    } else if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
      initial = 'dark';
    }
  } catch {
    // Storage unavailable — fall back to the default theme.
  }
  themeState.value = initial;
  applyTheme(initial);
}
