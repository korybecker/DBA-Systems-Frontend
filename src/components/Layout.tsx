/**
 * frontend/src/components/Layout.tsx
 * * Main layout component with DaisyUI top navbar.
 * Provides responsive navigation links and the account dropdown (circle
 * avatar, right side): operator identity, Themes submenu, Settings link,
 * and Log out.
 */

import { Link, useLocation } from 'wouter-preact';
import { authState, logout, isAdmin, canAccessProspects, canAccessAgents, operatorDisplayName } from '../lib/auth';
import { ThemeMenuList } from './ui';

// `show` predicates hide nav items the operator's domain scopes exclude —
// the matching routes are also guarded in App.tsx, and the backend enforces
// the same scopes (defense in depth; the nav filter is pure UX).
const NAV_ITEMS = [
  { href: '/dashboard', label: 'Dashboard', isActive: (loc: string) => loc === '/' || loc === '/dashboard', show: () => true },
  { href: '/leads', label: 'Leads', isActive: (loc: string) => loc.startsWith('/leads'), show: () => canAccessProspects.value },
  { href: '/prospects', label: 'Prospects', isActive: (loc: string) => loc.startsWith('/prospects'), show: () => canAccessProspects.value },
  { href: '/agents', label: 'Agents', isActive: (loc: string) => loc.startsWith('/agents'), show: () => canAccessAgents.value },
  { href: '/calendar', label: 'Calendar', isActive: (loc: string) => loc.startsWith('/calendar'), show: () => true },
  { href: '/analytics', label: 'Analytics', isActive: (loc: string) => loc.startsWith('/analytics'), show: () => true },
  { href: '/trash', label: 'Trash', isActive: (loc: string) => loc.startsWith('/trash'), show: () => canAccessProspects.value || canAccessAgents.value },
];

const ADMIN_NAV_ITEMS = [
  { href: '/admin/team', label: 'Team', isActive: (loc: string) => loc.startsWith('/admin/team') },
  { href: '/admin/billing', label: 'Billing', isActive: (loc: string) => loc.startsWith('/admin/billing') },
];

/**
 * Layout component with top navbar
 */
export function Layout({ children }: { children: preact.ComponentChildren }) {
  const [location] = useLocation();

  // The Team/Billing pages are admin-only; scope-excluded items stay hidden
  // entirely rather than rendering pages that would 403.
  const navItems = [
    ...NAV_ITEMS.filter((item) => item.show()),
    ...(isAdmin.value ? ADMIN_NAV_ITEMS : []),
  ];

  const profile = authState.value.profile;
  const displayName = operatorDisplayName.value;
  // Circle-avatar initials: first+last name letters, falling back to the
  // first two username characters so the avatar is never empty.
  const initials = profile
    ? (`${profile.first_name?.[0] ?? ''}${profile.last_name?.[0] ?? ''}`.toUpperCase()
        || profile.username.slice(0, 2).toUpperCase())
    : '?';

  const handleLogout = () => {
    logout();
    window.location.href = '/login';
  };

  return (
    <div class="min-h-screen bg-base-200 flex flex-col">
      {/* Top Navbar */}
      <div class="navbar bg-base-100 shadow-sm sticky top-0 z-50">
        <div class="navbar-start">
          {/* Mobile Hamburger Menu */}
          <div class="dropdown">
            <div tabIndex={0} role="button" class="btn btn-ghost lg:hidden">
              <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h8m-8 6h16" />
              </svg>
            </div>
            <ul tabIndex={0} class="menu menu-sm dropdown-content mt-3 z-[1] p-2 shadow bg-base-100 rounded-box w-52">
              {navItems.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} class={item.isActive(location) ? 'active' : ''}>
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          {/* Logo */}
          <span class="btn btn-ghost text-xl font-bold">DBA System</span>
        </div>

        {/* Desktop Menu */}
        <div class="navbar-center hidden lg:flex">
          <ul class="menu menu-horizontal px-1 space-x-2">
            {navItems.map((item) => (
              <li key={item.href}>
                <Link href={item.href} class={item.isActive(location) ? 'active' : ''}>
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        {/* Account dropdown — circle avatar with identity, Themes, Settings, Log out */}
        <div class="navbar-end">
          <div class="dropdown dropdown-end">
            <div
              tabIndex={0}
              role="button"
              class="btn btn-ghost btn-circle avatar placeholder"
              aria-label="Account menu"
              data-testid="account-menu-trigger"
            >
              <div class="w-10 rounded-full bg-primary text-primary-content">
                <span class="text-sm font-semibold">{initials}</span>
              </div>
            </div>
            <ul
              tabIndex={0}
              class="menu menu-sm dropdown-content mt-3 z-[60] w-64 rounded-box border border-base-300 bg-base-100 p-2 shadow-lg"
            >
              <li class="menu-title">
                <span class="text-base-content font-semibold">{displayName}</span>
                {profile?.email && (
                  <span class="text-xs text-base-content/60">{profile.email}</span>
                )}
              </li>
              <li>
                <details>
                  <summary>Themes</summary>
                  {/* Nested menu list; scrollable so all registered themes
                      stay reachable inside the fixed dropdown panel. */}
                  <div class="max-h-[50vh] overflow-y-auto">
                    <ThemeMenuList />
                  </div>
                </details>
              </li>
              <li>
                <Link href="/settings" class={location.startsWith('/settings') ? 'active' : ''}>
                  Settings
                </Link>
              </li>
              <li class="my-1 border-t border-base-300" aria-hidden="true"></li>
              <li>
                <button type="button" onClick={handleLogout}>
                  Log out
                </button>
              </li>
            </ul>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <main class="flex-grow p-4 lg:p-8 max-w-7xl mx-auto w-full">
        {children}
      </main>
    </div>
  );
}
