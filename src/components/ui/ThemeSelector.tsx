/**
 * frontend/src/components/ui/ThemeSelector.tsx
 *
 * Global theme picker. DaisyUI dropdown listing every registered theme
 * (grouped Light / Dark / Creative) with a live primary/secondary/accent
 * swatch preview per theme. Selection persists via lib/theme.ts and applies
 * to <html data-theme> instantly.
 *
 * The menu content is extracted as ThemeMenuList so the navbar account
 * dropdown (components/Layout.tsx) can embed the same theme list as a
 * submenu without nesting a second dropdown; ThemeSelector remains the
 * standalone trigger used by the Login and PendingApproval pages.
 */

import { useTheme } from '../../hooks/useTheme';
import { useDropdownMenu } from '../../hooks/useDropdownMenu';
import type { ThemeGroup } from '../../lib/theme';

const GROUP_LABELS: Array<[ThemeGroup, string]> = [
  ['light', 'Light'],
  ['dark', 'Dark'],
  ['creative', 'Creative'],
];

function Swatch({ colors }: { colors: [string, string, string] }) {
  return (
    <span class="flex shrink-0 gap-1" aria-hidden="true">
      {colors.map((color, i) => (
        <span
          key={i}
          class="h-3 w-3 rounded-full border border-base-content/20"
          style={{ background: color }}
        />
      ))}
    </span>
  );
}

export interface ThemeMenuListProps {
  /** Extra classes for the <ul> (escape hatch, appended last). */
  className?: string;
  class?: string;
}

/**
 * The grouped theme menu items, without any dropdown chrome. Renders the
 * <ul> so callers control the wrapping container (dropdown panel, submenu,
 * sidebar, …).
 */
export function ThemeMenuList({ className = '', class: classAttr = '' }: ThemeMenuListProps) {
  const { theme, themes, setTheme } = useTheme();

  return (
    <ul class={`menu menu-sm w-full ${className} ${classAttr}`}>
      {GROUP_LABELS.map(([group, label]) => (
        <li key={group}>
          <span class="menu-title">{label}</span>
          <ul>
            {themes
              .filter((t) => t.group === group)
              .map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    class={t.id === theme ? 'active' : ''}
                    onClick={() => setTheme(t.id)}
                    data-testid={`theme-option-${t.id}`}
                  >
                    <Swatch colors={t.swatch} />
                    <span class="flex-1 text-left">{t.label}</span>
                    {t.id === theme && <span aria-hidden="true">✓</span>}
                  </button>
                </li>
              ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}

export function ThemeSelector() {
  const menu = useDropdownMenu();

  return (
    <div
      ref={menu.containerRef}
      class={`dropdown dropdown-end dropdown-controlled ${menu.isOpen ? 'dropdown-open' : ''}`}
      data-testid="theme-selector"
    >
      <button
        type="button"
        class="btn btn-ghost btn-sm gap-2"
        aria-label="Change theme"
        aria-haspopup="menu"
        aria-expanded={menu.isOpen}
        data-testid="theme-selector-trigger"
        onClick={menu.toggle}
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          class="h-5 w-5"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="2"
            d="M7 21a4 4 0 01-4-4V5a2 2 0 012-2h4a2 2 0 012 2v12a4 4 0 01-4 4zm0 0h12a2 2 0 002-2v-4a2 2 0 00-2-2h-2.343M11 7.343l1.657-1.657a2 2 0 012.828 0l2.829 2.829a2 2 0 010 2.828l-8.486 8.485M7 17h.01"
          />
        </svg>
        <span class="hidden sm:inline">Theme</span>
      </button>

      <div class="dropdown-content z-[60] mt-3 w-64 max-h-[70vh] overflow-y-auto rounded-box border border-base-300 bg-base-100 p-2 shadow-lg">
        <ThemeMenuList />
      </div>
    </div>
  );
}
