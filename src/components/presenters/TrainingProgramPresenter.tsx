/**
 * frontend/src/components/presenters/TrainingProgramPresenter.tsx
 *
 * Academy classroom program overview (central area): program status, progress
 * summary, requirement breakdown, resume/start action and preview metadata.
 * Unit/lesson navigation lives in the persistent classroom sidebar
 * (TrainingClassroomSidebar) so this view stays focused on the program.
 */

import { Link } from 'wouter-preact';
import type {
  AcademyProgramDetail,
  AcademyUnitView,
} from '../../lib/academy';
import {
  QUALIFICATION_STATUS_LABELS,
} from '../../lib/academy';
import { Alert, Badge, Button, Card, CardBody, CardTitle, EmptyState } from '../ui';

export interface TrainingProgramPresenterProps {
  program: AcademyProgramDetail | null;
  isLoading: boolean;
  error: string | null;
  /** Preview mode: renders draft badges and preview links, hides student mutations. */
  preview?: boolean;
  backHref?: string | null;
  backLabel?: string;
}

function firstAvailableLesson(units: AcademyUnitView[]) {
  for (const unit of units) {
    for (const lesson of unit.lessons ?? []) {
      if (lesson.is_available !== false || lesson.is_completed) {
        return { lesson, unit };
      }
    }
  }
  return null;
}

function findResumeLesson(units: AcademyUnitView[], lessonId: string | null | undefined) {
  if (!lessonId) return null;
  for (const unit of units) {
    const lesson = (unit.lessons ?? []).find((item) => item.id === lessonId);
    if (lesson) return { lesson, unit };
  }
  return null;
}

