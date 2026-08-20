/**
 * frontend/src/components/presenters/ProspectsPresenter.test.tsx
 *
 * No-Answer-list batch-text contract (spec §9 — the KEY product change):
 *
 *   1. The prospect-no-answer-list and prospect-no-answer-text-list views
 *      render a "Batch Text" button instead of the power-dialer "Start
 *      Dialing" button.
 *   2. Every other list keeps the dial button.
 *
 * Pure-presenter test: renders ProspectsPresenter with hand-built props so
 * the button-swap rule is asserted without hook/msw machinery.
 */
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/preact';

import { ProspectsPresenter } from './ProspectsPresenter';
import type { SmsBatchResult } from '../../lib/types';

const BASE_PROPS = {
  campaignLists: [
    { id: 'prospect-no-answer-list', name: 'System: No Answer', created_at: '2026-01-01T00:00:00Z' },
    { id: 'prospect-callbacks-list', name: 'System: Callbacks', created_at: '2026-01-01T00:00:00Z' },
  ],
  leads: [{ id: 'lead-1', address: '123 Main St', listed_price: 250000, owner_name: 'John Smith', owner_phone: '+13145550111', lead_source: 'Zillow', kanban_stage: 'Prospect', list_id: 'prospect-no-answer-list', created_at: '2026-01-01T00:00:00Z' }],
  openTabs: [],
  totalCount: 1,
  currentPage: 1,
  totalPages: 1,
  isLoading: false,
  onSelectList: vi.fn(),
  onCloseTab: vi.fn(),
  onPageChange: vi.fn(),
  onRowClick: vi.fn(),
  onDeleteLead: vi.fn(),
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
  isClaimedByMe: () => true,
  canAdminRelease: false,
  isBatchTextList: false,
  isBatchTextOpen: false,
  setIsBatchTextOpen: vi.fn(),
  batchTextSending: false,
  batchTextError: null,
  onBatchText: vi.fn(async () => ({ queued_count: 0, skipped_count: 0, skipped: [] }) as SmsBatchResult),
};

describe('ProspectsPresenter No-Answer batch text', () => {
  it('shows Batch Text instead of Start Dialing on the No-Answer list', () => {
    render(<ProspectsPresenter {...BASE_PROPS} activeListId="prospect-no-answer-list" isBatchTextList />);

    expect(screen.getByTestId('batch-text-button')).toBeInTheDocument();
    expect(screen.getByText('💬 Batch Text')).toBeInTheDocument();
    expect(screen.queryByText('📞 Start Dialing')).not.toBeInTheDocument();
  });

  it('also swaps on the No-Answer (Text) second-hop list', () => {
    render(<ProspectsPresenter {...BASE_PROPS} activeListId="prospect-no-answer-text-list" isBatchTextList />);

    expect(screen.getByTestId('batch-text-button')).toBeInTheDocument();
    expect(screen.queryByText('📞 Start Dialing')).not.toBeInTheDocument();
  });

  it('keeps the dial button on other lists', () => {
    render(<ProspectsPresenter {...BASE_PROPS} activeListId="prospect-callbacks-list" isBatchTextList={false} />);

    expect(screen.queryByTestId('batch-text-button')).not.toBeInTheDocument();
    expect(screen.getByText('📞 Start Dialing')).toBeInTheDocument();
  });
});
