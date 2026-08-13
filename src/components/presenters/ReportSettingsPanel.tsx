/**
 * frontend/src/components/presenters/ReportSettingsPanel.tsx
 *
 * Presenter for the admin per-org email report subscriptions (Settings →
 * Organization → Reports). One card per REPORT_CATALOG type, each with a
 * recipient textarea (comma/newline separated), schedule select, and enable
 * toggle. Pure presenter — all I/O lives in hooks/useReportSettings.ts.
 */

import { useEffect, useState } from 'preact/hooks';
import type { ReportSubscription } from '../../api/client';
import type { UseReportSettingsResult } from '../../hooks/useReportSettings';
import { Alert, Badge, Button, Card, CardBody, CardTitle, FormField, SelectInput, TextArea, Toggle } from '../ui';

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function scheduleLabel(schedule: string): string {
  const labels: Record<string, string> = {
    daily: 'Daily',
    weekly: 'Weekly',
    monthly: 'Monthly',
  };
  return labels[schedule] ?? schedule;
}

interface Draft {
  recipientsText: string;
  schedule: string;
  enabled: boolean;
  localError: string | null;
}

function initialDraft(sub: ReportSubscription): Draft {
  return {
    recipientsText: sub.recipients.join(', '),
    schedule: sub.schedule,
    enabled: sub.enabled,
    localError: null,
  };
}

function parseRecipients(text: string): string[] {
  const seen = new Set<string>();
  const emails: string[] = [];
  for (const raw of text.split(/[,;\n]+/)) {
    const email = raw.trim().toLowerCase();
    if (!email) continue;
    if (!EMAIL_RE.test(email)) return [];
    if (!seen.has(email)) {
      seen.add(email);
      emails.push(email);
    }
  }
  return emails;
}

export function ReportSettingsPanel(props: UseReportSettingsResult) {
  const { subscriptions, isLoading, error, saveError, savingReportType, saveSubscription } = props;
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});

  // Sync drafts from server state. An existing draft is preserved across
  // refetches (the user's unsaved edits survive a save-triggered refetch).
  useEffect(() => {
    setDrafts((prev) => {
      const next: Record<string, Draft> = { ...prev };
      for (const sub of subscriptions) {
        if (!next[sub.report_type]) next[sub.report_type] = initialDraft(sub);
      }
      return next;
    });
  }, [subscriptions]);

  const updateDraft = (reportType: string, patch: Partial<Draft>) => {
    setDrafts((prev) => ({
      ...prev,
      [reportType]: { ...(prev[reportType] ?? initialDraft({ report_type: reportType } as ReportSubscription)), ...patch, localError: null },
    }));
  };

  const handleSave = async (sub: ReportSubscription) => {
    const draft = drafts[sub.report_type] ?? initialDraft(sub);
    const emails = parseRecipients(draft.recipientsText);
    if (emails.length === 0) {
      updateDraft(sub.report_type, {
        localError: 'Enter at least one valid email address, separated by commas.',
      });
      return;
    }
    await saveSubscription(sub.report_type, {
      recipients: emails,
      schedule: draft.schedule,
      enabled: draft.enabled,
    });
  };

  return (
    <Card>
      <CardBody>
        <div class="flex items-center justify-between gap-4 flex-wrap">
          <div>
            <CardTitle>Email Reports</CardTitle>
            <p class="text-sm text-base-content/60 mt-1">
              Choose who receives each automated report. Recipient lists are per-organization;
              delivery runs on the UTC schedule below (7:00 AM Central).
            </p>
          </div>
          {savingReportType && <span class="loading loading-spinner loading-sm" aria-hidden="true" />}
        </div>

        {error && <div class="mt-3"><Alert variant="error">{error}</Alert></div>}
        {saveError && <div class="mt-3"><Alert variant="error">{saveError}</Alert></div>}

        {isLoading ? (
          <div class="mt-6 flex justify-center py-8">
            <span class="loading loading-spinner loading-lg" aria-hidden="true" />
          </div>
        ) : subscriptions.length === 0 ? (
          <Alert variant="error" className="mt-4">No report types are registered on this server.</Alert>
        ) : (
          <div class="mt-4 space-y-4">
            {subscriptions.map((sub) => {
              const draft = drafts[sub.report_type] ?? initialDraft(sub);
              const isSavingThis = savingReportType === sub.report_type;
              return (
                <Card key={sub.report_type} className="border border-base-300">
                  <CardBody>
                    <div class="flex items-center justify-between gap-2 flex-wrap">
                      <div>
                        <span class="font-semibold">{sub.label}</span>
                        {sub.is_org_override && (
                          <Badge variant="primary" size="sm" className="ml-2">Org override</Badge>
                        )}
                      </div>
                      <div class="flex items-center gap-2">
                        <Badge variant="ghost" size="sm">{scheduleLabel(draft.schedule)}</Badge>
                        {sub.last_sent_at && (
                          <span class="text-xs text-base-content/50">
                            Last sent {new Date(sub.last_sent_at).toLocaleDateString()}
                          </span>
                        )}
                      </div>
                    </div>
                    <p class="text-sm text-base-content/60 mt-1">{sub.description}</p>

                    <div class="mt-3 space-y-3">
                      <FormField
                        label="Recipient emails"
                        hint="Comma or newline separated. Empty = this report is not delivered to your organization."
                        error={draft.localError ?? undefined}
                      >
                        <TextArea
                          rows={2}
                          placeholder="owner@example.com, manager@example.com"
                          value={draft.recipientsText}
                          error={Boolean(draft.localError)}
                          onInput={(e) => updateDraft(sub.report_type, { recipientsText: (e.target as HTMLTextAreaElement).value })}
                          data-testid={`report-recipients-${sub.report_type}`}
                        />
                      </FormField>

                      <div class="flex items-end justify-between gap-4 flex-wrap">
                        <div class="flex items-end gap-4 flex-wrap">
                          <FormField label="Schedule" className="w-40">
                            <SelectInput
                              value={draft.schedule}
                              disabled={isSavingThis}
                              onChange={(e) => updateDraft(sub.report_type, { schedule: (e.target as HTMLSelectElement).value })}
                              data-testid={`report-schedule-${sub.report_type}`}
                            >
                              {sub.allowed_schedules.map((s) => (
                                <option key={s} value={s}>{scheduleLabel(s)}</option>
                              ))}
                            </SelectInput>
                          </FormField>
                          <Toggle
                            label="Enabled"
                            size="sm"
                            checked={draft.enabled}
                            disabled={isSavingThis}
                            onChange={(checked) => updateDraft(sub.report_type, { enabled: checked })}
                            testId={`report-enabled-${sub.report_type}`}
                          />
                        </div>
                        <Button
                          onClick={() => handleSave(sub)}
                          loading={isSavingThis}
                          disabled={isSavingThis}
                          data-testid={`report-save-${sub.report_type}`}
                        >
                          Save
                        </Button>
                      </div>
                    </div>
                  </CardBody>
                </Card>
              );
            })}
          </div>
        )}
      </CardBody>
    </Card>
  );
}
