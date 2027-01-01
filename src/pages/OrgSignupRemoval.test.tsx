/**
 * frontend/src/pages/OrgSignupRemoval.test.tsx
 *
 * Phase 5F.1B.1 regressions for removal of public organization registration:
 * - Landing shows only the Sign In entry point; no registration controls or
 *   signup modal are rendered and no signup request is issued.
 * - The API client no longer exposes organization signup functionality.
 * - Login and the read-only demo account entry point remain functional.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/preact';

const router = vi.hoisted(() => ({
  setLocation: vi.fn(),
}));

vi.mock('wouter-preact', () => ({
  useLocation: () => ['/', router.setLocation],
}));

import { Landing } from './Landing';
import { Login } from './Login';
import * as client from '../api/client';
import { authState, isDemo, login, logout } from '../lib/auth';

const demoProfile = {
  username: 'demo',
  id: 'op-demo',
  email: null,
  first_name: 'Demo',
  last_name: 'Account',
  role: 'employee',
  manager_id: null,
  manager_name: null,
  prospect_dialer_access: true,
  agent_dialer_access: true,
  buyer_dialer_access: true,
  receives_inbound_calls: false,
  is_demo: true,
  training_required: false,
  training_restricted: false,
  organization: {
    id: 'org-demo-sandbox',
    name: 'Demo Sandbox',
    is_approved: true,
    is_demo: true,
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  logout();
});

afterEach(() => {
  logout();
  vi.unstubAllGlobals();
});

describe('public organization registration removal', () => {
  it('landing page exposes Sign In without public registration controls', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    render(<Landing />);

    const signIn = screen.getByRole('button', { name: 'Sign In' });
    fireEvent.click(signIn);

    expect(router.setLocation).toHaveBeenCalledWith('/login');
    expect(screen.queryByText(/Create Organization/i)).not.toBeInTheDocument();
    expect(screen.queryByTestId('org-signup-modal')).not.toBeInTheDocument();
    expect(screen.queryByText(/Organization Name/i)).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalledWith(
      expect.stringContaining('/api/organizations/signup'),
      expect.anything(),
    );
  });

  it('API client no longer exposes obsolete organization signup functionality', () => {
    expect('apiSignupOrganization' in client).toBe(false);
  });

  it('login page form remains available', () => {
    render(<Login />);

    expect(screen.getByRole('heading', { name: 'DBA System Login' })).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Enter username or email')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Enter password')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign In' })).toBeInTheDocument();
  });

  it('demo account entry point still authenticates and marks the session as demo', async () => {
    const requests: Array<{ url: string; method: string; body: unknown }> = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method || 'GET').toUpperCase();
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) : null;
      requests.push({ url, method, body });

      if (url === '/api/auth/login' && method === 'POST') {
        return new Response(JSON.stringify({
          access_token: 'demo-token',
          token_type: 'Bearer',
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (url === '/api/auth/me' && method === 'GET') {
        return new Response(JSON.stringify(demoProfile), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ detail: 'unexpected request' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    await login('demo', 'demo-password');

    await waitFor(() => {
      expect(authState.value.isAuthenticated).toBe(true);
      expect(authState.value.profile?.username).toBe('demo');
    });
    expect(authState.value.token).toBe('demo-token');
    expect(isDemo.value).toBe(true);
    expect(requests).toContainEqual({
      url: '/api/auth/login',
      method: 'POST',
      body: { username: 'demo', password: 'demo-password' },
    });
    expect(requests.some((r) => r.url.includes('/api/organizations/signup'))).toBe(false);
  });
});
