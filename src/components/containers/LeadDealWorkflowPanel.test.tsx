/**
 * frontend/src/components/containers/LeadDealWorkflowPanel.test.tsx
 *
 * Phase 5E.7 deep-link targeting on the prospect-capable Lead Detail route:
 * authorized deal/task/handoff focus resolves to the canonical deal, while a
 * mismatched deal, deleted deal or revoked access never renders misleading
 * workflow actions or unrelated deal data.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/preact';

const api = vi.hoisted(() => ({
  apiGetDealByLead: vi.fn(),
}));

vi.mock('../../api/client', () => api);

vi.mock('../../lib/auth', async () => {
  const { signal } = await import('@preact/signals');
  return { authState: signal(null) };
});

vi.mock('../../lib/academy', async () => {
  const { signal } = await import('@preact/signals');
  return { trainingContextActive: signal(false) };
});

vi.mock('../presenters/DealWorkflowPanel', () => ({
  DealWorkflowPanel: (props: any) => (
    <div
      data-testid="workflow-panel"
      data-deal={String(props.dealId)}
      data-task={String(props.focusTaskId || '')}
      data-handoff={String(props.focusHandoffId || '')}
    />
  ),
}));

import { LeadDealWorkflowPanel } from './LeadDealWorkflowPanel';

describe('LeadDealWorkflowPanel deep-link targeting', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('forwards matching deal, task and handoff focus to the resolved workflow panel', async () => {
    api.apiGetDealByLead.mockResolvedValue({
      deal: { deal_exists: true, deal_id: 'deal-1' },
    });
    render(
      <LeadDealWorkflowPanel
        leadId="lead-1"
        focusDealId="deal-1"
        focusTaskId="task-1"
        focusHandoffId="handoff-1"
      />,
    );
    await waitFor(() => expect(screen.getByTestId('workflow-panel')).toBeInTheDocument());
    const panel = screen.getByTestId('workflow-panel');
    expect(panel.getAttribute('data-deal')).toBe('deal-1');
    expect(panel.getAttribute('data-task')).toBe('task-1');
    expect(panel.getAttribute('data-handoff')).toBe('handoff-1');
    expect(screen.queryByTestId('lead-deal-context-mismatch')).toBeNull();
  });

  it('does not render workflow actions or target details when the linked deal mismatches the lead deal', async () => {
    api.apiGetDealByLead.mockResolvedValue({
      deal: { deal_exists: true, deal_id: 'deal-1' },
    });
    render(
      <LeadDealWorkflowPanel
        leadId="lead-1"
        focusDealId="deal-other"
        focusTaskId="task-other"
      />,
    );
    await waitFor(() => expect(screen.getByTestId('lead-deal-context-mismatch')).toBeInTheDocument());
    expect(screen.queryByTestId('workflow-panel')).toBeNull();
    expect(screen.getByTestId('lead-deal-context-mismatch').textContent).not.toContain('deal-1');
  });

  it('shows an unavailable target state without workflow panel for a missing/deleted deal', async () => {
    api.apiGetDealByLead.mockResolvedValue({
      deal: { deal_exists: false, deal_id: null },
    });
    render(<LeadDealWorkflowPanel leadId="lead-1" focusTaskId="task-1" />);
    await waitFor(() => expect(screen.getByTestId('lead-deal-unavailable')).toBeInTheDocument());
    expect(screen.queryByTestId('workflow-panel')).toBeNull();
  });

  it('shows an unavailable target state when access to the linked deal is revoked', async () => {
    api.apiGetDealByLead.mockRejectedValue(new Error('Forbidden'));
    render(
      <LeadDealWorkflowPanel
        leadId="lead-1"
        focusDealId="deal-1"
        focusHandoffId="handoff-1"
      />,
    );
    await waitFor(() => expect(screen.getByTestId('lead-deal-unavailable')).toBeInTheDocument());
    expect(screen.queryByTestId('workflow-panel')).toBeNull();
    expect(screen.queryByTestId('lead-deal-context-mismatch')).toBeNull();
  });

  it('stays hidden for a lead with no deal when no deep-link target was requested', async () => {
    api.apiGetDealByLead.mockResolvedValue({
      deal: { deal_exists: false, deal_id: null },
    });
    const { container } = render(<LeadDealWorkflowPanel leadId="lead-1" />);
    await waitFor(() => expect(api.apiGetDealByLead).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(container.innerHTML).toBe(''));
    expect(screen.queryByTestId('workflow-panel')).toBeNull();
    expect(screen.queryByTestId('lead-deal-unavailable')).toBeNull();
  });
});
