/**
 * frontend/src/components/presenters/ReportSettingsPanel.tsx
 *
 * Presenter for the admin per-org email report subscriptions (Settings →
 * Organization → Reports). A segmented selector picks ONE report type to
 * view/edit at a time — each type has its own recipients, delivery schedule
 * (configurable per type; the type name like "Follow-up Briefings" is a
 * product name, not a fixed frequency), and enable flag. Pure presenter — all I/O
 * lives in hooks/useReportSettings.ts.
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

function deliveryPhrase(schedule: string): string {
  return `Delivered ${scheduleLabel(schedule).toLowerCase()}`;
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

function ReportCard({
  sub,
  draft,
  isSavingThis,
  onDraftChange,
  onSave,
}: {
  sub: ReportSubscription;
  draft: Draft;
  isSavingThis: boolean;
  onDraftChange: (patch: Partial<Draft>) => void;
  onSave: () => void;
}) {
  return (
    <Card className="border border-base-300 mt-4">
      <CardBody>
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <span class="font-semibold">{sub.label}</span>
            {sub.is_org_override && (
              <Badge variant="primary" size="sm" className="ml-2">Org override</Badge>
            )}
          </div>
          {sub.last_sent_at && (
            <span class="text-xs text-base-content/50">
              Last sent {new Date(sub.last_sent_at).toLocaleDateString()}
            </span>
          )}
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
              onInput={(e) => onDraftChange({ recipientsText: (e.target as HTMLTextAreaElement).value })}
              data-testid={`report-recipients-${sub.report_type}`}
            />
          </FormField>

          <div class="flex items-end justify-between gap-4 flex-wrap">
            <div class="flex items-end gap-4 flex-wrap">
              <FormField
                label="Delivery schedule"
                hint={deliveryPhrase(draft.schedule)}
                className="w-40"
              >
                <SelectInput
                  value={draft.schedule}
                  disabled={isSavingThis}
                  onChange={(e) => onDraftChange({ schedule: (e.target as HTMLSelectElement).value })}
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
                onChange={(checked) => onDraftChange({ enabled: checked })}
                testId={`report-enabled-${sub.report_type}`}
              />
            </div>
            <Button
              onClick={onSave}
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
}

export function ReportSettingsPanel(props: UseReportSettingsResult) {
  const { subscriptions, isLoading, error, saveError, savingReportType, saveSubscription } = props;
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [selectedType, setSelectedType] = useState<string | null>(null);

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

  // Default the selector to the first report type once the catalog loads.
  useEffect(() => {
    if (!selectedType && subscriptions.length > 0) {
      setSelectedType(subscriptions[0].report_type);
    }
  }, [selectedType, subscriptions]);

  const selected = subscriptions.find((s) => s.report_type === selectedType) ?? subscriptions[0];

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
              Choose who receives each automated report. Report names describe the
              content; delivery frequency is a setting on each one, independent of
              the name. Select a report type below to edit its recipients and schedule.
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
          <div class="mt-4">
            <div class="flex flex-wrap gap-2" role="tablist" aria-label="Report type">
              {subscriptions.map((sub) => (
                <button
                  key={sub.report_type}
                  type="button"
                  role="tab"
                  aria-selected={selected.report_type === sub.report_type}
                  class={`btn btn-sm ${selected.report_type === sub.report_type ? 'btn-primary' : 'btn-ghost'}`}
                  onClick={() => setSelectedType(sub.report_type)}
                >
                  {sub.label}
                </button>
              ))}
            </div>
            <ReportCard
              sub={selected}
              draft={drafts[selected.report_type] ?? initialDraft(selected)}
              isSavingThis={savingReportType === selected.report_type}
              onDraftChange={(patch) => updateDraft(selected.report_type, patch)}
              onSave={() => handleSave(selected)}
            />
          </div>
        )}
      </CardBody>
    </Card>
  );
}
