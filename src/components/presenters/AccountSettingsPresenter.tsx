/**
 * frontend/src/components/presenters/AccountSettingsPresenter.tsx
 *
 * Presenter for the Account Settings page (/settings). Pure props-only
 * tab shell: Profile (read-only account details), API Keys
 * (delegated to ApiKeysPanel), Notifications (two-tier preferences), and
 * Organization (admin-only: Facebook lead SMS alerts, email report
 * subscriptions + contract defaults). All state lives in the page's hooks.
 */

import type { OperatorProfile } from '../../lib/auth';
import type { UseApiKeysResult } from '../../hooks/useApiKeys';
import type { UseContractTemplatesResult } from '../../hooks/useContractTemplates';
import type { UseFacebookLeadSmsResult } from '../../hooks/useFacebookLeadSms';
import type { UseNotificationSettingsResult } from '../../hooks/useNotificationSettings';
import type { UseReportSettingsResult } from '../../hooks/useReportSettings';
import type { UseSmsTemplatesResult } from '../../hooks/useSmsTemplates';
import { isAdmin } from '../../lib/auth';
import { Badge, Card, CardBody, CardTitle, PageHeader } from '../ui';
import { ApiKeysPanel } from './ApiKeysPanel';
import { ContractDefaultsPanel } from './ContractDefaultsPanel';
import { FacebookLeadSmsPanel } from './FacebookLeadSmsPanel';
import { NotificationSettingsPanel } from './NotificationSettingsPanel';
import { ReportSettingsPanel } from './ReportSettingsPanel';
import { SmsTemplatesPanel } from './SmsTemplatesPanel';

export type SettingsTab = 'profile' | 'api-keys' | 'notifications' | 'organization';

export interface AccountSettingsPresenterProps {
  activeTab: SettingsTab;
  onTabChange: (tab: SettingsTab) => void;
  profile: OperatorProfile | null;
  apiKeys: UseApiKeysResult;
  contractDefaults: UseContractTemplatesResult;
  facebookLeadSms: UseFacebookLeadSmsResult;
  notificationSettings: UseNotificationSettingsResult;
  reportSettings: UseReportSettingsResult;
  smsTemplates: UseSmsTemplatesResult;
  /** Read-only demo account: API key creation disabled. */
  isDemo?: boolean;
}

function ProfileRow({ label, children }: { label: string; children: preact.ComponentChildren }) {
  return (
    <div class="flex items-center justify-between gap-4 py-3 border-b border-base-300 last:border-b-0">
      <span class="text-sm text-base-content/60">{label}</span>
      <span class="font-semibold text-right">{children}</span>
    </div>
  );
}

export function AccountSettingsPresenter({
  activeTab,
  onTabChange,
  profile,
  apiKeys,
  contractDefaults,
  facebookLeadSms,
  notificationSettings,
  reportSettings,
  smsTemplates,
  isDemo = false,
}: AccountSettingsPresenterProps) {
  const fullName = profile
    ? `${profile.first_name ?? ''} ${profile.last_name ?? ''}`.trim() || profile.username
    : '';

  return (
    <div class="space-y-6">
      <PageHeader title="Account Settings" />

      <div role="tablist" class="tabs tabs-boxed w-full flex flex-wrap">
        <a
          role="tab"
          class={`tab ${activeTab === 'profile' ? 'tab-active' : ''}`}
          onClick={() => onTabChange('profile')}
        >
          Profile
        </a>
        <a
          role="tab"
          class={`tab ${activeTab === 'api-keys' ? 'tab-active' : ''}`}
          onClick={() => onTabChange('api-keys')}
          data-testid="api-keys-tab"
        >
          API Keys
        </a>
        <a
          role="tab"
          class={`tab ${activeTab === 'notifications' ? 'tab-active' : ''}`}
          onClick={() => onTabChange('notifications')}
          data-testid="notifications-tab"
        >
          Notifications
        </a>
        {isAdmin.value && (
          <a
            role="tab"
            class={`tab ${activeTab === 'organization' ? 'tab-active' : ''}`}
            onClick={() => onTabChange('organization')}
            data-testid="organization-tab"
          >
            Organization
          </a>
        )}
      </div>

      {activeTab === 'notifications' ? (
        <NotificationSettingsPanel {...notificationSettings} />
      ) : activeTab === 'organization' ? (
        isAdmin.value ? (
          <div class="space-y-6">
            <FacebookLeadSmsPanel {...facebookLeadSms} />
            <ReportSettingsPanel {...reportSettings} />
            <SmsTemplatesPanel {...smsTemplates} />
            <ContractDefaultsPanel {...contractDefaults} />
          </div>
        ) : (
          <Card>
            <CardBody><p class="text-sm text-base-content/60">Organization settings are ADMIN-only.</p></CardBody>
          </Card>
        )
      ) : activeTab === 'profile' ? (
        <Card>
          <CardBody>
            <CardTitle>Profile</CardTitle>
            <div class="mt-2">
              <ProfileRow label="Name">{fullName || '—'}</ProfileRow>
              <ProfileRow label="Username">{profile?.username ?? '—'}</ProfileRow>
              <ProfileRow label="Email">{profile?.email ?? '—'}</ProfileRow>
              <ProfileRow label="Role">
                <Badge variant={profile?.role === 'admin' ? 'primary' : 'neutral'} size="sm">
                  {profile?.role ?? '—'}
                </Badge>
              </ProfileRow>
              <ProfileRow label="Organization">{profile?.organization?.name ?? '—'}</ProfileRow>
            </div>
          </CardBody>
        </Card>
      ) : (
        <ApiKeysPanel {...apiKeys} demoMode={isDemo} />
      )}
    </div>
  );
}
