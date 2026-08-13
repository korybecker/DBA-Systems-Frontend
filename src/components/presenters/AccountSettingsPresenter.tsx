/**
 * frontend/src/components/presenters/AccountSettingsPresenter.tsx
 *
 * Presenter for the Account Settings page (/settings). Pure props-only
 * tab shell: Profile (read-only account details) and API Keys
 * (delegated to ApiKeysPanel). All state lives in the page's hooks.
 */

import type { OperatorProfile } from '../../lib/auth';
import type { UseApiKeysResult } from '../../hooks/useApiKeys';
import type { UseContractTemplatesResult } from '../../hooks/useContractTemplates';
import type { UseNotificationSettingsResult } from '../../hooks/useNotificationSettings';
import { isAdmin } from '../../lib/auth';
import { Badge, Card, CardBody, CardTitle, PageHeader } from '../ui';
import { ApiKeysPanel } from './ApiKeysPanel';
import { ContractDefaultsPanel } from './ContractDefaultsPanel';
import { NotificationSettingsPanel } from './NotificationSettingsPanel';

export type SettingsTab = 'profile' | 'api-keys' | 'notifications' | 'contract-defaults';

export interface AccountSettingsPresenterProps {
  activeTab: SettingsTab;
  onTabChange: (tab: SettingsTab) => void;
  profile: OperatorProfile | null;
  apiKeys: UseApiKeysResult;
  contractDefaults: UseContractTemplatesResult;
  notificationSettings: UseNotificationSettingsResult;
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
  notificationSettings,
}: AccountSettingsPresenterProps) {
  const fullName = profile
    ? `${profile.first_name ?? ''} ${profile.last_name ?? ''}`.trim() || profile.username
    : '';

  return (
    <div class="space-y-6">
      <PageHeader title="Account Settings" />

      <div role="tablist" class="tabs tabs-boxed w-fit">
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
            class={`tab ${activeTab === 'contract-defaults' ? 'tab-active' : ''}`}
            onClick={() => onTabChange('contract-defaults')}
            data-testid="contract-defaults-tab"
          >
            Contract Defaults
          </a>
        )}
      </div>

      {activeTab === 'notifications' ? (
        <NotificationSettingsPanel {...notificationSettings} />
      ) : activeTab === 'contract-defaults' ? (
        isAdmin.value ? (
          <ContractDefaultsPanel {...contractDefaults} />
        ) : (
          <Card>
            <CardBody><p class="text-sm text-base-content/60">Contract Defaults are ADMIN-only.</p></CardBody>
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
        <ApiKeysPanel {...apiKeys} />
      )}
    </div>
  );
}
