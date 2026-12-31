/**
 * frontend/src/components/containers/OperationalHomeContainer.test.tsx
 *
 * Operational Home Refresh must revalidate the canonical workspace context in
 * addition to reloading authorized card data.
 */

import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/preact';
import type { WorkspaceContextResponse } from '../../api/client';

const { revalidate, refresh } = vi.hoisted(() => ({
  revalidate: vi.fn().mockResolvedValue(undefined),
  refresh: vi.fn(),
}));

vi.mock('../../hooks/useWorkspaceContext', () => ({
  useWorkspaceContext: () => ({ revalidate }),
}));

vi.mock('../../hooks/useOperationalHome', () => ({
  useOperationalHome: () => ({
    todaysFollowUps: [],
    commitmentSummary: null,
    commitmentSummaryLoading: false,
    commitmentSummaryError: null,
    calendarLoading: false,
    calendarError: null,
    recentLeads: [],
    leadsLoading: false,
    leadsError: null,
    refresh,
  }),
}));

import { OperationalHomeContainer } from './OperationalHomeContainer';

const CONTEXT: WorkspaceContextResponse = {
  enabled: true,
  default_route: '/dashboard',
  primary_workspace_key: null,
  workspaces: [],
  personal_modules: [
    { key: 'personal.calendar', label: 'Calendar', description: 'Calendar', href: '/calendar', workspace: null },
  ],
};

describe('OperationalHomeContainer', () => {
  it('revalidates workspace context and card data on Refresh', () => {
    revalidate.mockClear();
    refresh.mockClear();
    render(<OperationalHomeContainer context={CONTEXT} />);
    fireEvent.click(screen.getByTestId('home-refresh'));
    expect(revalidate).toHaveBeenCalledWith({ force: true });
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
