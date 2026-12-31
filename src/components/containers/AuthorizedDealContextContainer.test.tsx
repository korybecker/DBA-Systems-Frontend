/**
 * frontend/src/components/containers/AuthorizedDealContextContainer.test.tsx
 *
 * Phase 5E.6 authorized deal-context states: explicit loading, forbidden,
 * not-found, disabled and retryable error states, plus focus identity and
 * authorized-section props forwarded to the shared deal presenter.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/preact';

const hookState = vi.hoisted(() => ({
  value: {} as any,
}));

vi.mock('../../hooks/useAuthorizedDealContext', () => ({
  useAuthorizedDealContext: () => hookState.value,
}));

vi.mock('wouter-preact', () => ({
  useSearch: () => '?deal=deal1&task=task-1&dealHandoff=handoff-1',
}));

vi.mock('../presenters/DealsPresenter', () => ({
  DealsPresenter: (props: any) => (
    <div
      data-testid="deal-presenter"
      data-context={String(props.contextMode)}
      data-deal={props.detail?.deal?.deal_id}
      data-focus-deal={props.focusDealId || ''}
      data-focus-task={props.focusTaskId || ''}
      data-focus-handoff={props.focusHandoffId || ''}
    />
  ),
}));

import { AuthorizedDealContextContainer } from './AuthorizedDealContextContainer';

function baseState(overrides: Record<string, any> = {}) {
  return {
    detail: null,
    detailStatus: 'loading',
    detailError: null,
    error: null,
    detailLoading: true,
    selectedLeadId: 'lead-1',
    buyers: [],
    operators: [],
    saving: false,
    success: null,
    loadDetail: vi.fn(),
    clearDetail: vi.fn(),
    reload: vi.fn(async () => {}),
    saveDeal: vi.fn(),
    addEngagement: vi.fn(),
    updateEngagement: vi.fn(),
    recordEmailReply: vi.fn(),
    createReceipt: vi.fn(),
    updateReceipt: vi.fn(),
    voidReceipt: vi.fn(),
    ...overrides,
  };
}

describe('AuthorizedDealContextContainer', () => {
  beforeEach(() => {
    hookState.value = baseState();
  });

  it('renders explicit loading and forbidden/not-found/disabled states', () => {
    const { rerender } = render(<AuthorizedDealContextContainer leadId="lead-1" />);
    expect(screen.queryByTestId('deal-presenter')).toBeNull();
    expect(screen.getByText('Loading authorized deal context...')).toBeInTheDocument();

    hookState.value = baseState({ detailStatus: 'forbidden', detailLoading: false });
    rerender(<AuthorizedDealContextContainer leadId="lead-1" />);
    expect(screen.getByTestId('deal-context-forbidden')).toBeInTheDocument();

    hookState.value = baseState({ detailStatus: 'not_found', detailLoading: false });
    rerender(<AuthorizedDealContextContainer leadId="lead-1" />);
    expect(screen.getByTestId('deal-context-not-found')).toBeInTheDocument();

    hookState.value = baseState({ detailStatus: 'disabled', detailLoading: false });
    rerender(<AuthorizedDealContextContainer leadId="lead-1" />);
    expect(screen.getByTestId('deal-context-disabled')).toBeInTheDocument();
  });

  it('renders a retryable error state', () => {
    const reload = vi.fn(async () => {});
    hookState.value = baseState({
      detailStatus: 'error',
      detailLoading: false,
      detailError: 'Deal load failed',
      reload,
    });
    render(<AuthorizedDealContextContainer leadId="lead-1" />);
    expect(screen.getByTestId('deal-context-error')).toHaveTextContent('Deal load failed');
    fireEvent.click(screen.getByText('Retry'));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('forwards focus identity and context mode to the shared presenter', () => {
    hookState.value = baseState({
      detailStatus: 'ready',
      detailLoading: false,
      detail: { deal: { deal_id: 'deal1' }, permissions: {} },
    });
    render(<AuthorizedDealContextContainer leadId="lead-1" />);
    const presenter = screen.getByTestId('deal-presenter');
    expect(presenter.getAttribute('data-context')).toBe('true');
    expect(presenter.getAttribute('data-deal')).toBe('deal1');
    expect(presenter.getAttribute('data-focus-deal')).toBe('deal1');
    expect(presenter.getAttribute('data-focus-task')).toBe('task-1');
    expect(presenter.getAttribute('data-focus-handoff')).toBe('handoff-1');
  });
});
