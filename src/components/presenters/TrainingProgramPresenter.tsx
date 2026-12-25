/**
 * frontend/src/components/presenters/TrainingProgramPresenter.tsx
 *
 * Program view: units in intended order with completion/availability
 * indicators, expandable lessons, prerequisite lock explanations, and
 * completed lessons remaining accessible for review.
 */

import { Link } from 'wouter-preact';
import type { AcademyLessonProgressSummary, AcademyProgramDetail, AcademyUnitView } from '../../lib/academy';
import { LESSON_TYPE_LABELS } from '../../lib/academy';
import { Alert, Badge, Button, Card, CardBody, EmptyState, PageHeader } from '../ui';

export interface TrainingProgramPresenterProps {
  program: AcademyProgramDetail | null;
  isLoading: boolean;
  error: string | null;
}

function unitStatusVariant(status: string): 'success' | 'info' | 'neutral' | 'warning' {
  if (status === 'completed') return 'success';
  if (status === 'current') return 'info';
  return 'neutral';
}

function LessonRow({ lesson }: { lesson: AcademyLessonProgressSummary }) {
  const typeLabel = lesson.lesson_type
    ? LESSON_TYPE_LABELS[lesson.lesson_type] ?? lesson.lesson_type
    : 'Lesson';
  const content = (
    <div class="flex flex-wrap items-center justify-between gap-2 py-2 px-3 rounded-box border border-base-300 bg-base-100">
      <div class="min-w-0">
        <div class="flex flex-wrap items-center gap-2">
          <span class="font-medium">{lesson.title}</span>
          <Badge variant="ghost" size="xs">{typeLabel}</Badge>
          {lesson.is_required === false && <Badge variant="ghost" size="xs">Optional</Badge>}
          {lesson.is_completed && <Badge variant="success" size="xs">Completed</Badge>}
          {!lesson.is_completed && lesson.in_progress && (
            <Badge variant="info" size="xs">In Progress</Badge>
          )}
          {lesson.is_locked && !lesson.is_completed && (
            <Badge variant="warning" size="xs">Locked</Badge>
          )}
        </div>
        {lesson.description && (
          <p class="text-xs text-base-content/60 mt-1">{lesson.description}</p>
        )}
        {lesson.is_locked && lesson.lock_reason && (
          <p class="text-xs text-warning mt-1" data-testid={`lock-reason-${lesson.id}`}>
            Unavailable: {lesson.lock_reason}
          </p>
        )}
      </div>
      <div class="shrink-0">
        {lesson.is_available || lesson.is_completed ? (
          <Link href={`/training/lessons/${lesson.id}`}>
            <Button size="xs" variant={lesson.is_completed ? 'ghost' : 'primary'} outline={lesson.is_completed}>
              {lesson.is_completed ? 'Review' : lesson.in_progress ? 'Resume' : 'Open'}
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
  return content;
}

function UnitCard({ unit }: { unit: AcademyUnitView }) {
  return (
    <Card testId={`training-unit-${unit.id}`}>
      <CardBody>
        <details open={unit.status === 'current'} class="group">
          <summary class="cursor-pointer list-none">
            <div class="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div class="flex flex-wrap items-center gap-2">
                  <span class="font-bold text-lg">{unit.title}</span>
                  <Badge variant={unitStatusVariant(unit.status)} size="sm">
                    {unit.status === 'completed'
                      ? 'Completed'
                      : unit.status === 'current'
                        ? 'Current'
                        : 'Upcoming'}
                  </Badge>
                  {unit.is_complete && <Badge variant="success" size="sm">✓</Badge>}
                </div>
                {unit.description && (
                  <p class="text-sm text-base-content/60 mt-1">{unit.description}</p>
                )}
              </div>
              <div class="text-right text-sm">
                <div class="font-semibold">{unit.progress_percent ?? 0}%</div>
                <div class="text-xs text-base-content/60">
                  {unit.completed_lessons ?? 0} / {unit.required_lessons ?? 0} required lessons
                </div>
              </div>
            </div>
            <div class="mt-2">
              <progress
                class="progress progress-primary w-full"
                value={unit.progress_percent ?? 0}
                max={100}
              />
            </div>
          </summary>
          <div class="mt-4 space-y-2" data-testid={`unit-lessons-${unit.id}`}>
            {unit.lessons.length === 0 ? (
              <EmptyState>No published lessons in this unit yet.</EmptyState>
            ) : (
              unit.lessons.map((lesson) => <LessonRow key={lesson.id} lesson={lesson} />)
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
        <PageHeader title="Training Program" />
        <Alert variant="error" className="mt-6" role="alert">
          {error || 'Training program not found.'}
        </Alert>
        <div class="mt-4">
          <Link href="/training">
            <Button variant="ghost" outline>Back to Academy</Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div data-testid="training-program-page">
      <div class="mb-3">
        <Link href="/training">
          <Button variant="ghost" size="sm" outline>
            ← Back to Academy
          </Button>
        </Link>
      </div>
      <PageHeader
        title={program.title}
        subtitle={program.description}
        actions={
          <div class="flex items-center gap-2">
            <Badge
              variant={
                program.status === 'completed'
                  ? 'success'
                  : program.awaiting_configuration
                    ? 'warning'
                    : 'info'
              }
            >
              {program.awaiting_configuration
                ? 'Awaiting Configuration'
                : program.status === 'completed'
                  ? 'Completed'
                  : `In Progress — ${program.progress_percent}%`}
            </Badge>
            {program.resume_lesson_id && (
              <Link href={`/training/lessons/${program.resume_lesson_id}`}>
                <Button size="sm">
                  {program.completed_lessons > 0 ? 'Resume' : 'Start'}
                </Button>
              </Link>
            )}
          </div>
        }
      />

      {program.awaiting_configuration && (
        <Alert variant="warning" className="mt-6" role="status">
          This program is awaiting published training content. Check back after an administrator
          publishes lessons.
        </Alert>
      )}

      {!program.awaiting_configuration && (
        <div class="mt-6 bg-base-100 rounded-box shadow-sm p-4">
          <div class="flex items-center gap-4">
            <progress
              class="progress progress-primary flex-1"
              value={program.progress_percent}
              max={100}
            />
            <span class="font-bold">{program.progress_percent}%</span>
          </div>
          <p class="text-sm text-base-content/60 mt-1">
            {program.completed_lessons} of {program.required_lessons} required lessons completed
          </p>
        </div>
      )}

      <div class="mt-6 space-y-4" data-testid="training-unit-list">
        {program.units.length === 0 ? (
          <EmptyState>No published units are available in this program yet.</EmptyState>
        ) : (
          program.units.map((unit) => <UnitCard key={unit.id} unit={unit} />)
        )}
      </div>
    </div>
  );
}
