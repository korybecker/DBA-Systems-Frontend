import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/preact';

import { ReportSettingsPanel } from './ReportSettingsPanel';
import type { ReportSubscription } from '../../api/client';
import type { UseReportSettingsResult } from '../../hooks/useReportSettings';

const SUB: ReportSubscription = {
  report_type: 'daily_briefing',
  label: 'Follow-up Briefings',
  description: "Today's scheduled follow-ups and agent meetings.",
  default_schedule: 'daily',
  allowed_schedules: ['daily'],
  schedule_description: 'Every morning',
  recipients: ['owner@example.com'],
  schedule: 'daily',
  stored_schedule: null,
  schedule_incompatible: false,
  enabled: true,
  is_org_override: true,
  last_sent_at: null,
};

function baseProps(overrides: Partial<UseReportSettingsResult> = {}): UseReportSettingsResult {
  return {
    subscriptions: [SUB],
    isLoading: false,
    error: null,
    saveError: null,
    savingReportType: null,
    saveSubscription: vi.fn(async () => {}),
    ...overrides,
  } as UseReportSettingsResult;
}

describe('ReportSettingsPanel fixed schedules and recipient validation', () => {
  it('displays the fixed schedule without a schedule selector', () => {
    render(<ReportSettingsPanel {...baseProps()} />);
    expect(screen.getByTestId('report-fixed-schedule-daily_briefing').textContent).toBe('Every morning');
    expect(screen.queryByTestId('report-schedule-daily_briefing')).not.toBeInTheDocument();
  });

  it('rejects empty recipients locally while enabled', async () => {
    const saveSubscription = vi.fn(async () => {});
    render(
      <ReportSettingsPanel
        {...baseProps({
          saveSubscription,
          subscriptions: [{ ...SUB, recipients: [], enabled: true }],
        })}
      />,
    );

    const recipients = screen.getByTestId('report-recipients-daily_briefing') as HTMLTextAreaElement;
    expect(recipients.value).toBe('');
    fireEvent.click(screen.getByTestId('report-save-daily_briefing'));
    expect(saveSubscription).not.toHaveBeenCalled();
    expect(screen.getByText(/before enabling this report/i)).toBeInTheDocument();
  });

  it('allows an empty recipient list while disabled and saves', async () => {
    const saveSubscription = vi.fn(async () => {});
    render(
      <ReportSettingsPanel
        {...baseProps({
          saveSubscription,
          subscriptions: [{ ...SUB, recipients: [], enabled: false }],
        })}
      />,
    );

    fireEvent.click(screen.getByTestId('report-save-daily_briefing'));
    await vi.waitFor(() => {
      expect(saveSubscription).toHaveBeenCalledWith('daily_briefing', {
        recipients: [],
        enabled: false,
      });
    });
  });

  it('flags incompatible legacy stored schedules without offering edit controls', () => {
    render(
      <ReportSettingsPanel
        {...baseProps({
          subscriptions: [{
            ...SUB,
            stored_schedule: 'weekly',
            schedule_incompatible: true,
          }],
        })}
      />,
    );
    expect(screen.getByText(/Stored legacy schedule "weekly"/i)).toBeInTheDocument();
    expect(screen.getByTestId('report-fixed-schedule-daily_briefing').textContent).toBe('Every morning');
  });
});
