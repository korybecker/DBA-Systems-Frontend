/**
 * frontend/src/components/Layout.tsx
 * * Main layout component with DaisyUI top navbar.
 * Provides responsive navigation links, the global ThemeSelector, and
 * logout functionality.
 */

import { Link, useLocation } from 'wouter-preact';
import { logout, isAdmin, operatorDisplayName } from '../lib/auth';
import { Button, ThemeSelector } from './ui';

const NAV_ITEMS = [
  { href: '/dashboard', label: 'Dashboard', isActive: (loc: string) => loc === '/' || loc === '/dashboard' },
  { href: '/leads', label: 'Leads', isActive: (loc: string) => loc.startsWith('/leads') },
  { href: '/prospects', label: 'Prospects', isActive: (loc: string) => loc.startsWith('/prospects') },
  { href: '/agents', label: 'Agents', isActive: (loc: string) => loc.startsWith('/agents') },
  { href: '/calendar', label: 'Calendar', isActive: (loc: string) => loc.startsWith('/calendar') },
  { href: '/analytics', label: 'Analytics', isActive: (loc: string) => loc.startsWith('/analytics') },
  { href: '/trash', label: 'Trash', isActive: (loc: string) => loc.startsWith('/trash') },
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

  // The Team page is ADMIN-only; keep it hidden from cold callers entirely.
  const navItems = isAdmin.value ? [...NAV_ITEMS, ...ADMIN_NAV_ITEMS] : NAV_ITEMS;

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

        {/* Theme Selector + Logout */}
        <div class="navbar-end gap-1">
          {operatorDisplayName.value && (
            <span class="text-sm text-base-content/60 hidden xl:inline">
              {operatorDisplayName.value}
            </span>
          )}
          <ThemeSelector />
          <Button variant="ghost" onClick={handleLogout}>
            Logout
          </Button>
        </div>
      </div>

      {/* Main Content Area */}
      <main class="flex-grow p-4 lg:p-8 max-w-7xl mx-auto w-full">
        {children}
      </main>
    </div>
  );
}
