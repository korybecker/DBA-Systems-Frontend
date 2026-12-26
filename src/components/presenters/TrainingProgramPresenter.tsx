/**
 * frontend/src/components/presenters/TrainingProgramPresenter.tsx
 *
 * Program view: units in intended order with qualification lessons first,
 * followed by continuing education and optional learning; requirement-type
 * badges, continuing-education deadlines/overdue state, prerequisite locks,
 * and completed lessons remaining accessible for review.
 *
 * Reused by administrator Preview Mode via the `preview` prop (draft badges,
 * preview lesson links, no student mutations).
 */

import { Link } from 'wouter-preact';
import type {
  AcademyLessonProgressSummary,
  AcademyProgramDetail,
  AcademyUnitView,
} from '../../lib/academy';
import {
  CE_STATE_LABELS,
  LESSON_TYPE_LABELS,
  QUALIFICATION_STATUS_LABELS,
  REQUIREMENT_TYPE_LABELS,
} from '../../lib/academy';
import { Alert, Badge, Button, Card, CardBody, EmptyState, PageHeader } from '../ui';

export interface TrainingProgramPresenterProps {
  program: AcademyProgramDetail | null;
  isLoading: boolean;
  error: string | null;
  /** Preview mode: renders draft badges and preview links, hides student mutations. */
  preview?: boolean;
  backHref?: string | null;
  backLabel?: string;
}

function unitStatusVariant(status: string): 'success' | 'info' | 'neutral' | 'warning' {
  if (status === 'completed') return 'success';
  if (status === 'current') return 'info';
  return 'neutral';
}

function requirementBadgeVariant(type: string): 'primary' | 'info' | 'ghost' | 'neutral' {
  if (type === 'qualification') return 'primary';
  if (type === 'continuing_education') return 'info';
  if (type === 'optional') return 'ghost';
  return 'neutral';
}

function formatDate(value: string | null | undefined): string {
  if (!value) return '';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString();
}

function LessonRow({
  lesson,
  preview,
  lessonHrefBase,
}: {
  lesson: AcademyLessonProgressSummary;
  preview: boolean;
  lessonHrefBase: string;
}) {
  const typeLabel = lesson.lesson_type
    ? LESSON_TYPE_LABELS[lesson.lesson_type] ?? lesson.lesson_type
    : 'Lesson';
  const effective = lesson.effective_requirement_type ?? lesson.requirement_type ?? 'optional';
  const underlying = lesson.requirement_type ?? effective;
  const requirementLabel =
    lesson.effective_requirement_type_label ??
    REQUIREMENT_TYPE_LABELS[effective as keyof typeof REQUIREMENT_TYPE_LABELS] ??
    effective;
  const isDraft = preview && (lesson.is_draft || lesson.is_published === false);
  const isOverdue = Boolean(lesson.is_overdue || lesson.training_state === 'overdue');
  const deadlineLabel = lesson.deadline_at ? formatDate(lesson.deadline_at) : null;

  return (
    <div class="flex flex-wrap items-center justify-between gap-2 py-2 px-3 rounded-box border border-base-300 bg-base-100">
      <div class="min-w-0">
        <div class="flex flex-wrap items-center gap-2">
          <span class="font-medium">{lesson.title}</span>
          <Badge variant="ghost" size="xs">
            {typeLabel}
          </Badge>
          {underlying !== 'optional' && (
            <Badge variant={requirementBadgeVariant(effective)} size="xs">
              {underlying === 'qualification' && effective === 'continuing_education'
                ? 'Continuing Education (assigned)'
                : requirementLabel}
            </Badge>
          )}
          {underlying === 'optional' && (
            <Badge variant="ghost" size="xs">
              Optional
            </Badge>
          )}
          {lesson.qualification_retained && (
            <Badge variant="success" size="xs">
              Qualification Retained
            </Badge>
          )}
          {isDraft && (
            <Badge variant="warning" size="xs">
              Draft
            </Badge>
          )}
          {lesson.is_completed && (
            <Badge variant="success" size="xs">
              Completed
            </Badge>
          )}
          {!lesson.is_completed && lesson.in_progress && (
            <Badge variant="info" size="xs">
              In Progress
            </Badge>
          )}
          {isOverdue && (
            <Badge variant="error" size="xs">
              Overdue
            </Badge>
          )}
          {!isOverdue &&
            !lesson.is_completed &&
            lesson.is_assigned &&
            deadlineLabel && (
              <Badge variant="info" size="xs">
                Due {deadlineLabel}
              </Badge>
            )}
          {lesson.is_locked && !lesson.is_completed && (
            <Badge variant="warning" size="xs">
              Locked
            </Badge>
          )}
        </div>
        {lesson.description && (
          <p class="text-xs text-base-content/60 mt-1">{lesson.description}</p>
        )}
        {lesson.is_assigned && deadlineLabel && !preview && (
          <p class="text-xs text-base-content/60 mt-1">
            Continuing education deadline: {deadlineLabel}
            {lesson.training_state
              ? ` — ${CE_STATE_LABELS[lesson.training_state as keyof typeof CE_STATE_LABELS] ?? lesson.training_state}`
              : ''}
          </p>
        )}
        {lesson.is_locked && lesson.lock_reason && !preview && (
          <p class="text-xs text-warning mt-1" data-testid={`lock-reason-${lesson.id}`}>
            Unavailable: {lesson.lock_reason}
          </p>
        )}
      </div>
      <div class="shrink-0">
        {preview || lesson.is_available || lesson.is_completed ? (
          <Link href={`${lessonHrefBase}${lesson.id}`}>
            <Button
              size="xs"
              variant={preview || !lesson.is_completed ? 'primary' : 'ghost'}
              outline={!preview && Boolean(lesson.is_completed)}
            >
              {preview
                ? 'Preview'
                : lesson.is_completed
                  ? 'Review'
                  : lesson.in_progress
                    ? 'Resume'
                    : 'Open'}
            </Button>
          </Link>
        ) : (
          <span class="text-xs text-base-content/50" aria-disabled="true">
            Locked
          </span>
        )}
      </div>
    </div>
  );
}

