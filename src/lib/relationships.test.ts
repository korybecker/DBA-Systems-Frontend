/**
 * frontend/src/lib/relationships.test.ts
 *
 * Pins the maintenance label helper so overdue commitments are never
 * presented as upcoming and relationship check-ins stay a distinct concept.
 */
import { describe, expect, it } from 'vitest';
import { describeMaintenance } from './relationships';

describe('describeMaintenance', () => {
  it('distinguishes overdue commitments, upcoming commitments, and check-ins', () => {
    const mixed = describeMaintenance({
      pending_commitments: [
        { id: 'o', event_time: '2026-01-01T00:00:00Z', is_overdue: true, status: 'overdue' },
        { id: 'u', event_time: '2099-01-01T00:00:00Z', is_overdue: false, status: 'upcoming' },
      ],
      next_commitment_at: '2099-01-01T00:00:00Z',
      next_overdue_commitment_at: '2026-01-01T00:00:00Z',
      commitment_pending: true,
      commitment_overdue: true,
      overdue_commitment_count: 1,
      upcoming_commitment_count: 1,
      maintenance_due_at: '2026-01-02T00:00:00Z',
      maintenance_overdue: false,
    });
    expect(mixed.commitmentSummary).toContain('1 overdue commitment');
    expect(mixed.commitmentSummary).toContain('Next upcoming');
    expect(mixed.checkInLabel).toContain('Relationship check-in');
    expect(mixed.commitmentAt).toBe('2099-01-01T00:00:00Z');
  });

  it('never reports an overdue-only commitment as upcoming', () => {
    const overdueOnly = describeMaintenance({
      pending_commitments: [
        { id: 'o', event_time: '2026-01-01T00:00:00Z', is_overdue: true, status: 'overdue' },
      ],
      next_commitment_at: null,
      next_overdue_commitment_at: '2026-01-01T00:00:00Z',
      commitment_pending: true,
      commitment_overdue: true,
      overdue_commitment_count: 1,
      upcoming_commitment_count: 0,
    });
    expect(overdueOnly.commitmentSummary).toContain('1 overdue commitment');
    expect(overdueOnly.commitmentSummary.toLowerCase()).not.toContain('upcoming');
    expect(overdueOnly.commitmentAt).toBeNull();
    expect(overdueOnly.commitmentOverdue).toBe(true);
  });

  it('keeps a check-in visible when there are no commitments', () => {
    const checkIn = describeMaintenance({
      pending_commitments: [],
      maintenance_due_at: '2099-01-02T00:00:00Z',
      maintenance_overdue: false,
      commitment_pending: false,
      commitment_overdue: false,
    });
    expect(checkIn.commitmentSummary).toContain('No scheduled commitments');
    expect(checkIn.checkInLabel).toContain('Relationship check-in');
  });
});
