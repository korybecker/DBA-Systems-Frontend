/**
 * frontend/src/components/presenters/NotificationSettingsPanel.tsx
 *
 * Presenter for the Settings → Notifications tab. Pure props-only UI driven
 * by hooks/useNotificationSettings:
 *
 * - "Mandatory notifications" (top): admin-controlled organization-wide
 *   switches. Admins toggle them; every other role sees them disabled with
 *   a "managed by your administrator" hint.
 * - "Optional notifications" (bottom): per-operator switches every user
 *   controls for themselves.
 *
 * The event labels/descriptions come from the backend NOTIFICATION_CATALOG
 * via GET /api/notifications/preferences — no vocabulary is duplicated here.
 */

import { isAdmin } from '../../lib/auth';
import type { UseNotificationSettingsResult } from '../../hooks/useNotificationSettings';
import type { NotificationPreferenceItem } from '../../api/client';
import { Alert, Card, CardBody, CardTitle, LoadingBlock } from '../ui';

interface PreferenceRowProps {
  item: NotificationPreferenceItem;
  disabled: boolean;
  saving: boolean;
  onChange: (item: NotificationPreferenceItem, enabled: boolean) => void;
}

function PreferenceRow({ item, disabled, saving, onChange }: PreferenceRowProps) {
  return (
    <div class="flex items-center justify-between gap-4 py-3 border-b border-base-300 last:border-b-0">
      <div>
        <p class="font-medium text-sm text-base-content">{item.label}</p>
        <p class="text-sm text-base-content/60">{item.description}</p>
      </div>
      <label class="flex items-center gap-2 shrink-0">
        <input
          type="checkbox"
          class="toggle toggle-primary"
          checked={item.enabled}
          disabled={disabled || saving}
          onChange={(e) => onChange(item, e.currentTarget.checked)}
          aria-label={item.label}
          data-testid={`notif-toggle-${item.event_type}`}
        />
      </label>
    </div>
  );
}

export function NotificationSettingsPanel(props: UseNotificationSettingsResult) {
  const { preferences, isLoading, error, savingEventType, saveError, toggle } = props;

  if (isLoading) {
    return <LoadingBlock />;
  }

  if (error) {
    return <Alert variant="error">{error}</Alert>;
  }

  if (!preferences) {
    return null;
  }

  const mandatory = preferences.filter((p) => p.tier === 'mandatory');
  const optional = preferences.filter((p) => p.tier === 'optional');

  return (
    <div class="space-y-6">
      {saveError && <Alert variant="error">{saveError}</Alert>}

      <Card>
        <CardBody>
          <CardTitle>Mandatory notifications</CardTitle>
          <p class="text-sm text-base-content/60 mt-1">
            {isAdmin.value
              ? 'Applied organization-wide to every operator. Only administrators can change these.'
              : 'Applied organization-wide by your administrator. You cannot change these individually.'}
          </p>
          <div class="mt-2">
            {mandatory.map((item) => (
              <PreferenceRow
                key={item.event_type}
                item={item}
                disabled={!isAdmin.value}
                saving={savingEventType === item.event_type}
                onChange={toggle}
              />
            ))}
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardBody>
          <CardTitle>Optional notifications</CardTitle>
          <p class="text-sm text-base-content/60 mt-1">
            Each operator controls these for themselves.
          </p>
          <div class="mt-2">
            {optional.map((item) => (
              <PreferenceRow
                key={item.event_type}
                item={item}
                disabled={false}
                saving={savingEventType === item.event_type}
                onChange={toggle}
              />
            ))}
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
