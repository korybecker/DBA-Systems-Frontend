/**
 * frontend/src/api/client.marketing.test.ts
 *
 * API client contract for the marketing send endpoint: the selected current
 * contract ids must travel on the wire so the backend attaches only that subset
 * (null means the historical all-current behavior).
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

import { apiSendMarketingEntry } from './client';

let capturedBody: any = null;

const server = setupServer(
  http.post('/api/marketing/entries/e-1/send', async ({ request }) => {
    capturedBody = await request.json();
    return HttpResponse.json({
      entry_id: 'e-1',
      audience: 'agent',
      queued_count: 1,
      skipped_count: 0,
      skipped: [],
    });
  }),
);

beforeAll(() => server.listen());
afterAll(() => server.close());

beforeEach(() => {
  capturedBody = null;
  localStorage.setItem('access_token', 'test-jwt-token');
});

afterEach(() => {
  localStorage.clear();
});

describe('apiSendMarketingEntry', () => {
  it('sends the selected current contract ids for an agent offer', async () => {
    await apiSendMarketingEntry('e-1', 'agent', null, ['d1', 'd3']);

    expect(capturedBody).toEqual({
      audience: 'agent',
      buyer_ids: null,
      document_ids: ['d1', 'd3'],
    });
  });

  it('sends null document_ids when no subset is selected', async () => {
    await apiSendMarketingEntry('e-1', 'agent');

    expect(capturedBody.document_ids).toBeNull();
  });
});
