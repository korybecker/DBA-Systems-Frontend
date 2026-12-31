/**
 * frontend/src/components/presenters/AcquisitionsWorkspacePresenter.tsx
 *
 * Phase 5E.5 Acquisitions workspace hub. Renders independent Direct-to-Agent
 * and Direct-to-Seller tracks from server-authorized modules, with personal
 * operational links separated from managerial oversight links. Unauthorized
 * tracks/modules are absent from props and therefore never rendered.
 */

import { Link } from 'wouter-preact';
import type { WorkspaceDescriptor } from '../../api/client';
import {
  type AcquisitionTrackDefinition,
  type AcquisitionTrackKey,
  type AcquisitionTrackModule,
} from '../../lib/acquisitions';
import { Badge, Card, CardBody, CardTitle, EmptyState, PageHeader } from '../ui';

const SCOPE_LABELS: Record<string, string> = {
  personal: 'Personal workspace',
  team: 'Team workspace',
  company: 'Company workspace',
};

export interface AcquisitionsWorkspacePresenterProps {
  workspace: WorkspaceDescriptor;
  workspaces: WorkspaceDescriptor[];
  primaryWorkspaceKey: string | null;
  tracks: AcquisitionTrackDefinition[];
  activeTrack: AcquisitionTrackDefinition | null;
  trackModules: AcquisitionTrackModule[];
  workQueueHref: string | null;
  oversightWorkspace: WorkspaceDescriptor | null;
  onTrackSelect: (key: AcquisitionTrackKey) => void;
}

export function AcquisitionsWorkspacePresenter({
  workspace,
  workspaces,
  primaryWorkspaceKey,
  tracks,
  activeTrack,
  trackModules,
  workQueueHref,
  oversightWorkspace,
  onTrackSelect,
}: AcquisitionsWorkspacePresenterProps) {
  return (
    <div class="space-y-6" data-testid="workspace-hub-acquisitions">
      <PageHeader
        title={
          <span class="inline-flex items-center gap-2">
            {workspace.label}
            {workspace.key === primaryWorkspaceKey && (
              <Badge variant="primary" size="sm">Primary</Badge>
            )}
          </span>
        }
        subtitle={workspace.description}
        actions={
          <div class="flex flex-wrap items-center gap-2">
            <Badge variant="outline" size="sm">
              {SCOPE_LABELS[workspace.scope] || workspace.scope}
            </Badge>
            <Link href="/dashboard" class="btn btn-ghost btn-sm" data-testid="workspace-home-link">
              Home
            </Link>
          </div>
        }
      />

      {workspaces.length > 1 && (
        <nav
          class="flex flex-wrap gap-2"
          aria-label="Workspace switcher"
          data-testid="workspace-switcher"
        >
          {workspaces.map((item) => (
            <Link
              key={item.key}
              href={item.href}
              class={`btn btn-sm ${item.key === workspace.key ? 'btn-primary' : 'btn-ghost'}`}
              data-testid={`workspace-switch-${item.key}`}
            >
              {item.label}
            </Link>
          ))}
        </nav>
      )}

      {tracks.length === 0 || !activeTrack ? (
        <EmptyState>No acquisition tracks are available for your access.</EmptyState>
      ) : (
        <>
          <div class="tabs tabs-boxed w-fit max-w-full overflow-x-auto" role="tablist"
            aria-label="Acquisition tracks" data-testid="acquisition-track-tabs">
            {tracks.map((track) => {
              const selected = track.key === activeTrack.key;
              return (
                <button
                  key={track.key}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  class={`tab whitespace-nowrap ${selected ? 'tab-active' : ''}`}
                  onClick={() => onTrackSelect(track.key)}
                  data-testid={`acquisition-track-${track.key}`}
                >
                  {track.label}
                </button>
              );
            })}
          </div>

          <section
            class="space-y-4"
            data-testid={`acquisition-track-panel-${activeTrack.key}`}
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 class="text-xl font-bold">Personal operational scope</h2>
                <p class="text-sm text-base-content/60">
                  {activeTrack.label} work assigned to you, with URL-backed filters.
                </p>
              </div>
              <div class="flex flex-wrap gap-2">
                <Link
                  href={activeTrack.directoryHref}
                  class="btn btn-primary btn-sm"
                  data-testid={`acquisition-directory-${activeTrack.key}`}
                >
                  Open {activeTrack.label} directory
                </Link>
                {workQueueHref && (
                  <Link
                    href={workQueueHref}
                    class="btn btn-outline btn-sm"
                    data-testid={`acquisition-work-queue-${activeTrack.key}`}
                  >
                    Open {activeTrack.label} work queue
                  </Link>
                )}
              </div>
            </div>

            {trackModules.length === 0 ? (
              <EmptyState>No modules are available in this track.</EmptyState>
            ) : (
              <div class="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {trackModules.map(({ module, href }) => (
                  <Card key={module.key} testId={`acquisition-module-${module.key}`}>
                    <CardBody class="gap-2">
                      <CardTitle className="text-base">{module.label}</CardTitle>
                      <p class="text-sm text-base-content/65">{module.description}</p>
                      <div class="pt-1">
                        <Link
                          href={href}
                          class="btn btn-outline btn-sm"
                          data-testid={`acquisition-module-open-${module.key}`}
                        >
                          Open
                        </Link>
                      </div>
                    </CardBody>
                  </Card>
                ))}
              </div>
            )}
          </section>

          {oversightWorkspace && oversightWorkspace.modules.length > 0 && (
            <section
              class="space-y-3 border-t border-base-300 pt-6"
              data-testid="acquisition-oversight"
            >
              <div>
                <h2 class="text-xl font-bold">
                  {oversightWorkspace.scope === 'company' ? 'Company oversight' : 'Managerial oversight'}
                </h2>
                <p class="text-sm text-base-content/60">
                  {oversightWorkspace.description}
                </p>
              </div>
              <div class="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {oversightWorkspace.modules.map((module) => (
                  <Card
                    key={module.key}
                    testId={`acquisition-oversight-module-${module.key}`}
                  >
                    <CardBody class="gap-2">
                      <CardTitle className="text-base">{module.label}</CardTitle>
                      <p class="text-sm text-base-content/65">{module.description}</p>
                      <div class="pt-1">
                        <Link
                          href={module.href}
                          class="btn btn-ghost btn-sm"
                          data-testid={`acquisition-oversight-open-${module.key}`}
                        >
                          Open
                        </Link>
                      </div>
                    </CardBody>
                  </Card>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
