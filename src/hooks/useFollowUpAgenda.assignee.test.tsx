/**
 * frontend/src/hooks/useFollowUpAgenda.assignee.test.tsx
 *
 * Follow-up agenda / 30-minute conflict detection is scoped to the selected
 * appointment assignee: other assignees' appointments neither conflict nor
 * appear in the agenda, while legacy unassigned rows stay visible to everyone.
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/preact';

vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client')>();
  return { ...actual, apiGetEventsByDate: vi.fn() };
});

import { useFollowUpAgenda } from './useFollowUpAgenda';
import { apiGetEventsByDate } from '../api/client';

const getEventsMock = vi.mocked(apiGetEventsByDate);

const EVENTS = [
  {
    id: 'evt-admin',
    lead_id: 'lead-1', agent_id: null, buyer_id: null,
    event_time: '2026-12-21T11:00:00', notes: 'Admin slot',
    status: 'Pending', assigned_operator_id: 'op-admin', assigned_operator_name: 'Ada Admin',
  },
  {
    id: 'evt-rep',
    lead_id: 'lead-2', agent_id: null, buyer_id: null,
    event_time: '2026-12-21T10:10:00', notes: 'Rep slot',
    status: 'Pending', assigned_operator_id: 'op-rep', assigned_operator_name: 'Rita Rep',
  },
  {
    id: 'evt-legacy',
    lead_id: 'lead-3', agent_id: null, buyer_id: null,
    event_time: '2026-12-21T14:00:00', notes: 'Legacy slot',
    status: 'Pending', assigned_operator_id: null, assigned_operator_name: null,
  },
];

beforeEach(() => {
  getEventsMock.mockReset();
  getEventsMock.mockResolvedValue({ items: EVENTS, total: EVENTS.length } as any);
});

describe('useFollowUpAgenda assignee scoping', () => {
  it('only conflicts/appears for the selected assignee plus legacy rows', async () => {
    const { result, rerender } = renderHook(
      ({ assigneeId }: { assigneeId: string }) =>
        useFollowUpAgenda(true, '2026-12-21', '10:00', null, assigneeId),
      { initialProps: { assigneeId: 'op-admin' } },
    );

    await waitFor(() => expect(getEventsMock).toHaveBeenCalled());
    await waitFor(() => {
      expect(result.current.dayEvents.map((e) => e.id).sort()).toEqual(
        ['evt-admin', 'evt-legacy'],
      );
    });
    expect(result.current.conflictWarning).toBeNull();

    rerender({ assigneeId: 'op-rep' });
    await waitFor(() => {
      expect(result.current.dayEvents.map((e) => e.id).sort()).toEqual(
        ['evt-legacy', 'evt-rep'],
      );
    });
    expect(result.current.conflictWarning).toContain('10:10');
  });

  it('no conflict when the only nearby event belongs to another assignee', async () => {
    const { result } = renderHook(() =>
      useFollowUpAgenda(true, '2026-12-21', '10:00', null, 'op-admin'),
    );

    await waitFor(() => expect(result.current.dayEvents.length).toBe(2));
    // The rep's 10:10 event is filtered out for the admin, so the 10:00 slot
    // is clear; the admin event is at 11:00 and legacy at 14:00 (no conflict).
    expect(result.current.conflictWarning).toBeNull();
  });
});
