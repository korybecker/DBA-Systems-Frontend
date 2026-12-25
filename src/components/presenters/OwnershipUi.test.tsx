/**
 * frontend/src/components/presenters/OwnershipUi.test.tsx
 *
 * Agents presenter ownership UI (migration 089): Owner column, owner filter,
 * bulk assignment bar, and the removal of exclusive list-claim dialing block.
 */

import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/preact';
import { Router } from 'wouter-preact';

import { AgentsPresenter } from './AgentsPresenter';

const AGENT_A = {
  id: 'agent-a',
  full_name: 'Alice Agent',
  email: 'alice@example.com',
  phone: '555-0101',
  connection_status: 'Cold',
  list_id: 'agent-nurture-list',
  owner_operator_id: 'op-1',
  owner_name: 'Rita Rep',
  last_contacted_at: null,
  created_at: '2026-01-01T00:00:00+00:00',
  updated_at: '2026-01-01T00:00:00+00:00',
} as any;

const AGENT_B = {
  ...AGENT_A,
  id: 'agent-b',
  full_name: 'Bob Agent',
  owner_operator_id: null,
  owner_name: null,
} as any;

function makeProps(overrides: Record<string, unknown> = {}) {
  return {
    campaignLists: [
      {
        id: 'agent-nurture-list',
        name: 'Nurture',
        list_type: 'AGENT',
        created_at: '2026-01-01T00:00:00+00:00',
        claimed_by_user_id: 'someone-else',
      },
    ],
    activeListId: 'agent-nurture-list',
    agents: [AGENT_A, AGENT_B],
    openTabs: [],
    totalCount: 2,
    currentPage: 1,
    totalPages: 1,
    isLoading: false,
    error: null,
    onSelectList: vi.fn(),
    onCloseTab: vi.fn(),
    onCreateList: vi.fn(async () => ({}) as any),
    onPageChange: vi.fn(),
    onRowClick: vi.fn(),
    onOpenMarketSearch: vi.fn(),
    onAddAgent: vi.fn(),
    agentSearch: '',
    onAgentSearchChange: vi.fn(),
    agentResults: [],
    agentSearching: false,
    showAgentDropdown: false,
    onShowAgentDropdown: vi.fn(),
    onSearchSelectAgent: vi.fn(),
    markets: [],
    selectedMarket: null,
    onMarketChange: vi.fn(),
    showMarketFilter: false,
    canDeleteLists: false,
    onDeleteList: vi.fn(),
    listDeleteError: null,
    onClearListDeleteError: vi.fn(),
    canClaimHere: true,
    claimBusyListId: null,
    claimError: null,
    onClearClaimError: vi.fn(),
    onClaimList: vi.fn(),
    onUnclaimList: vi.fn(),
    isClaimedByMe: () => false,
    canAdminRelease: true,
    operators: [
      { id: 'op-1', display_name: 'Rita Rep', username: 'rita', role: 'employee' },
      { id: 'op-2', display_name: 'Sam Sales', username: 'sam', role: 'employee' },
    ],
    ownerFilter: '',
    onOwnerFilterChange: vi.fn(),
    selectedAgentIds: new Set<string>(),
    onToggleAgentSelect: vi.fn(),
    onToggleSelectAllAgents: vi.fn(),
    onBulkAssignOwner: vi.fn(),
    ...overrides,
  } as any;
}

describe('AgentsPresenter relationship ownership (migration 089)', () => {
  it('shows owner names/initials and Unassigned', () => {
    render(
      <Router>
        <AgentsPresenter {...makeProps()} />
      </Router>,
    );
    expect(screen.getByTestId('agent-owner-agent-a')).toHaveTextContent('Rita Rep');
    expect(screen.getByTestId('agent-owner-agent-b')).toHaveTextContent('Unassigned');
  });

  it('filters by All / Mine / Unassigned / specific representatives', () => {
    const onOwnerFilterChange = vi.fn();
    render(
      <Router>
        <AgentsPresenter {...makeProps({ onOwnerFilterChange })} />
      </Router>,
    );
    const filter = screen.getByTestId('agent-owner-filter');
    expect(filter).toHaveTextContent('Mine');
    expect(filter).toHaveTextContent('Unassigned');
    fireEvent.change(filter, { target: { value: 'mine' } });
    expect(onOwnerFilterChange).toHaveBeenCalledWith('mine');
    fireEvent.change(filter, { target: { value: 'op-2' } });
    expect(onOwnerFilterChange).toHaveBeenCalledWith('op-2');
  });

  it('bulk assigns and unassigns selected agents', () => {
    const onBulkAssignOwner = vi.fn();
    render(
      <Router>
        <AgentsPresenter
          {...makeProps({
            selectedAgentIds: new Set(['agent-a']),
            onBulkAssignOwner,
          })}
        />
      </Router>,
    );
    expect(screen.getByTestId('agents-bulk-owner-bar')).toHaveTextContent('1 selected');
    fireEvent.change(screen.getByTestId('agents-bulk-owner-select'), {
      target: { value: 'op-2' },
    });
    expect(onBulkAssignOwner).toHaveBeenCalledWith('op-2');
    fireEvent.click(screen.getByTestId('agents-bulk-unassign'));
    expect(onBulkAssignOwner).toHaveBeenCalledWith(null);
  });

  it('allows starting the dialer even when another rep claimed the list', () => {
    render(
      <Router>
        <AgentsPresenter {...makeProps()} />
      </Router>,
    );
    expect(screen.getByRole('link', { name: /Start Dialing/ })).toBeInTheDocument();
  });
});