function UnitCard({
  unit,
  preview,
  lessonHrefBase,
}: {
  unit: AcademyUnitView;
  preview: boolean;
  lessonHrefBase: string;
}) {
  const qualificationLessons = unit.qualification_lessons ?? unit.required_lessons ?? 0;
  const completedQualification =
    unit.completed_qualification_lessons ?? unit.completed_lessons ?? 0;
  const ceLessons = unit.continuing_education_lessons ?? 0;
  const completedCe = unit.completed_continuing_education_lessons ?? 0;
  const optionalLessons = unit.optional_lessons ?? 0;
  const progressSummary =
    qualificationLessons > 0
      ? `${completedQualification} / ${qualificationLessons} qualification lessons`
      : ceLessons > 0
        ? `${completedCe} / ${ceLessons} continuing education lessons`
        : optionalLessons > 0
          ? `${unit.completed_optional_lessons ?? 0} / ${optionalLessons} optional lessons`
          : 'No lessons';
  const isDraftUnit = preview && (unit.is_draft || unit.is_published === false);
  return (
    <Card testId={`training-unit-${unit.id}`}>
      <CardBody>
        <details open={preview || unit.status === 'current'} class="group">
          <summary class="cursor-pointer list-none">
            <div class="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div class="flex flex-wrap items-center gap-2">
                  <span class="font-bold text-lg">{unit.title}</span>
                  {!preview && (
                    <Badge variant={unitStatusVariant(unit.status)} size="sm">
                      {unit.status === 'completed'
                        ? 'Completed'
                        : unit.status === 'current'
                          ? 'Current'
                          : 'Upcoming'}
                    </Badge>
                  )}
                  {isDraftUnit && (
                    <Badge variant="warning" size="sm">
                      Draft Unit
                    </Badge>
                  )}
                  {unit.is_complete && (
                    <Badge variant="success" size="sm">
                      ✓
                    </Badge>
                  )}
                </div>
                {unit.description && (
                  <p class="text-sm text-base-content/60 mt-1">{unit.description}</p>
                )}
              </div>
              {!preview && (
                <div class="text-right text-sm">
                  <div class="font-semibold">{unit.progress_percent ?? 0}%</div>
                  <div class="text-xs text-base-content/60">{progressSummary}</div>
                </div>
              )}
            </div>
            {!preview && (
              <div class="mt-2">
                <progress
                  class="progress progress-primary w-full"
                  value={unit.progress_percent ?? 0}
                  max={100}
                />
              </div>
            )}
          </summary>
          <div class="mt-4 space-y-2" data-testid={`unit-lessons-${unit.id}`}>
            {unit.lessons.length === 0 ? (
              <EmptyState>
                {preview
                  ? 'No lessons in this unit yet.'
                  : 'No published lessons in this unit yet.'}
              </EmptyState>
            ) : (
              unit.lessons.map((lesson) => (
                <LessonRow
                  key={lesson.id}
                  lesson={lesson}
                  preview={preview}
                  lessonHrefBase={lessonHrefBase}
                />
              ))
            )}
          </div>
        </details>
      </CardBody>
    </Card>
  );
}

