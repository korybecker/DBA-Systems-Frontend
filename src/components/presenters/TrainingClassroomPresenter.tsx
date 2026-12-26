/**
 * frontend/src/components/presenters/TrainingClassroomPresenter.tsx
 *
 * Persistent Academy classroom layout: curriculum sidebar + central learning
 * area. Shared by employee program/lesson routes and administrator Preview
 * Mode. The sidebar is collapsible on desktop and becomes a drawer on small
 * screens; the preview banner stays visible with a clear Exit Preview action.
 */

import { useEffect, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { Link } from 'wouter-preact';
import type { AcademyProgramDetail } from '../../lib/academy';
import { Button } from '../ui';
import { TrainingClassroomSidebar } from './TrainingClassroomSidebar';

export interface TrainingClassroomPresenterProps {
  program: AcademyProgramDetail | null;
  programLoading?: boolean;
  programError?: string | null;
  currentLessonId?: string | null;
  preview?: boolean;
  exitHref?: string;
  exitLabel?: string;
  children: ComponentChildren;
}

function SidebarPlaceholder({ loading }: { loading: boolean }) {
  return (
    <div class="space-y-2" data-testid="classroom-sidebar-state">
      {loading ? (
        <>
          <div class="skeleton h-9 w-full rounded-box" />
          <div class="skeleton h-16 w-full rounded-box" />
          <div class="skeleton h-16 w-full rounded-box" />
        </>
      ) : (
        <p class="text-xs text-base-content/50 px-2">Curriculum is not available right now.</p>
      )}
    </div>
  );
}

export function TrainingClassroomPresenter({
  program,
  programLoading = false,
  programError = null,
  currentLessonId = null,
  preview = false,
  exitHref,
  exitLabel,
  children,
}: TrainingClassroomPresenterProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [currentLessonId]);

  const resolvedExitHref = exitHref ?? (preview ? '/training/admin' : '/training');
  const resolvedExitLabel =
    exitLabel ?? (preview ? 'Academy Administration' : 'Academy');

  const sidebarBody = program ? (
    <TrainingClassroomSidebar
      program={program}
      currentLessonId={currentLessonId}
      preview={preview}
    />
  ) : (
    <SidebarPlaceholder loading={programLoading} />
  );

  return (
    <div data-testid="training-classroom" data-preview={preview ? 'true' : undefined}>
      <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div class="flex items-center gap-2 min-w-0">
          <Link href={resolvedExitHref}>
            <Button variant="ghost" size="sm" outline testId="classroom-exit-btn">
              ← {resolvedExitLabel}
            </Button>
          </Link>
          {program && (
            <span class="hidden sm:inline text-sm text-base-content/60 truncate">
              {program.title}
            </span>
          )}
        </div>
        <div class="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            outline
            class="lg:hidden"
            onClick={() => setMobileOpen(true)}
            testId="classroom-mobile-sidebar-btn"
          >
            Curriculum
          </Button>
          <Button
            variant="ghost"
            size="sm"
            outline
            class="hidden lg:inline-flex"
            onClick={() => setCollapsed((value) => !value)}
            testId="classroom-sidebar-toggle"
            aria-expanded={!collapsed}
          >
            {collapsed ? 'Show curriculum' : 'Hide curriculum'}
          </Button>
        </div>
      </div>

      {preview && (
        <div
          class="sticky top-[4.25rem] z-40 bg-warning/15 border border-warning rounded-box px-4 py-3 mb-4 flex flex-wrap items-center justify-between gap-3"
          role="status"
          data-testid="preview-mode-banner"
        >
          <div class="flex flex-wrap items-center gap-2">
            <span class="badge badge-warning font-semibold">Preview Mode</span>
            <span class="text-sm">
              Employee perspective preview of published and draft content. Progress,
              assessment history, qualification records and production CRM data are not
              modified.
            </span>
          </div>
          <Link href="/training/admin">
            <Button size="sm" variant="warning" outline testId="exit-preview-btn">
              Exit Preview
            </Button>
          </Link>
        </div>
      )}

      {programError && !program && (
        <p class="text-xs text-warning mb-2">{programError}</p>
      )}

      <div class="flex items-start gap-6">
        {!collapsed && (
          <aside
            class="hidden lg:block w-72 shrink-0 sticky top-[4.75rem] max-h-[calc(100vh-6rem)] overflow-y-auto pr-1"
            aria-label="Curriculum"
          >
            {sidebarBody}
          </aside>
        )}

        {mobileOpen && (
          <div class="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Curriculum">
            <div
              class="absolute inset-0 bg-base-content/40"
              onClick={() => setMobileOpen(false)}
            />
            <aside class="absolute left-0 top-0 bottom-0 w-80 max-w-[86vw] bg-base-100 p-3 overflow-y-auto shadow-xl">
              <div class="flex items-center justify-between mb-3">
                <span class="font-bold">Curriculum</span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setMobileOpen(false)}
                  testId="classroom-mobile-sidebar-close"
                >
                  Close
                </Button>
              </div>
              {sidebarBody}
            </aside>
          </div>
        )}

        <div class="min-w-0 flex-1 w-full max-w-4xl mx-auto" data-testid="classroom-main">
          {children}
        </div>
      </div>
    </div>
  );
}
