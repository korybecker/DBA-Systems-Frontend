/**
 * frontend/src/components/Layout.tsx
 * * Main layout component with DaisyUI top navbar — P2 Grouped Dropdowns.
 * Four semantic groups (Pipeline / Execution / Intelligence / System) keep
 * nine+ routes scannable without widening the bar. Domain-scope gating and
 * 401→logout semantics are unchanged (see App.tsx route guards + core/deps).
 */

import { Link, useLocation } from 'wouter-preact';
import { useEffect } from 'preact/hooks';
import { authState, logout, isAdmin, isDemo, canAccessProspects, canAccessAgents, canAccessBuyers, canAccessCalls, operatorDisplayName } from '../lib/auth';
import { trainingContextActive } from '../lib/academy';
import { NotificationBell } from './common/NotificationBell';
import { Badge, Button, ThemeMenuList } from './ui';
import { useSmsNavBadge } from '../hooks/useSmsNavBadge';
import { useCallsNavBadge } from '../hooks/useCallsNavBadge';
import { PostCallHost } from './common/PostCallHost';
import { ActiveCallBar } from './ActiveCallBar';
import { useDropdownMenu } from '../hooks/useDropdownMenu';
import { usePhase4Config } from '../hooks/usePhase4Config';
import { useWorkspaceContext } from '../hooks/useWorkspaceContext';
import { buildNavigationGroups, type NavItem } from '../lib/workspaceNavigation';

function NavLabel({
  item,
  smsUnread,
  callsBadge,
}: {
  item: NavItem;
  smsUnread: number;
  callsBadge: number;
}) {
  const isMessages = item.href === '/messages';
  const isCalls = item.href === '/calls';
  return (
    <>
      {item.label}
      {isMessages && smsUnread > 0 && (
        <Badge
          variant="primary"
          size="xs"
          testId="sms-nav-badge"
          aria-label={`${smsUnread} text conversations need attention`}
        >
          {smsUnread > 99 ? '99+' : smsUnread}
        </Badge>
      )}
      {isCalls && callsBadge > 0 && (
        <Badge
          variant="error"
          size="xs"
          testId="calls-nav-badge"
          aria-label={`${callsBadge} callbacks need attention`}
        >
          {callsBadge > 99 ? '99+' : callsBadge}
        </Badge>
      )}
    </>
  );
}

export function Layout({
  children,
  restricted = false,
}: {
  children: preact.ComponentChildren;
  restricted?: boolean;
}) {
  if (restricted) {
    return <TrainingShell>{children}</TrainingShell>;
  }
  return <FullLayout>{children}</FullLayout>;
}

/**
 * Minimal shell for training-restricted employees: no production navigation,
 * no SMS polling, no notification API calls. Only DBA Academy material,
 * account theme/logout, and a persistent Training Mode indicator.
 */
function TrainingShell({ children }: { children: preact.ComponentChildren }) {
  const profile = authState.value.profile;
  const displayName = operatorDisplayName.value;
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
      <div class="navbar bg-base-100 shadow-sm sticky top-0 z-50">
        <div class="navbar-start">
          <span class="btn btn-ghost text-xl font-bold">DBA Academy</span>
          <Badge variant="warning" size="sm" className="ml-2" testId="training-mode-badge">
            Training Mode
          </Badge>
        </div>
        <div class="navbar-end">
          <div class="dropdown dropdown-end">
            <button
              type="button"
              class="btn btn-ghost btn-circle avatar placeholder"
              aria-label="Account menu"
              data-testid="account-menu-trigger"
            >
              <div class="w-10 rounded-full bg-primary text-primary-content">
                <span class="text-sm font-semibold">{initials}</span>
              </div>
            </button>
            <ul class="menu menu-sm dropdown-content mt-3 z-[60] w-64 rounded-box border border-base-300 bg-base-100 p-2 shadow-lg">
              <li class="menu-title">
                <span class="text-base-content font-semibold">{displayName}</span>
                {profile?.email && (
                  <span class="text-xs text-base-content/60">{profile.email}</span>
                )}
              </li>
              <li>
                <details>
                  <summary>Themes</summary>
                  <div class="max-h-[50vh] overflow-y-auto">
                    <ThemeMenuList />
                  </div>
                </details>
              </li>
              <li class="my-1 border-t border-base-300" aria-hidden="true"></li>
              <li>
                <button type="button" onClick={handleLogout} data-testid="training-logout">
                  Log out
                </button>
              </li>
            </ul>
          </div>
        </div>
      </div>
      <div
        class="bg-warning/20 border-b border-warning/40 text-center text-sm py-2 px-4 text-base-content"
        role="status"
        data-testid="training-mode-banner"
      >
        Training Mode — production features are locked until your required DBA Academy training is complete.
      </div>
      <main class="flex-grow p-4 lg:p-8 max-w-7xl mx-auto w-full">{children}</main>
    </div>
  );
}

