/**
 * frontend/src/lib/campaignLists.test.ts
 *
 * Guards for the "never demote an Active Deals deal" rule and the ad-hoc
 * dialer marker. The follow-up/Nurture surfaces (power dialer, Agents page,
 * Calendar) share these helpers so the rule cannot drift between them.
 */

import { describe, expect, it } from 'vitest';
import {
  AD_HOC_DIALER_LIST_ID,
  customAgentLists,
  directoryAgentLists,
  isAgentInActiveDeals,
  isBuyerInActiveDeals,
  isDirectoryAgent,
} from './campaignLists';

describe('Active Deals guards', () => {
  it('treats either the status or the list as Active Deals for agents', () => {
    expect(
      isAgentInActiveDeals({ connection_status: 'Active Deals', list_id: null }),
    ).toBe(true);
    expect(
      isAgentInActiveDeals({
        connection_status: 'Nurture',
        list_id: 'agent-active-deals-list',
      }),
    ).toBe(true);
    expect(
      isAgentInActiveDeals({
        connection_status: 'Cold',
        list_id: 'agent-nurture-list',
      }),
    ).toBe(false);
  });

  it('uses the buyer Active Deals list only', () => {
    expect(isBuyerInActiveDeals({ list_id: 'buyer-active-deals-list' })).toBe(true);
    expect(isBuyerInActiveDeals({ list_id: 'buyer-nurture-list' })).toBe(false);
    expect(isBuyerInActiveDeals({ list_id: null })).toBe(false);
  });
});

describe('ad-hoc dialer marker', () => {
  it('is a reserved non-list slug', () => {
    expect(AD_HOC_DIALER_LIST_ID).toBe('all');
  });
});

describe('directory list separation', () => {
  const lists = [
    { id: 'agent-nurture-list', name: 'Nurture' },
    { id: 'custom-1', name: 'Custom' },
    { id: 'dir-1', name: 'Saint Louis, MO', is_directory: true },
  ] as any;

  it('keeps directory lists out of the confirmed campaign list picker', () => {
    expect(customAgentLists(lists).map((list) => list.id)).toEqual(['custom-1']);
  });

  it('returns only directory lists for the Directory sidebar section', () => {
    expect(directoryAgentLists(lists).map((list) => list.id)).toEqual(['dir-1']);
  });

  it('identifies directory agents by phone_type or directory list membership', () => {
    expect(isDirectoryAgent({ phone_type: 'directory', list_id: null }, lists)).toBe(true);
    expect(isDirectoryAgent({ phone_type: null, list_id: 'dir-1' }, lists)).toBe(true);
    expect(isDirectoryAgent({ phone_type: 'direct', list_id: 'custom-1' }, lists)).toBe(false);
    expect(isDirectoryAgent({ phone_type: null, list_id: null }, lists)).toBe(false);
  });
});
