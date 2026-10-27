/**
 * frontend/src/components/common/CampaignListPicker.test.tsx
 *
 * Verifies the shared pick/create control used by the Agents page sidebar,
 * the agent details modal, and the power dialer: existing-list selection,
 * create-then-select, and inline server-error surfacing.
 */

import { fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { describe, expect, it, vi } from 'vitest';

import { CampaignListPicker } from './CampaignListPicker';
import type { CampaignList } from '../../api/client';

const lists: CampaignList[] = [
  { id: 'list-1', name: 'Nashville Investors', created_at: '2026-10-01T00:00:00Z' },
  { id: 'list-2', name: 'Follow Ups', created_at: '2026-10-01T00:00:00Z' },
];

describe('CampaignListPicker', () => {
  it('selects an existing list and passes the list object', () => {
    const onSelect = vi.fn();
    render(
      <CampaignListPicker
        lists={lists}
        value={null}
        onSelect={onSelect}
        onCreate={vi.fn()}
        testId="picker"
      />,
    );

    fireEvent.change(screen.getByTestId('picker'), { target: { value: 'list-2' } });

    expect(onSelect).toHaveBeenCalledWith('list-2', lists[1]);
  });

  it('creates a list, selects it, and closes the modal', async () => {
    const onSelect = vi.fn();
    const created: CampaignList = {
      id: 'list-new',
      name: 'Brand New',
      created_at: '2026-10-02T00:00:00Z',
    };
    const onCreate = vi.fn().mockResolvedValue(created);

    render(
      <CampaignListPicker lists={lists} value={null} onSelect={onSelect} onCreate={onCreate} />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Custom List' }));
    const input = await screen.findByTestId('custom-list-name');
    fireEvent.input(input, { target: { value: '  Brand New  ' } });
    fireEvent.click(screen.getByTestId('custom-list-create'));

    await waitFor(() => expect(onCreate).toHaveBeenCalledWith('Brand New'));
    await waitFor(() => expect(onSelect).toHaveBeenCalledWith('list-new', created));
    await waitFor(() => expect(screen.queryByTestId('custom-list-modal')).toBeNull());
  });

  it('surfaces a duplicate-name problem detail from the server', async () => {
    const onCreate = vi.fn().mockRejectedValue(
      new Error(
        JSON.stringify({
          detail: {
            title: 'List Already Exists',
            detail: 'A campaign list named "Follow Ups" already exists.',
          },
        }),
      ),
    );

    render(
      <CampaignListPicker lists={lists} value={null} onSelect={vi.fn()} onCreate={onCreate} />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Custom List' }));
    const input = await screen.findByTestId('custom-list-name');
    fireEvent.input(input, { target: { value: 'Follow Ups' } });
    fireEvent.click(screen.getByTestId('custom-list-create'));

    expect(
      await screen.findByText('A campaign list named "Follow Ups" already exists.'),
    ).toBeInTheDocument();
  });
});