function FullLayout({ children }: { children: preact.ComponentChildren }) {
  const phase4 = usePhase4Config();
  const workspaceState = useWorkspaceContext({ revalidate: true });
  const [location] = useLocation();
  // Shell-only badges/widgets are scoped to the surfaces the operator can
  // access so capability-only or domain-less roles do not call hidden module
  // endpoints (messages/calls/post-call).
  const anyDomainAccess = canAccessProspects.value || canAccessAgents.value || canAccessBuyers.value;
  const smsUnread = useSmsNavBadge(anyDomainAccess);
  const callsNavSummary = useCallsNavBadge(canAccessCalls.value);
  const callsBadge = callsNavSummary.badge ?? 0;
  const mobileMenu = useDropdownMenu();
  const accountMenu = useDropdownMenu();

  useEffect(() => {
    const handleDocumentClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      // Target only the desktop navbar details to avoid breaking mobile accordions
      const openDetails = document.querySelectorAll('.navbar-center details[open]');
      
      openDetails.forEach((details) => {
        // If the click happened outside this specific dropdown, close it
        if (!details.contains(target)) {
          details.removeAttribute('open');
        }
      });
    };
    
    document.addEventListener('click', handleDocumentClick);
    return () => document.removeEventListener('click', handleDocumentClick);
  }, []);

  const groups = buildNavigationGroups(
    workspaceState.hasData && workspaceState.data.enabled ? workspaceState.data : null,
    {
      phase4Enabled: phase4.enabled,
      canAccessProspects: canAccessProspects.value,
      canAccessAgents: canAccessAgents.value,
      canAccessBuyers: canAccessBuyers.value,
      canAccessCalls: canAccessCalls.value,
      isAdmin: isAdmin.value,
      canViewTeamMetrics: isAdmin.value || authState.value.profile?.role === 'manager',
    },
    location,
  );

  const profile = authState.value.profile;
  const displayName = operatorDisplayName.value;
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
          <div
            ref={mobileMenu.containerRef}
            class={`dropdown dropdown-controlled ${mobileMenu.isOpen ? 'dropdown-open' : ''}`}
          >
            <button
              type="button"
              class="btn btn-ghost lg:hidden"
              aria-label="Toggle navigation menu"
              aria-haspopup="menu"
              aria-expanded={mobileMenu.isOpen}
              data-testid="mobile-nav-trigger"
              onClick={mobileMenu.toggle}
            >
              <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h8m-8 6h16" />
              </svg>
            </button>
            <ul class="menu menu-sm dropdown-content mt-3 z-[1] p-2 shadow bg-base-100 rounded-box w-64">
              {groups.map((group) => (
                group.display === 'link' ? (
                  group.items.map((item) => (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        class={item.isActive(location) ? 'active' : ''}
                        onClick={mobileMenu.close}
                        data-testid={item.testId ? `mobile-${item.testId}` : undefined}
                      >
                        <NavLabel item={item} smsUnread={smsUnread} callsBadge={callsBadge} />
                      </Link>
                    </li>
                  ))
                ) : (
                  <li key={group.id}>
                    <details open>
                      <summary
                        class="font-semibold text-base-content/70"
                        data-testid={group.testId ? `mobile-${group.testId}` : undefined}
                      >
                        {group.mobileLabel || group.label}
                      </summary>
                      <ul>
                        {group.items.map((item) => (
                          <li key={item.href}>
                            <Link
                              href={item.href}
                              class={item.isActive(location) ? 'active' : ''}
                              onClick={mobileMenu.close}
                              data-testid={item.testId ? `mobile-${item.testId}` : undefined}
                            >
                              <NavLabel item={item} smsUnread={smsUnread} callsBadge={callsBadge} />
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </details>
                  </li>
                )
              ))}
            </ul>
          </div>
          {/* Logo */}
          <span class="btn btn-ghost text-xl font-bold">DBA System</span>
        </div>

        {/* Desktop Menu — grouped dropdowns */}
        <div class="navbar-center hidden lg:flex">
          <ul class="menu menu-horizontal px-1 gap-1">
            {groups.map((group) => (
              group.display === 'link' ? (
                group.items.map((item) => (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      class={item.isActive(location) ? 'active bg-base-200 font-semibold' : ''}
                      data-testid={item.testId}
                    >
                      <NavLabel item={item} smsUnread={smsUnread} callsBadge={callsBadge} />
                    </Link>
                  </li>
                ))
              ) : (
                <li key={group.id}>
                  <details>
                    <summary
                      class={group.items.some((item) => item.isActive(location)) ? 'active bg-base-200 font-semibold' : ''}
                      data-testid={group.testId}
                    >
                      {group.label}
                    </summary>
                    <ul class="p-2 bg-base-100 rounded-box shadow-lg border border-base-300 min-w-44">
                      {group.items.map((item) => (
                        <li key={item.href}>
                          <Link
                            href={item.href}
                            class={item.isActive(location) ? 'active' : ''}
                            data-testid={item.testId}
                            onClick={(e) => {
                              // Find the parent details element and close it
                              const details = (e.target as HTMLElement).closest('details');
                              if (details) details.removeAttribute('open');
                            }}
                          >
                            <NavLabel item={item} smsUnread={smsUnread} callsBadge={callsBadge} />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </details>
                </li>
              )
            ))}
          </ul>
        </div>

        {/* Notification bell + Account dropdown — avatar with identity, Themes, Settings, Log out */}
        <div class="navbar-end">
          <NotificationBell />
          <div
            ref={accountMenu.containerRef}
            class={`dropdown dropdown-end dropdown-controlled ${accountMenu.isOpen ? 'dropdown-open' : ''}`}
          >
            <button
              type="button"
              class="btn btn-ghost btn-circle avatar placeholder"
              aria-label="Account menu"
              aria-haspopup="menu"
              aria-expanded={accountMenu.isOpen}
              data-testid="account-menu-trigger"
              onClick={accountMenu.toggle}
            >
              <div class="w-10 rounded-full bg-primary text-primary-content">
                <span class="text-sm font-semibold">{initials}</span>
              </div>
            </button>
            <ul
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
                  <div class="max-h-[50vh] overflow-y-auto">
                    <ThemeMenuList />
                  </div>
                </details>
              </li>
              <li>
                <Link
                  href="/settings"
                  class={location.startsWith('/settings') ? 'active' : ''}
                  onClick={accountMenu.close}
                >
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

      {/* Read-only demo account banner */}
      {isDemo.value && (
        <div
          class="bg-warning text-warning-content text-center text-sm py-2 px-4"
          role="status"
          data-testid="demo-mode-banner"
        >
          Demo account — you are viewing sample data only. Calling, texting, and email sending are disabled.
        </div>
      )}

      {/* Persistent isolated-training indicator while a practical exercise or
          assessment workspace is active (e.g. admin/qualified preview). */}
      {trainingContextActive.value && (
        <div
          class="bg-info/20 border-b border-info/40 text-center text-sm py-2 px-4 text-base-content"
          role="status"
          data-testid="training-mode-banner"
        >
          Training Mode — isolated practice environment. Actions only affect your dummy training data.
        </div>
      )}

      {/* Recoverable workspace-context failure/revalidation warning. An initial
          failure also renders a full error state on dashboard/workspace routes;
          this banner keeps retry available from any authenticated page. */}
      {workspaceState.error && !workspaceState.isolated && (
        <div
          class="bg-error/10 border-b border-error/30 px-4 py-2 text-sm"
          role="alert"
          data-testid="workspace-context-error-banner"
        >
          <div class="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
            <span>
              Workspace navigation could not be refreshed: {workspaceState.error}
            </span>
            <Button
              size="xs"
              variant="ghost"
              onClick={() => { void workspaceState.retry(); }}
              disabled={workspaceState.loading}
              data-testid="workspace-context-banner-retry"
            >
              {workspaceState.loading ? 'Retrying...' : 'Retry'}
            </Button>
          </div>
        </div>
      )}

      {/* Main Content Area — Phase 3 work/inventory pages use available desktop width */}
      <main
        class={`flex-grow p-4 lg:p-8 mx-auto w-full ${
          location.startsWith('/work') || location.startsWith('/inventory') ||
          location.startsWith('/analytics') || location.startsWith('/performance') ||
          location.startsWith('/deals')
            ? 'max-w-[1800px]'
            : 'max-w-7xl'
        }`}
      >
        {children}
      </main>
      <ActiveCallBar />
      {canAccessCalls.value && <PostCallHost />}
    </div>
  );
}