export function TrainingProgramPresenter({
  program,
  isLoading,
  error,
  preview = false,
}: TrainingProgramPresenterProps) {
  if (isLoading) {
    return (
      <div data-testid="training-program-page">
        <div class="flex justify-center py-16">
          <span class="loading loading-spinner loading-lg text-primary"></span>
        </div>
      </div>
    );
  }

  if (error || !program) {
    return (
      <div data-testid="training-program-page">
        <Alert variant="error" role="alert">
          {error || 'Training program not found.'}
        </Alert>
        <div class="mt-4">
          <Link href={preview ? '/training/admin' : '/training'}>
            <Button variant="ghost" outline>
              {preview ? 'Back to Academy Administration' : 'Back to Academy'}
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  const units = program.units ?? [];
  const lessonHrefBase = preview
    ? '/training/admin/preview/lessons/'
    : '/training/lessons/';
  const qualificationCounts = units.reduce(
    (acc, unit) => {
      const lessons = unit.lessons ?? [];
      acc.qualification += lessons.filter(
        (l) => (l.requirement_type ?? 'qualification') === 'qualification',
      ).length;
      acc.continuingEducation += lessons.filter(
        (l) => l.requirement_type === 'continuing_education',
      ).length;
      acc.optional += lessons.filter((l) => l.requirement_type === 'optional').length;
      acc.total += lessons.length;
      return acc;
    },
    { qualification: 0, continuingEducation: 0, optional: 0, total: 0 },
  );

  const isNotRequired = program.status === 'not_required';
  const statusLabel = preview
    ? program.is_published
      ? 'Published'
      : 'Draft'
    : isNotRequired
      ? 'Not Required'
      : program.awaiting_configuration
        ? 'Awaiting Configuration'
        : QUALIFICATION_STATUS_LABELS[
            program.status as keyof typeof QUALIFICATION_STATUS_LABELS
          ] ?? QUALIFICATION_STATUS_LABELS.in_progress;
  const statusVariant = preview
    ? program.is_published
      ? 'success'
      : 'warning'
    : program.status === 'qualified'
      ? 'success'
      : isNotRequired
        ? 'neutral'
        : program.awaiting_configuration
          ? 'warning'
          : program.status === 'in_progress'
            ? 'info'
            : 'neutral';

  const resumeTarget = findResumeLesson(units, program.resume_lesson_id);
  const fallbackLesson = firstAvailableLesson(units);
  const targetLesson = resumeTarget?.lesson ?? fallbackLesson?.lesson ?? null;
  const targetUnit = resumeTarget?.unit ?? fallbackLesson?.unit ?? null;
  const completedQualification =
    program.completed_qualification_lessons ??
    program.completed_lessons ??
    0;
  const qualificationLessons =
    program.qualification_lessons ?? program.required_lessons ?? 0;
  const ceOutstanding = program.outstanding_continuing_education ?? 0;
  const ceOverdue = program.overdue_continuing_education ?? 0;

  return (
    <div data-testid="training-program-page" class="space-y-6">
      <header>
        <div class="flex flex-wrap items-center gap-2 mb-2">
          <Badge variant={statusVariant}>
            {preview
              ? program.is_published
                ? 'Published Program'
                : 'Draft Program'
              : program.status === 'in_progress'
                ? `In Progress — ${program.progress_percent}%`
                : statusLabel}
          </Badge>
          {preview && (
            <Badge variant={program.is_ready_for_qualification ? 'success' : 'warning'}>
              {program.is_ready_for_qualification
                ? 'Ready for Qualification'
                : 'Not Ready for Qualification'}
            </Badge>
          )}
        </div>
        <h1 class="text-2xl lg:text-3xl font-bold leading-tight">{program.title}</h1>
        {program.description && (
          <p class="text-base-content/70 mt-2 max-w-3xl">{program.description}</p>
        )}
        <div class="mt-3 flex flex-wrap items-center gap-2 text-sm text-base-content/60">
          <span>
            {units.length} unit{units.length === 1 ? '' : 's'}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {qualificationCounts.total} lesson{qualificationCounts.total === 1 ? '' : 's'}
          </span>
          <span class="hidden sm:inline">Use the curriculum sidebar to move between lessons.</span>
        </div>
      </header>

      {preview && (
        <div class="flex flex-wrap items-center gap-2">
          <Badge variant="primary" size="sm">
            {qualificationCounts.qualification} qualification
          </Badge>
          <Badge variant="info" size="sm">
            {qualificationCounts.continuingEducation} continuing education
          </Badge>
          <Badge variant="ghost" size="sm">
            {qualificationCounts.optional} optional
          </Badge>
          {(program.draft_lessons ?? 0) > 0 && (
            <Badge variant="warning" size="sm">
              {program.draft_lessons} draft lesson{program.draft_lessons === 1 ? '' : 's'}
            </Badge>
          )}
          {(program.published_lessons ?? 0) > 0 && (
            <Badge variant="success" size="sm">
              {program.published_lessons} published lesson
              {program.published_lessons === 1 ? '' : 's'}
            </Badge>
          )}
        </div>
      )}

      {!preview && program.awaiting_configuration && !isNotRequired && (
        <Alert variant="warning" role="status" testId="program-awaiting-configuration">
          This program is still being prepared. Published lessons will appear here once an
          administrator makes the curriculum available.
        </Alert>
      )}

      {!preview && !isNotRequired && (
        <Card>
          <CardBody>
            <div class="flex flex-wrap items-center justify-between gap-2">
              <CardTitle size="base">
                {program.status === 'qualified' ? 'Qualification' : 'Qualification Progress'}
              </CardTitle>
              <div class="flex flex-wrap items-center gap-2">
                {ceOverdue > 0 && (
                  <Badge variant="error" size="sm">
                    {ceOverdue} overdue continuing education
                  </Badge>
                )}
                {ceOutstanding - ceOverdue > 0 && (
                  <Badge variant="info" size="sm">
                    {ceOutstanding - ceOverdue} outstanding continuing education
                  </Badge>
                )}
              </div>
            </div>
            <div class="flex items-center gap-4 mt-3">
              <progress
                class="progress progress-primary flex-1"
                value={program.status === 'qualified' ? 100 : program.progress_percent}
                max={100}
              />
              <span class="font-bold min-w-[3.5rem] text-right">
                {program.status === 'qualified' ? 100 : program.progress_percent}%
              </span>
            </div>
            <p class="text-sm text-base-content/60 mt-2">
              {program.status === 'qualified'
                ? `All ${qualificationLessons} qualification lessons completed. Completed lessons remain available for review.`
                : `${completedQualification} of ${qualificationLessons} qualification lessons completed. Continuing education is tracked separately.`}
            </p>
          </CardBody>
        </Card>
      )}

      {!preview && isNotRequired && (
        <Alert variant="info">
          Qualification is not required for this program on your account. You can work
          through the available lessons at your own pace.
        </Alert>
      )}

      {units.length === 0 ? (
        <EmptyState>
          {preview
            ? 'No units have been created in this program yet.'
            : 'No published units are available in this program yet.'}
        </EmptyState>
      ) : (
        <Card>
          <CardBody>
            <CardTitle size="base">
              {preview ? 'Inspect this program' : completedQualification > 0 ? 'Continue training' : 'Start training'}
            </CardTitle>
            {targetLesson ? (
              <>
                <p class="text-sm text-base-content/60 mt-1">
                  {targetUnit ? `${targetUnit.title} · ` : ''}
                  {targetLesson.title}
                </p>
                <div class="mt-3 flex flex-wrap items-center gap-2">
                  <Link href={`${lessonHrefBase}${targetLesson.id ?? targetLesson.lesson_id}`}>
                    <Button
                      size="sm"
                      testId="program-primary-action"
                    >
                      {preview
                        ? 'Open first lesson (Preview)'
                        : program.status === 'qualified' && !resumeTarget
                          ? 'Review first lesson'
                          : resumeTarget
                            ? completedQualification > 0
                              ? 'Resume Training'
                              : 'Start Training'
                            : 'Open lesson'}
                    </Button>
                  </Link>
                  {preview && (program.draft_lessons ?? 0) > 0 && (
                    <span class="text-xs text-base-content/60">
                      Includes draft content for inspection only.
                    </span>
                  )}
                </div>
              </>
            ) : (
              <p class="text-sm text-base-content/60 mt-1">
                {preview
                  ? 'This program has no lessons to preview yet.'
                  : 'No lessons are available yet.'}
              </p>
            )}
          </CardBody>
        </Card>
      )}
    </div>
  );
}
