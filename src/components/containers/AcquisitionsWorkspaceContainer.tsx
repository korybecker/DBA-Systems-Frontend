/**
 * frontend/src/components/containers/AcquisitionsWorkspaceContainer.tsx
 *
 * Phase 5E.5 Acquisitions workspace container. Resolves the active track from
 * URL-backed state (?track=agent|seller), canonicalizes invalid/unauthorized
 * tracks to an authorized default, and passes only server-authorized modules
 * to the presenter. No module-specific data is fetched here.
 */

import { useEffect, useMemo } from 'preact/hooks';
import type { WorkspaceContextResponse, WorkspaceDescriptor, WorkspaceModuleDescriptor } from '../../api/client';
import {
  acquisitionOversightWorkspace,
  availableAcquisitionTracks,
  buildAcquisitionTrackModules,
  resolveAcquisitionTrack,
  trackWorkQueueHref,
  type AcquisitionTrackKey,
} from '../../lib/acquisitions';
import { useUrlFilters } from '../../hooks/useUrlFilters';
import { AcquisitionsWorkspacePresenter } from '../presenters/AcquisitionsWorkspacePresenter';

const TRACK_FILTER_DEFAULTS = { track: '' };

export interface AcquisitionsWorkspaceContainerProps {
  workspace: WorkspaceDescriptor;
  workspaces: WorkspaceDescriptor[];
  primaryWorkspaceKey: string | null;
  context: WorkspaceContextResponse;
  personalModules?: WorkspaceModuleDescriptor[];
}

export function AcquisitionsWorkspaceContainer({
  workspace,
  workspaces,
  primaryWorkspaceKey,
  context,
  personalModules,
}: AcquisitionsWorkspaceContainerProps) {
  const [filters, setFilters] = useUrlFilters(TRACK_FILTER_DEFAULTS);
  const tracks = useMemo(
    () => availableAcquisitionTracks(workspace.modules),
    [workspace.modules],
  );
  const search = filters.track ? `?track=${encodeURIComponent(filters.track)}` : '';
  const selection = useMemo(
    () => resolveAcquisitionTrack(search, tracks),
    [search, tracks],
  );
  const activeTrack = selection.track;

  useEffect(() => {
    if (!activeTrack) return;
    if (!selection.explicit) {
      setFilters({ track: activeTrack.key }, { replace: true });
    }
  }, [activeTrack, selection.explicit, setFilters]);

  const trackModules = useMemo(
    () => (activeTrack ? buildAcquisitionTrackModules(workspace, activeTrack.key) : []),
    [workspace, activeTrack],
  );
  const workQueueHref = useMemo(
    () => (activeTrack
      ? trackWorkQueueHref(activeTrack, personalModules || context.personal_modules || [])
      : null),
    [activeTrack, personalModules, context.personal_modules],
  );
  const oversightWorkspace = useMemo(
    () => acquisitionOversightWorkspace(workspaces),
    [workspaces],
  );

  const handleTrackSelect = (key: AcquisitionTrackKey) => {
    if (key === activeTrack?.key) return;
    setFilters({ track: key });
  };

  return (
    <AcquisitionsWorkspacePresenter
      workspace={workspace}
      workspaces={workspaces}
      primaryWorkspaceKey={primaryWorkspaceKey}
      tracks={tracks}
      activeTrack={activeTrack}
      trackModules={trackModules}
      workQueueHref={workQueueHref}
      oversightWorkspace={oversightWorkspace}
      onTrackSelect={handleTrackSelect}
    />
  );
}
