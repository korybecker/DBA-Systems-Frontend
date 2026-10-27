/**
 * frontend/src/hooks/useTabbedLists.test.tsx
 *
 * The backend auto-prunes an ingest-created City/State market list once its
 * last agent is dialed out or trashed. A tab left open for that list must
 * disappear with the sidebar (and the active tab re-anchor) instead of
 * continuing to show an empty list. Synthesized system-list tabs are never
 * dropped by the reconciliation because they are not campaign-list rows.
 */

import { describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/preact';
import type { CampaignList } from '../api/client';
import { useTabbedLists } from './useTabbedLists';

function list(id: string, name = id): CampaignList {
  return { id, name, list_type: 'AGENT', created_at: '2026-01-01T00:00:00+00:00' };
}

const A = list('a', 'Austin, TX');
const B = list('b', 'Boston, MA');
const C = list('c', 'Chicago, IL');

describe('useTabbedLists reconciliation with a refreshed sidebar', () => {
  it('drops a tab whose list was auto-pruned and re-anchors the active tab', () => {
    const { result, rerender } = renderHook(
      ({ lists }: { lists: CampaignList[] }) => useTabbedLists(lists, {}),
      { initialProps: { lists: [A, B, C] } },
    );

    act(() => {
      result.current.selectList(A.id);
      result.current.selectList(B.id);
      result.current.selectList(C.id);
    });
    expect(result.current.openTabs.map((t) => t.id)).toEqual(['a', 'b', 'c']);

    // B was dialed out and auto-pruned; its tab leaves with it.
    rerender({ lists: [A, C] });
    expect(result.current.openTabs.map((t) => t.id)).toEqual(['a', 'c']);
    expect(result.current.activeListId).toBe('c');

    // Active list A is pruned next: the remaining tab becomes active.
    act(() => result.current.selectList(A.id));
    rerender({ lists: [C] });
    expect(result.current.openTabs.map((t) => t.id)).toEqual(['c']);
    expect(result.current.activeListId).toBe('c');
  });

  it('keeps a synthesized system-list tab even though it is not a sidebar row', () => {
    const systemLists = { 'agent-nurture-list': 'Nurture' };
    const { result, rerender } = renderHook(
      ({ lists }: { lists: CampaignList[] }) =>
        useTabbedLists(lists, systemLists, 'AGENT'),
      { initialProps: { lists: [A] } },
    );

    act(() => result.current.selectList('agent-nurture-list'));
    expect(result.current.openTabs.map((t) => t.id)).toEqual(['agent-nurture-list']);

    rerender({ lists: [B] });
    expect(result.current.openTabs.map((t) => t.id)).toEqual(['agent-nurture-list']);
    expect(result.current.activeListId).toBe('agent-nurture-list');
  });
});
