/**
 * frontend/src/hooks/useUrlFilters.test.tsx
 *
 * URL filter persistence, unrelated-param preservation and popstate restore.
 */

import { describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { buildUrlFiltersHref, readUrlFilters, useUrlFilters } from './useUrlFilters';

function Harness() {
  const [filters, setFilters] = useUrlFilters({ owner: '', market: '' });
  return (
    <div>
      <span data-testid="owner">{filters.owner}</span>
      <span data-testid="market">{filters.market}</span>
      <button
        type="button"
        data-testid="set-mine"
        onClick={() => setFilters({ owner: 'mine' })}
      >
        Mine
      </button>
      <button
        type="button"
        data-testid="set-market"
        onClick={() => setFilters({ market: 'Dallas' })}
      >
        Dallas
      </button>
    </div>
  );
}

describe('useUrlFilters', () => {
  it('reads defaults and ignores unrelated params', () => {
    expect(readUrlFilters('?agent=a1&owner=mine', { owner: '', market: '' })).toEqual({
      owner: 'mine',
      market: '',
    });
  });

  it('preserves unrelated params and removes default values when building URLs', () => {
    expect(buildUrlFiltersHref(
      'http://localhost/agents?agent=a1&owner=mine',
      { owner: '', market: '' },
      { owner: 'mine', market: 'Dallas' },
    )).toBe('/agents?agent=a1&owner=mine&market=Dallas');
    expect(buildUrlFiltersHref(
      'http://localhost/agents?agent=a1&owner=mine',
      { owner: '', market: '' },
      { owner: '', market: '' },
    )).toBe('/agents?agent=a1');
  });

  it('initializes from the URL, writes changes, and restores on popstate', () => {
    window.history.replaceState(null, '', '/agents?agent=a1&owner=mine');
    render(<Harness />);
    expect(screen.getByTestId('owner')).toHaveTextContent('mine');

    fireEvent.click(screen.getByTestId('set-market'));
    expect(window.location.search).toContain('agent=a1');
    expect(window.location.search).toContain('owner=mine');
    expect(window.location.search).toContain('market=Dallas');
    expect(screen.getByTestId('market')).toHaveTextContent('Dallas');

    window.history.replaceState(null, '', '/agents?agent=a1&owner=unassigned');
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(screen.getByTestId('owner')).toHaveTextContent('unassigned');
    expect(screen.getByTestId('market')).toHaveTextContent('');
  });

  it('synchronizes same-route query navigation through canonical history events', async () => {
    window.history.replaceState(null, '', '/deals?stage=negotiating&lead=lead-1');
    render(<Harness />);
    expect(screen.getByTestId('owner')).toHaveTextContent('');

    act(() => {
      window.history.pushState(null, '', '/deals?lead=lead-1&owner=mine&market=Dallas');
    });
    await waitFor(() => {
      expect(screen.getByTestId('owner')).toHaveTextContent('mine');
      expect(screen.getByTestId('market')).toHaveTextContent('Dallas');
    });
    expect(window.location.search).toContain('lead=lead-1');

    act(() => {
      window.history.pushState(null, '', '/deals?lead=lead-1');
    });
    await waitFor(() => {
      expect(screen.getByTestId('owner')).toHaveTextContent('');
      expect(screen.getByTestId('market')).toHaveTextContent('');
    });
    expect(window.location.search).toContain('lead=lead-1');
  });
});