export function TrainingProgramPresenter({
  program,
  isLoading,
  error,
  preview = false,
  backHref = '/training',
  backLabel = '← Back to Academy',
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
        <PageHeader title={preview ? 'Program Preview' : 'Training Program'} />
        <Alert variant="error" className="mt-6" role="alert">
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

  const lessonHrefBase = preview
    ? '/training/admin/preview/lessons/'
    : '/training/lessons/';
  const units = program.units ?? [];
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
      return acc;
    },
    { qualification: 0, continuingEducation: 0, optional: 0 },
  );

  const statusLabel = preview
    ? program.is_published
      ? 'Published'
      : 'Draft'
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
      : program.awaiting_configuration
        ? 'warning'
        : program.status === 'in_progress'
          ? 'info'
          : 'neutral';

  return (
    <div data-testid="training-program-page">
      {backHref !== null && (
        <div class="mb-3">
          <Link href={backHref}>
            <Button variant="ghost" size="sm" outline>
              {backLabel}
            </Button>
          </Link>
        </div>
      )}
      <PageHeader
        title={program.title}
        subtitle={program.description}
        actions={
          <div class="flex flex-wrap items-center gap-2">
            {preview ? (
              <>
                <Badge variant={statusVariant}>
                  {program.is_published ? 'Published' : 'Draft Program'}
                </Badge>
                <Badge
                  variant={program.is_ready_for_qualification ? 'success' : 'warning'}
                >
                  {program.is_ready_for_qualification
                    ? 'Ready for Qualification'
                    : 'Not Ready for Qualification'}
                </Badge>
              </>
            ) : (
              <Badge variant={statusVariant}>
                {program.status === 'in_progress'
                  ? `In Progress — ${program.progress_percent}%`
                  : statusLabel}
              </Badge>
            )}
            {!preview && program.resume_lesson_id && (
              <Link href={`/training/lessons/${program.resume_lesson_id}`}>
                <Button size="sm">
                  {program.completed_lessons > 0 ? 'Resume' : 'Start'}
                </Button>
              </Link>
            )}
          </div>
        }
      />

      {preview && (
        <div class="mt-4 flex flex-wrap items-center gap-2 text-sm">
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
              {program.draft_lessons} draft lesson
              {program.draft_lessons === 1 ? '' : 's'}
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

      {!preview && program.awaiting_configuration && (
        <Alert variant="warning" className="mt-6" role="status">
          This program is awaiting published qualification content. Check back after an
          administrator publishes lessons and marks the program ready for qualification.
        </Alert>
      )}

      {!preview && !program.awaiting_configuration && (
        <div class="mt-6 bg-base-100 rounded-box shadow-sm p-4">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="font-semibold text-sm">Qualification Progress</span>
            {(program.overdue_continuing_education ?? 0) > 0 && (
              <Badge variant="error" size="sm">
                {program.overdue_continuing_education} overdue continuing education
              </Badge>
            )}
          </div>
          <div class="flex items-center gap-4 mt-2">
            <progress
              class="progress progress-primary flex-1"
              value={program.progress_percent}
              max={100}
            />
            <span class="font-bold">{program.progress_percent}%</span>
          </div>
          <p class="text-sm text-base-content/60 mt-1">
            {program.completed_lessons} of {program.required_lessons} qualification lessons
            completed. Continuing education is tracked separately and never blocks
            qualification or production access.
          </p>
        </div>
      )}

      <div class="mt-6 space-y-4" data-testid="training-unit-list">
        {units.length === 0 ? (
          <EmptyState>
            {preview
              ? 'No units have been created in this program yet.'
              : 'No published units are available in this program yet.'}
          </EmptyState>
        ) : (
          units.map((unit) => (
            <UnitCard
              key={unit.id}
              unit={unit}
              preview={preview}
              lessonHrefBase={lessonHrefBase}
            />
          ))
        )}
      </div>
    </div>
  );
}
