/**
 * frontend/src/pages/Trash.test.tsx
 *
 * Trash page — Buyers section contracts:
 *   1. Admin sees the Buyers tab; it lists soft-deleted buyers from
 *      GET /api/buyers/trash with Name / Email / Phone columns, and the
 *      restore / delete-selected / empty-trash actions hit the buyer bulk
 *      endpoints with the selected ids.
 *   2. A buyer-only operator (no prospect/agent scope) sees only the Buyers
 *      and Events tabs and lands on the Buyers section without probing the
 *      hidden domains' trash endpoints.
 *   3. A failed section load renders the standardized error Alert instead of
 *      claiming the trash is empty.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

import { Trash } from './Trash';
import { authState, type OperatorProfile } from '../lib/auth';
import type { Buyer } from '../lib/types';

function makeBuyer(overrides: Partial<Buyer> = {}): Buyer {
  return {
    id: 'b-1',
    organization_id: 'org-1',
    full_name: 'Macon Buyer',
    phone: '4785550100',
    email: null,
    source: 'import',
    buyer_type: 'buyer',
    is_nationwide: false,
    facebook_url: null,
    list_id: 'list-macon',
    no_answer_count: 0,
    last_contacted_at: null,
    last_inbound_call_at: null,
    call_count: 0,
    answered_count: 0,
    markets: [],
    created_at: '2026-12-01T00:00:00+00:00',
    updated_at: '2026-12-01T00:00:00+00:00',
    ...overrides,
  };
}

function emptyPage() {
  return HttpResponse.json({ items: [], total: 0, page: 1, per_page: 50, pages: 1 });
}

function setProfile(
  role: OperatorProfile['role'],
  scopes: { prospect: boolean; agent: boolean; buyer: boolean },
) {
  const profile: OperatorProfile = {
    username: 'operator',
    id: 'op-1',
    email: null,
    first_name: 'Test',
    last_name: 'User',
    role,
    manager_id: null,
    manager_name: null,
    prospect_dialer_access: scopes.prospect,
    agent_dialer_access: scopes.agent,
    buyer_dialer_access: scopes.buyer,
    organization: { id: 'org-1', name: 'Org', is_approved: true },
  };
  authState.value = {
    isAuthenticated: true,
    token: 'test-token',
    username: profile.username,
    profile,
  };
}

const calls = {
  listBuyers: 0,
  restore: [] as string[][],
  deleteSelected: [] as string[][],
  empty: 0,
};

const server = setupServer(
  // Default sections are empty so switching to Buyers is deterministic.
  http.get('/api/leads/trash', () => emptyPage()),
  http.get('/api/agents/trash', () => emptyPage()),
  http.get('/api/events/trash', () => emptyPage()),
  http.get('/api/buyers/trash', () => {
    calls.listBuyers += 1;
    const items = [makeBuyer()];
    return HttpResponse.json({
      items,
      total: items.length,
      page: 1,
      per_page: 50,
      pages: 1,
    });
  }),
  http.post('/api/buyers/trash/bulk-restore', async ({ request }) => {
    const body = (await request.json()) as { ids: string[] };
    calls.restore.push(body.ids);
    return HttpResponse.json({ restored_count: body.ids.length });
  }),
  http.post('/api/buyers/trash/bulk-permanent-delete', async ({ request }) => {
    const body = (await request.json()) as { ids: string[] };
    calls.deleteSelected.push(body.ids);
    return HttpResponse.json({ deleted_count: body.ids.length });
  }),
  http.post('/api/buyers/trash/empty', () => {
    calls.empty += 1;
    return HttpResponse.json({ deleted_count: 1 });
  }),
);

beforeAll(() => server.listen());
afterAll(() => server.close());
afterEach(() => server.resetHandlers());

beforeEach(() => {
  calls.listBuyers = 0;
  calls.restore = [];
  calls.deleteSelected = [];
  calls.empty = 0;
  setProfile('admin', { prospect: true, agent: true, buyer: true });
});

describe('Trash page — Buyers section', () => {
  it('lists trashed buyers and routes restore / delete / empty to buyer endpoints', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    try {
      render(<Trash />);

      fireEvent.click(screen.getByRole('button', { name: 'Buyers' }));
      await screen.findByText('Macon Buyer');
      expect(screen.getByText('4785550100')).toBeInTheDocument();
      expect(screen.getByText('—')).toBeInTheDocument();

      // Select the single row (first checkbox is the select-all header).
      fireEvent.click(screen.getAllByRole('checkbox')[1]);

      fireEvent.click(screen.getByRole('button', { name: 'Restore Selected' }));
      await waitFor(() => expect(calls.restore).toEqual([['b-1']]));

      // Selection resets after the refetch; wait for the table to return.
      await screen.findByText('Macon Buyer');
      fireEvent.click(screen.getAllByRole('checkbox')[1]);
      fireEvent.click(screen.getByRole('button', { name: 'Delete Selected' }));
      await waitFor(() => expect(calls.deleteSelected).toEqual([['b-1']]));

      await screen.findByText('Macon Buyer');
      fireEvent.click(screen.getByRole('button', { name: 'Empty Trash' }));
      await waitFor(() => expect(calls.empty).toBe(1));
      expect(confirmSpy).toHaveBeenCalled();
    } finally {
      confirmSpy.mockRestore();
    }
  });

  it('buyer-only operator lands on Buyers and never sees other domain tabs', async () => {
    setProfile('employee', { prospect: false, agent: false, buyer: true });
    render(<Trash />);

    expect(await screen.findByText('Macon Buyer')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Buyers' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Events' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Leads' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Prospects' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Agents' })).not.toBeInTheDocument();
    expect(calls.listBuyers).toBe(1);
  });

  it('renders an error Alert when the buyers trash fetch fails', async () => {
    server.use(
      http.get('/api/buyers/trash', () =>
        HttpResponse.json(
          {
            type: 'https://dba-system.example.com/errors/internal-error',
            title: 'Internal Server Error',
            status: 500,
            detail: 'Buyer trash unavailable',
            instance: '/api/buyers/trash',
          },
          { status: 500 },
        ),
      ),
    );
    render(<Trash />);

    fireEvent.click(screen.getByRole('button', { name: 'Buyers' }));
    expect(await screen.findByText('Buyer trash unavailable')).toBeInTheDocument();
    expect(screen.queryByText('Trash is empty.')).not.toBeInTheDocument();
  });
});
