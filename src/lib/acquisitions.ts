/**
 * frontend/src/lib/acquisitions.ts
 *
 * Phase 5E.5 Acquisitions workspace model. Direct-to-Agent and Direct-to-Seller
 * are independent tracks derived from the server-resolved workspace modules;
 * each track owns its directory, work queue and module URLs. Unauthorized
 * tracks and modules are never returned, so callers cannot render or fetch
 * hidden surfaces.
 */

import type {
  WorkspaceContextResponse,
  WorkspaceDescriptor,
  WorkspaceModuleDescriptor,
} from '../api/client';

export type AcquisitionTrackKey = 'agent' | 'seller';

export interface AcquisitionTrackDefinition {
  key: AcquisitionTrackKey;
  label: string;
  moduleKey: string;
  directoryHref: string;
  workQueueModuleKey: string;
  workQueueHref: string;
}

export const ACQUISITION_TRACKS: AcquisitionTrackDefinition[] = [
  {
    key: 'agent',
    label: 'Direct to Agent',
    moduleKey: 'acquisitions.direct_to_agent',
    directoryHref: '/agents?owner=mine',
    workQueueModuleKey: 'personal.agent_work',
    workQueueHref: '/work?domain=agent',
  },
  {
    key: 'seller',
    label: 'Direct to Seller',
    moduleKey: 'acquisitions.direct_to_seller',
    directoryHref: '/leads?view=list&opportunity_owner=mine',
    workQueueModuleKey: 'personal.seller_work',
    workQueueHref: '/work?domain=lead',
  },
];

export function availableAcquisitionTracks(
  modules: WorkspaceModuleDescriptor[],
): AcquisitionTrackDefinition[] {
  const keys = new Set(modules.map((module) => module.key));
  return ACQUISITION_TRACKS.filter((track) => keys.has(track.moduleKey));
}

export interface AcquisitionTrackSelection {
  track: AcquisitionTrackDefinition | null;
  explicit: boolean;
}

export function resolveAcquisitionTrack(
  search: string,
  tracks: AcquisitionTrackDefinition[],
): AcquisitionTrackSelection {
  if (tracks.length === 0) return { track: null, explicit: false };
  const raw = (new URLSearchParams(search).get('track') || '').trim();
  if (raw) {
    const match = tracks.find((track) => track.key === raw);
    if (match) return { track: match, explicit: true };
    // An explicit unauthorized/unknown track never renders that track.
    return { track: tracks[0], explicit: false };
  }
  return { track: tracks[0], explicit: false };
}

const TRACK_MODULE_ORDER: Record<AcquisitionTrackKey, string[]> = {
  agent: [
    'acquisitions.direct_to_agent',
    'acquisitions.offers',
    'acquisitions.contracts',
    'acquisitions.release',
  ],
  seller: [
    'acquisitions.direct_to_seller',
    'acquisitions.handoffs',
    'acquisitions.offers',
    'acquisitions.contracts',
    'acquisitions.release',
  ],
};

export function acquisitionModuleHref(
  moduleKey: string,
  fallbackHref: string,
  track: AcquisitionTrackKey,
): string {
  if (moduleKey === 'acquisitions.direct_to_agent') return '/agents?owner=mine';
  if (moduleKey === 'acquisitions.direct_to_seller') {
    return '/leads?view=list&opportunity_owner=mine';
  }
  if (moduleKey === 'acquisitions.offers' || moduleKey === 'acquisitions.contracts') {
    return track === 'agent'
      ? '/agents?owner=mine'
      : '/leads?view=list&opportunity_owner=mine';
  }
  if (moduleKey === 'acquisitions.release') {
    return '/deals?scope=mine&responsibility=acquisitions';
  }
  if (moduleKey === 'acquisitions.handoffs') {
    return '/work?view=acquisition_handoffs';
  }
  return fallbackHref;
}

export interface AcquisitionTrackModule {
  module: WorkspaceModuleDescriptor;
  href: string;
}

export function buildAcquisitionTrackModules(
  workspace: WorkspaceDescriptor,
  track: AcquisitionTrackKey,
): AcquisitionTrackModule[] {
  const byKey = new Map(workspace.modules.map((module) => [module.key, module]));
  const ordered: AcquisitionTrackModule[] = [];
  for (const key of TRACK_MODULE_ORDER[track]) {
    const module = byKey.get(key);
    if (!module) continue;
    ordered.push({
      module,
      href: acquisitionModuleHref(module.key, module.href, track),
    });
  }
  return ordered;
}

export function trackWorkQueueHref(
  track: AcquisitionTrackDefinition,
  personalModules: WorkspaceModuleDescriptor[],
): string | null {
  const queue = personalModules.find(
    (module) => module.key === track.workQueueModuleKey,
  );
  if (!queue) return null;
  return queue.href || track.workQueueHref;
}

export function acquisitionOversightWorkspace(
  workspaces: WorkspaceDescriptor[],
): WorkspaceDescriptor | null {
  return workspaces.find((workspace) => workspace.key === 'team_oversight') || null;
}

export function hasAcquisitionContext(
  context: WorkspaceContextResponse | null | undefined,
): boolean {
  if (!context?.enabled) return false;
  const workspace = context.workspaces.find(
    (item) => item.key === 'acquisitions',
  );
  return Boolean(workspace && workspace.modules.length > 0);
}
