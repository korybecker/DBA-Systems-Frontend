/**
 * frontend/src/api/client.sms.test.ts
 *
 * API client contract for the SMS endpoints:
 *
 *   1. apiSendSms posts the Bearer JWT + wire-format body and returns the
 *      typed SmsMessage on success.
 *   2. A 403 opted-out surfaces the backend's RFC 7807 detail message.
 *   3. A 401 triggers logout() + redirect to /login (handleResponse contract).
 *
 * msw/node intercepts the single fetch gateway (relative request URLs per
 * the repo's test convention).
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

import {
  apiCreateSmsTemplate,
  apiDeleteSmsTemplate,
  apiGetSmsTemplates,
  apiSendSms,
  apiUpdateSmsTemplate,
  APIError,
} from './client';
import * as auth from '../lib/auth';

let capturedHeaders: Headers | null = null;
let capturedBody: any = null;
let mode: 'ok' | '403' | '401' = 'ok';

const server = setupServer(
  http.post('/api/sms', async ({ request }) => {
    capturedHeaders = request.headers;
    capturedBody = await request.json();
    if (mode === '403') {
      return HttpResponse.json(
        {
          detail: {
            type: 'https://dba-system.example.com/errors/sms-opted-out',
            title: 'Contact Opted Out',
            status: 403,
            detail: 'This contact opted out — texting and calling are blocked; they must reply START/YES to re-enable.',
            instance: '/api/sms',
          },
        },
        { status: 403 },
      );
    }
    if (mode === '401') {
      return new HttpResponse(null, { status: 401 });
    }
    return HttpResponse.json({
      id: 'm-1',
      conversation_id: 'conv-1',
      direction: 'outbound',
      body: 'Hello John!',
      status: 'sent',
      created_at: '2026-08-20T14:00:00.000Z',
    });
  }),
);

beforeAll(() => server.listen());
afterAll(() => server.close());

beforeEach(() => {
  capturedHeaders = null;
  capturedBody = null;
  mode = 'ok';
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

describe('apiSendSms', () => {
  it('posts the Bearer JWT and wire body, returning the typed message', async () => {
    const message = await apiSendSms('prospect', 'lead-1', 'Hello John!');

    expect(message.id).toBe('m-1');
    expect(message.direction).toBe('outbound');
    expect(capturedHeaders?.get('Authorization')).toBe('Bearer test-jwt-token');
    expect(capturedBody).toEqual({
      entity_kind: 'prospect',
      entity_id: 'lead-1',
      body: 'Hello John!',
    });
  });

  it('surfaces the RFC 7807 detail message on 403 opted-out', async () => {
    mode = '403';
    try {
      await apiSendSms('prospect', 'lead-1', 'Hello!');
      throw new Error('expected apiSendSms to reject');
    } catch (err) {
      expect(err).toBeInstanceOf(APIError);
      expect((err as APIError).status).toBe(403);
      expect((err as APIError).message).toContain('opted out');
    }
  });

  it('401 triggers logout() and redirects to /login', async () => {
    mode = '401';
    const logoutSpy = vi.spyOn(auth, 'logout').mockImplementation(() => {});
    try {
      await apiSendSms('prospect', 'lead-1', 'Hello!');
      throw new Error('expected apiSendSms to reject');
    } catch (err) {
      expect((err as APIError).status).toBe(401);
    }
    expect(logoutSpy).toHaveBeenCalled();
    expect(window.location.href).toBe('/login');
  });
});

describe('SMS template registry endpoints', () => {
  const sampleTemplate = {
    id: 'tpl-1',
    organization_id: null,
    template_key: 'homeowner_offer',
    label: 'Homeowner offer inquiry',
    audience: 'prospect',
    body: '{Hi} {{homeowner_name}} Reply STOP.',
    version: 1,
    is_active: true,
    created_at: '2026-08-20T14:00:00.000Z',
    updated_at: '2026-08-20T14:00:00.000Z',
  };

  it('unwraps the {items} list envelope', async () => {
    server.use(
      http.get('/api/sms/templates', () =>
        HttpResponse.json({ items: [sampleTemplate] }),
      ),
    );
    const templates = await apiGetSmsTemplates();
    expect(templates).toHaveLength(1);
    expect(templates[0].template_key).toBe('homeowner_offer');
  });

  it('creates a template and posts the wire body', async () => {
    let body: any = null;
    server.use(
      http.post('/api/sms/templates', async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ ...sampleTemplate, template_key: 'custom_x' }, { status: 201 });
      }),
    );
    const created = await apiCreateSmsTemplate({
      template_key: 'custom_x',
      label: 'Custom X',
      audience: 'agent',
      body: '{Hi} {{agent_name}} Reply STOP.',
    });
    expect(created.template_key).toBe('custom_x');
    expect(body).toEqual({
      template_key: 'custom_x',
      label: 'Custom X',
      audience: 'agent',
      body: '{Hi} {{agent_name}} Reply STOP.',
    });
  });

  it('patches a template by key', async () => {
    let body: any = null;
    server.use(
      http.patch('/api/sms/templates/homeowner_offer', async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ ...sampleTemplate, label: 'Renamed' });
      }),
    );
    const updated = await apiUpdateSmsTemplate('homeowner_offer', { label: 'Renamed' });
    expect(updated.label).toBe('Renamed');
    expect(body).toEqual({ label: 'Renamed' });
  });

  it('deletes (retires) a template', async () => {
    let called = false;
    server.use(
      http.delete('/api/sms/templates/homeowner_offer', () => {
        called = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    await apiDeleteSmsTemplate('homeowner_offer');
    expect(called).toBe(true);
  });
});
