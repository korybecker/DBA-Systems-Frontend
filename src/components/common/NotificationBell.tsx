/**
 * frontend/src/components/common/NotificationBell.tsx
 *
 * Navbar bell widget (rendered by Layout.tsx beside the account avatar):
 * unread-count badge + dropdown panel with the latest feed rows, mark-read on
 * click, and a "Mark all read" action. All state lives in
 * hooks/useNotifications; this component is the pure-ish wiring + DaisyUI
 * surface (dropdown markup matches the account menu pattern).
 *
 * Items deep-link via wouter Link when the backend supplies a route, and
 * clicking an unread row marks it read (optimistic, backend-enforced).
 */

import { Link } from 'wouter-preact';
import { useNotifications } from '../../hooks/useNotifications';
import { useDropdownMenu } from '../../hooks/useDropdownMenu';
import { formatDateTimeShort } from '../../lib/format';
import { Button, EmptyState } from '../ui';

export function NotificationBell() {
  const { items, unreadCount, isLoading, error, markRead, markAllRead } = useNotifications();
  const menu = useDropdownMenu();

  const badge = unreadCount > 99 ? '99+' : String(unreadCount);

  return (
    <div
      ref={menu.containerRef}
      class={`dropdown dropdown-end dropdown-controlled ${menu.isOpen ? 'dropdown-open' : ''}`}
    >
      <button
        type="button"
        class="btn btn-ghost btn-circle"
        aria-label="Notifications"
        aria-haspopup="menu"
        aria-expanded={menu.isOpen}
        data-testid="notifications-bell"
        onClick={menu.toggle}
      >
        <div class="indicator">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            class="h-5 w-5"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            aria-hidden="true"
          >
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
            />
          </svg>
          {unreadCount > 0 && (
            <span class="badge badge-error badge-sm indicator-item" data-testid="notifications-unread-badge">
              {badge}
            </span>
          )}
        </div>
      </button>

      <div
        class="card card-compact dropdown-content notification-panel mt-3 z-[60] w-96 max-w-[92vw] rounded-box border border-base-300 bg-base-100 shadow-lg"
      >
        {/* Panel header */}
        <div class="flex items-center justify-between border-b border-base-300 px-4 py-3">
          <span class="font-semibold text-base-content">Notifications</span>
          {unreadCount > 0 && (
            <Button size="xs" variant="ghost" onClick={markAllRead} data-testid="notifications-mark-all">
              Mark all read
            </Button>
          )}
        </div>

        {/* Feed body */}
        <div class="max-h-96 overflow-y-auto">
          {error && (
            <p class="px-4 py-3 text-sm text-base-content/60" role="alert">
              {error}
            </p>
          )}
          {!error && !isLoading && items.length === 0 && (
            <EmptyState>You're all caught up.</EmptyState>
          )}
          {!error &&
            items.map((notification) => {
              const body = (
                <div
                  class={`flex flex-col gap-0.5 border-b border-base-200 px-4 py-3 hover:bg-base-200/60 ${
                    notification.read_at === null ? 'bg-base-200/40' : ''
                  }`}
                >
                  <div class="flex items-start justify-between gap-2">
                    <span class={`text-sm font-semibold ${notification.read_at === null ? 'text-base-content' : 'text-base-content/70'}`}>
                      {notification.title}
                    </span>
                    {notification.read_at === null && (
                      <span class="mt-1 h-2 w-2 shrink-0 rounded-full bg-primary" aria-label="Unread" />
                    )}
                  </div>
                  <span class="text-xs text-base-content/60">{notification.body}</span>
                  <span class="mt-1 text-[11px] text-base-content/40">
                    {formatDateTimeShort(notification.created_at)}
                  </span>
                </div>
              );

              if (notification.link) {
                return (
                  <Link
                    key={notification.id}
                    href={notification.link}
                    onClick={() => {
                      if (notification.read_at === null) markRead(notification);
                      menu.close();
                    }}
                  >
                    {body}
                  </Link>
                );
              }
              return (
                <button
                  key={notification.id}
                  type="button"
                  class="w-full text-left"
                  onClick={() => {
                    if (notification.read_at === null) markRead(notification);
                  }}
                >
                  {body}
                </button>
              );
            })}
        </div>

        {/* Panel footer — full preferences live in Settings */}
        <div class="border-t border-base-300 p-2">
          <Link
            href="/settings?tab=notifications"
            class="btn btn-ghost btn-sm w-full"
            onClick={menu.close}
          >
            Notification settings
          </Link>
        </div>
      </div>
    </div>
  );
}
