/**
 * frontend/src/api/client.unwrap.test.ts
 *
 * §10 envelope tolerance + §9 centralized error path:
 *
 *   1. unwrapItems normalizes a bare array AND an { items } envelope (and
 *      tolerates null/undefined/absent items) so the five deviating list
 *      endpoints can migrate to the pagination envelope without a frontend
 *      crash — this tolerance ships BEFORE the backend change.
 *   2. The list apiXxx functions that previously hand-unwrapped now return
 *      arrays for both shapes.
 *   3. handleResponse parses `detail.detail` from the problem body instead of
 *      throwing raw JSON text.
 *   4. A 401 still triggers logout() + redirect to /login.
 *
 * msw/node intercepts the single fetch gateway (relative request URLs per the
 * repo's test convention).
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

import {
  apiGetLead,
  apiGetSmsTemplates,
  apiListApiKeys,
  unwrapItems,
  APIError,
} from './client';
import * as auth from '../lib/auth';

const server = setupServer();

beforeAll(() => server.listen());
afterAll(() => server.close());

beforeEach(() => {
  localStorage.setItem('access_token', 'test-jwt-token');
  // jsdom does not implement navigation; stub the location object.
  Object.defineProperty(window, 'location', {
    value: { href: 'http://localhost/' },
    writable: true,
  });
});

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('unwrapItems', () => {
  it('returns a bare array unchanged', () => {
    expect(unwrapItems<number>([1, 2, 3])).toEqual([1, 2, 3]);
  });

  it('unwraps an { items } envelope', () => {
    expect(unwrapItems<{ id: string }>({ items: [{ id: 'a' }] })).toEqual([{ id: 'a' }]);
  });

  it('normalizes null / undefined / missing / non-array items to []', () => {
    expect(unwrapItems(null)).toEqual([]);
    expect(unwrapItems(undefined)).toEqual([]);
    expect(unwrapItems({})).toEqual([]);
    expect(unwrapItems({ items: 'nope' })).toEqual([]);
  });
});

describe('list apiXxx envelope tolerance', () => {
  it('apiListApiKeys returns a bare array', async () => {
    server.use(http.get('/api/api-keys', () => HttpResponse.json([{ id: 'k1' }])));
    const keys = await apiListApiKeys();
    expect(keys.map((k) => k.id)).toEqual(['k1']);
  });

  it('apiListApiKeys returns an { items } envelope', async () => {
    server.use(http.get('/api/api-keys', () => HttpResponse.json({ items: [{ id: 'k1' }] })));
    const keys = await apiListApiKeys();
    expect(keys.map((k) => k.id)).toEqual(['k1']);
  });

  it('apiGetSmsTemplates tolerates a bare array', async () => {
    server.use(
      http.get('/api/sms/templates', () =>
        HttpResponse.json([{ template_key: 'bare', label: 'Bare' }]),
      ),
    );
    const templates = await apiGetSmsTemplates();
    expect(templates.map((t) => t.template_key)).toEqual(['bare']);
  });
});

describe('handleResponse problem-detail parsing', () => {
  it('parses detail.detail from the RFC 7807 problem body', async () => {
    server.use(
      http.get('/api/leads/:id', () =>
        HttpResponse.json(
          {
            detail: {
              type: 'https://dba-system.example.com/errors/lead-not-found',
              title: 'Lead Not Found',
              status: 404,
              detail: 'No lead with that id.',
              instance: '/api/leads/x',
            },
          },
          { status: 404 },
        ),
      ),
    );
    try {
      await apiGetLead('x');
      throw new Error('expected apiGetLead to reject');
    } catch (err) {
      expect(err).toBeInstanceOf(APIError);
      expect((err as APIError).status).toBe(404);
      expect((err as APIError).message).toBe('No lead with that id.');
    }
  });

  it('401 triggers logout() and redirects to /login', async () => {
    server.use(http.get('/api/leads/:id', () => new HttpResponse(null, { status: 401 })));
    const logoutSpy = vi.spyOn(auth, 'logout').mockImplementation(() => {});
    try {
      await apiGetLead('x');
      throw new Error('expected apiGetLead to reject');
    } catch (err) {
      expect((err as APIError).status).toBe(401);
    }
    expect(logoutSpy).toHaveBeenCalled();
    expect(window.location.href).toBe('/login');
  });
});
