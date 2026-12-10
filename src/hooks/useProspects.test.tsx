/**
 * frontend/src/hooks/useProspects.test.tsx
 *
 * A4 §3/§5 contract for the Prospects list fetches:
 *
 *   1. The two Facebook queues (inbound + dialable no-answer) omit the
 *      stage='Prospect' filter, so leads created directly in 'Ingested' by the
 *      Meta webhook still appear on the Prospects page.
 *   2. Every other list keeps the stage='Prospect' filter (no global change).
 *   3. FACEBOOK_DIAL_LISTS covers both Facebook queues.
 *   4. prospect-facebook-no-answer-list is NOT in PROSPECT_BATCH_TEXT_LISTS —
 *      membership would hide its Dial button, defeating Option B.
 *
 * msw/node intercepts the single fetch gateway; the hook is rendered with a
 * wouter Router wrapper because it reads useLocation.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/preact';
import { Router } from 'wouter-preact';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ComponentChildren } from 'preact';

import {
  FACEBOOK_DIAL_LISTS,
  FACEBOOK_LIST_ID,
  FACEBOOK_NO_ANSWER_LIST_ID,
} from '../api/client';
import { PROSPECT_BATCH_TEXT_LISTS, useProspects } from './useProspects';

const leadRequestUrls: string[] = [];

const server = setupServer(
  http.get('/api/prospects/lists', () => HttpResponse.json([])),
  // The market dropdown is loaded eagerly alongside the list shell.
  http.get('/api/markets', () => HttpResponse.json([])),
  http.get('/api/leads', ({ request }) => {
    leadRequestUrls.push(request.url);
    return HttpResponse.json({ items: [], total: 0, page: 1, per_page: 50, pages: 1 });
  }),
);

beforeAll(() => server.listen());
afterAll(() => server.close());
afterEach(() => {
  server.resetHandlers();
  leadRequestUrls.length = 0;
});

const wrapper = ({ children }: { children: ComponentChildren }) => <Router>{children}</Router>;

async function lastUrlForList(listId: string): Promise<string> {
  const { result } = renderHook(() => useProspects(), { wrapper });
  // First settle is the initial All-Prospects fetch (activeListId = null).
  await waitFor(() => expect(result.current.isLoading).toBe(false));

  act(() => result.current.onSelectList(listId));

  await waitFor(() =>
    expect(leadRequestUrls.some((u) => u.includes(`list_id=${listId}`))).toBe(true),
  );
  const matches = leadRequestUrls.filter((u) => u.includes(`list_id=${listId}`));
  return matches[matches.length - 1];
}

describe('useProspects Facebook queue fetches', () => {
  it('covers both Facebook queues in FACEBOOK_DIAL_LISTS', () => {
    expect(FACEBOOK_DIAL_LISTS.has(FACEBOOK_LIST_ID)).toBe(true);
    expect(FACEBOOK_DIAL_LISTS.has(FACEBOOK_NO_ANSWER_LIST_ID)).toBe(true);
    expect(FACEBOOK_DIAL_LISTS.has('prospect-no-answer-list')).toBe(false);
  });

  it('keeps the Facebook no-answer list dialable (never batch-text-only)', () => {
    expect(PROSPECT_BATCH_TEXT_LISTS.has(FACEBOOK_NO_ANSWER_LIST_ID)).toBe(false);
    expect(PROSPECT_BATCH_TEXT_LISTS.has('prospect-no-answer-list')).toBe(true);
  });

  it('omits stage for the Facebook inbound list', async () => {
    const url = await lastUrlForList(FACEBOOK_LIST_ID);
    expect(url).toContain(`list_id=${FACEBOOK_LIST_ID}`);
    expect(url).not.toContain('stage=');
  });

  it('omits stage for the Facebook no-answer list', async () => {
    const url = await lastUrlForList(FACEBOOK_NO_ANSWER_LIST_ID);
    expect(url).toContain(`list_id=${FACEBOOK_NO_ANSWER_LIST_ID}`);
    expect(url).not.toContain('stage=');
  });

  it('keeps stage=Prospect on every other list', async () => {
    const url = await lastUrlForList('prospect-no-answer-list');
    expect(url).toContain('stage=Prospect');
    expect(url).toContain('list_id=prospect-no-answer-list');
  });
});

describe('useProspects market filter', () => {
  it('scopes the All Prospects fetch by the selected market', async () => {
    const { result } = renderHook(() => useProspects(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    act(() => result.current.onMarketChange('Nashville, TN'));

    await waitFor(() =>
      expect(
        leadRequestUrls.some((url) => url.includes('market=Nashville%2C+TN')),
      ).toBe(true),
    );
    const url = leadRequestUrls.find((u) => u.includes('market=Nashville'))!;
    expect(url).not.toContain('list_id=');
    expect(url).toContain('stage=Prospect');
  });
});
