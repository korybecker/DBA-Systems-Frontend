/**
 * frontend/src/components/Layout.tsx
 * * Main layout component with DaisyUI top navbar.
 * Provides responsive navigation links and logout functionality.
 */

import { Link, useLocation } from 'wouter-preact';
import { logout } from '../lib/auth';

/**
 * Layout component with top navbar
 */
export function Layout({ children }: { children: preact.ComponentChildren }) {
  const [location] = useLocation();

  // Dynamically determine which tab is active
  const isDashboard = location === '/' || location === '/dashboard';
  const isLeads = location.startsWith('/leads');
  const isAgents = location.startsWith('/agents');
  const isProspects = location.startsWith('/prospects');
  const isCalendar = location.startsWith('/calendar');
  const isAnalytics = location.startsWith('/analytics');
  const isTrash = location.startsWith('/trash');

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
              <li><Link href="/dashboard" class={isDashboard ? "active" : ""}>Dashboard</Link></li>
              <li><Link href="/leads" class={isLeads ? "active" : ""}>Leads</Link></li>
              <li><Link href="/prospects" class={isProspects ? "active" : ""}>Prospects</Link></li>
              <li><Link href="/agents" class={isAgents ? "active" : ""}>Agents</Link></li>
              <li><Link href="/calendar" class={isCalendar ? "active" : ""}>Calendar</Link></li>
              <li><Link href="/analytics" class={isAnalytics ? "active" : ""}>Analytics</Link></li>
              <li><Link href="/trash" class={isTrash ? "active" : ""}>Trash</Link></li>
            </ul>
          </div>
          {/* Logo */}
          <span class="btn btn-ghost text-xl font-bold">DBA System</span>
        </div>
        
        {/* Desktop Menu */}
        <div class="navbar-center hidden lg:flex">
          <ul class="menu menu-horizontal px-1 space-x-2">
            <li><Link href="/dashboard" class={isDashboard ? "active" : ""}>Dashboard</Link></li>
            <li><Link href="/leads" class={isLeads ? "active" : ""}>Leads</Link></li>
            <li><Link href="/prospects" class={isProspects ? "active" : ""}>Prospects</Link></li>
            <li><Link href="/agents" class={isAgents ? "active" : ""}>Agents</Link></li>
            <li><Link href="/calendar" class={isCalendar ? "active" : ""}>Calendar</Link></li>
            <li><Link href="/analytics" class={isAnalytics ? "active" : ""}>Analytics</Link></li>
            <li><Link href="/trash" class={isTrash ? "active" : ""}>Trash</Link></li>
          </ul>
        </div>
        
        {/* Logout */}
        <div class="navbar-end">
          <button onClick={handleLogout} class="btn btn-ghost">
            Logout
          </button>
        </div>
      </div>
      
      {/* Main Content Area */}
      <main class="flex-grow p-4 lg:p-8 max-w-7xl mx-auto w-full">
        {children}
      </main>
    </div>
  );
}