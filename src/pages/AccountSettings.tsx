/**
 * frontend/src/pages/AccountSettings.tsx
 *
 * Account Settings page (/settings), reachable from the navbar avatar
 * dropdown. Thin wiring: tab selection is synced to the ?tab= query
 * param (deep-linkable), profile comes from the global auth signal, and
 * all API-key state lives in hooks/useApiKeys.ts. Renders via
 * AccountSettingsPresenter.
 */

import { useLocation, useSearch } from 'wouter-preact';
import {
  AccountSettingsPresenter,
  type SettingsTab,
} from '../components/presenters/AccountSettingsPresenter';
import { useApiKeys } from '../hooks/useApiKeys';
import { useFacebookLeadSms } from '../hooks/useFacebookLeadSms';
import { useNotificationSettings } from '../hooks/useNotificationSettings';
import { useReportSettings } from '../hooks/useReportSettings';
import { useSmsTemplates } from '../hooks/useSmsTemplates';
import { authState, isDemo } from '../lib/auth';

import { useContractTemplates } from '../hooks/useContractTemplates';

const VALID_TABS: readonly SettingsTab[] = ['profile', 'api-keys', 'notifications', 'organization'];

export function AccountSettings() {
  const [, navigate] = useLocation();
  const search = useSearch();

  // Defensive normalization at the URL boundary: unknown/missing ?tab=
  // values fall back to the Profile tab.
  const rawTab = new URLSearchParams(search).get('tab');
  const activeTab: SettingsTab = VALID_TABS.includes(rawTab as SettingsTab)
    ? (rawTab as SettingsTab)
    : 'profile';

  const onTabChange = (tab: SettingsTab) => {
    navigate(tab === 'profile' ? '/settings' : `/settings?tab=${tab}`, { replace: true });
  };

  const apiKeys = useApiKeys();
  const contractDefaults = useContractTemplates();
  const facebookLeadSms = useFacebookLeadSms();
  const notificationSettings = useNotificationSettings();
  const reportSettings = useReportSettings();
  const smsTemplates = useSmsTemplates();

  return (
    <AccountSettingsPresenter
      activeTab={activeTab}
      onTabChange={onTabChange}
      profile={authState.value.profile}
      apiKeys={apiKeys}
      contractDefaults={contractDefaults}
      facebookLeadSms={facebookLeadSms}
      notificationSettings={notificationSettings}
      reportSettings={reportSettings}
      smsTemplates={smsTemplates}
      isDemo={isDemo.value}
    />
  );
}
