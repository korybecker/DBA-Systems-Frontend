/**
 * frontend/src/lib/acquisitions.test.ts
 *
 * Phase 5E.5 Acquisitions workspace track/module resolution contracts.
 */

import { describe, expect, it } from 'vitest';
import type { WorkspaceDescriptor, WorkspaceModuleDescriptor } from '../api/client';
import {
  ACQUISITION_TRACKS,
  acquisitionModuleHref,
  acquisitionOversightWorkspace,
  availableAcquisitionTracks,
  buildAcquisitionTrackModules,
  resolveAcquisitionTrack,
  trackWorkQueueHref,
} from './acquisitions';

function module(key: string, href = '/base'): WorkspaceModuleDescriptor {
  return { key, label: key, description: '', href, workspace: null };
}

describe('Acquisitions tracks', () => {
  it('keeps Direct-to-Agent and Direct-to-Seller independent', () => {
    const agentOnly = availableAcquisitionTracks([
      module('acquisitions.direct_to_agent', '/agents'),
    ]);
    expect(agentOnly.map((track) => track.key)).toEqual(['agent']);

    const sellerOnly = availableAcquisitionTracks([
      module('acquisitions.direct_to_seller', '/leads'),
    ]);
    expect(sellerOnly.map((track) => track.key)).toEqual(['seller']);
    expect(agentOnly[0].workQueueModuleKey).toBe('personal.agent_work');
    expect(sellerOnly[0].workQueueModuleKey).toBe('personal.seller_work');
  });

  it('resolves explicit authorized tracks and never selects an unauthorized track', () => {
    const tracks = ACQUISITION_TRACKS.filter((track) => track.key === 'agent');
    expect(resolveAcquisitionTrack('?track=agent', tracks)).toEqual({
      track: tracks[0],
      explicit: true,
    });
    const unauthorized = resolveAcquisitionTrack('?track=seller', tracks);
    expect(unauthorized.track?.key).toBe('agent');
    expect(unauthorized.explicit).toBe(false);
  });

  it('builds track modules only from server-authorized modules with URL-backed filters', () => {
    const workspace: WorkspaceDescriptor = {
      key: 'acquisitions',
      label: 'Acquisitions',
      description: '',
      scope: 'personal',
      href: '/workspaces/acquisitions',
      modules: [
        module('acquisitions.direct_to_agent', '/agents'),
        module('acquisitions.direct_to_seller', '/leads'),
        module('acquisitions.offers', '/leads'),
        module('acquisitions.release', '/deals?scope=mine&responsibility=acquisitions'),
      ],
    };
    const agentModules = buildAcquisitionTrackModules(workspace, 'agent');
    expect(agentModules.map((item) => item.module.key)).toEqual([
      'acquisitions.direct_to_agent',
      'acquisitions.offers',
      'acquisitions.release',
    ]);
    expect(agentModules.map((item) => item.href)).toEqual([
      '/agents?owner=mine',
      '/agents?owner=mine',
      '/deals?scope=mine&responsibility=acquisitions',
    ]);
    const sellerModules = buildAcquisitionTrackModules(workspace, 'seller');
    expect(sellerModules.map((item) => item.module.key)).toEqual([
      'acquisitions.direct_to_seller',
      'acquisitions.offers',
      'acquisitions.release',
    ]);
    expect(sellerModules[0].href).toBe('/leads?view=list&opportunity_owner=mine');
    expect(sellerModules[1].href).toBe('/leads?view=list&opportunity_owner=mine');
    // Handoffs are not rendered unless the server grants acquisitions.handoffs.
    expect(sellerModules.some((item) => item.module.key === 'acquisitions.handoffs'))
      .toBe(false);
  });

  it('routes module URLs through canonical canonical record views', () => {
    expect(acquisitionModuleHref('acquisitions.contracts', '/leads', 'agent'))
      .toBe('/agents?owner=mine');
    expect(acquisitionModuleHref('acquisitions.contracts', '/leads', 'seller'))
      .toBe('/leads?view=list&opportunity_owner=mine');
    expect(acquisitionModuleHref('acquisitions.handoffs', '/work?view=acquisition_handoffs', 'seller'))
      .toBe('/work?view=acquisition_handoffs');
  });

  it('links work queues only for authorized personal queue modules', () => {
    const sellerTrack = ACQUISITION_TRACKS.find((track) => track.key === 'seller')!;
    expect(trackWorkQueueHref(sellerTrack, [
      module('personal.seller_work', '/work?domain=lead'),
    ])).toBe('/work?domain=lead');
    expect(trackWorkQueueHref(sellerTrack, [
      module('personal.agent_work', '/work?domain=agent'),
    ])).toBeNull();
  });

  it('separates managerial oversight workspace links', () => {
    const oversight: WorkspaceDescriptor = {
      key: 'team_oversight',
      label: 'Team Oversight',
      description: '',
      scope: 'team',
      href: '/workspaces/team-oversight',
      modules: [module('team_oversight.acquisition_handoffs', '/work?view=acquisition_handoffs&scope=team')],
    };
    expect(acquisitionOversightWorkspace([
      { ...oversight, key: 'acquisitions' },
      oversight,
    ])?.key).toBe('team_oversight');
    expect(acquisitionOversightWorkspace([])).toBeNull();
  });
});
