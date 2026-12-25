/**
 * frontend/src/components/presenters/TrainingHomePresenter.tsx
 *
 * DBA Academy homepage (/training): assigned programs, overall required
 * completion, per-program progress, completed/current/upcoming units,
 * qualification status, and a clear resume action.
 */

import { Link } from 'wouter-preact';
import type { AcademyHome, AcademyProgramSummary, AcademyUnitView } from '../../lib/academy';
import { TRAINING_STATUS_LABELS } from '../../lib/academy';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardTitle,
  EmptyState,
  PageHeader,
} from '../ui';

export interface TrainingHomePresenterProps {
  home: AcademyHome | null;
  isLoading: boolean;
  error: string | null;
  isAdmin: boolean;
  refetch: () => Promise<AcademyHome | null> | void;
}

function statusBadgeVariant(status: string): 'success' | 'warning' | 'info' | 'neutral' | 'error' {
  switch (status) {
    case 'completed':
      return 'success';
    case 'awaiting_configuration':
      return 'warning';
    case 'retraining_required':
      return 'error';
    case 'in_progress':
      return 'info';
    case 'not_started':
      return 'neutral';
    default:
      return 'neutral';
  }
}

function statusLabel(program: AcademyProgramSummary): string {
  if (program.status === 'in_progress') return `In Progress — ${program.progress_percent}%`;
  return TRAINING_STATUS_LABELS[program.status as keyof typeof TRAINING_STATUS_LABELS] ?? program.status;
}

function UnitPillList({ units, tone }: { units: AcademyUnitView[]; tone: 'success' | 'info' | 'ghost' }) {
  if (!units || units.length === 0) {
    return <span class="text-sm text-base-content/40">None</span>;
  }
  return (
    <div class="flex flex-wrap gap-1">
      {units.map((unit) => (
        <Badge key={unit.id} variant={tone} size="sm">
          {unit.title}
        </Badge>
      ))}
    </div>
  );
}

export function TrainingHomePresenter({
  home,
  isLoading,
  error,
  isAdmin,
  refetch,
}: TrainingHomePresenterProps) {
  if (isLoading) {
    return (
      <div data-testid="training-home-page">
        <PageHeader title="DBA Academy" subtitle="Employee Training & Qualification" />
        <div class="flex justify-center py-16">
          <span class="loading loading-spinner loading-lg text-primary"></span>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div data-testid="training-home-page">
        <PageHeader title="DBA Academy" subtitle="Employee Training & Qualification" />
        <Alert variant="error" className="mt-6" role="alert">
          {error}{' '}
          <button type="button" class="link" onClick={() => void refetch()}>
            Retry
          </button>
        </Alert>
      </div>
    );
  }

  if (!home) {
    return (
      <div data-testid="training-home-page">
        <PageHeader title="DBA Academy" subtitle="Employee Training & Qualification" />
        <EmptyState>No training information is available yet.</EmptyState>
      </div>
    );
  }

  const resumeHref = home.resume_lesson_id
    ? `/training/lessons/${home.resume_lesson_id}`
    : null;
  const programs = home.programs ?? [];

  return (
    <div data-testid="training-home-page">
      <PageHeader
        title="DBA Academy"
        subtitle="Employee Training & Qualification"
        actions={
          <>
            {resumeHref && (
              <Link href={resumeHref}>
                <Button testId="resume-training-btn">Resume Training</Button>
              </Link>
            )}
            {isAdmin && (
              <Link href="/training/admin">
                <Button variant="ghost" outline testId="academy-admin-btn">
                  Academy Administration
                </Button>
              </Link>
            )}
          </>
        }
      />

      {(home.status === 'not_required' || !home.training_required) && (
        <Alert variant="info" className="mt-6" testId="training-not-required">
          No mandatory DBA Academy training is currently required for your account.
        </Alert>
      )}

      {home.status === 'awaiting_configuration' && (
        <Alert variant="warning" className="mt-6" role="status" testId="training-awaiting-config">
          Your required training is awaiting configuration. Your curriculum has not been
          published yet — please check back later or contact your administrator. Training
          remains locked until your assigned programs have published lessons.
        </Alert>
      )}

      {home.status === 'retraining_required' && (
        <Alert variant="warning" className="mt-6" role="status" testId="training-retraining">
          Retraining is required. Complete all required lessons again to restore production access.
        </Alert>
      )}

      {home.status === 'completed' && (
        <Alert variant="success" className="mt-6" testId="training-qualified">
          {home.retraining_required
            ? 'Training in progress.'
            : `Qualification complete${home.qualified_at ? ` on ${new Date(home.qualified_at).toLocaleDateString()}` : ''}. Your production access is active according to your assigned permissions.`}
        </Alert>
      )}

      {home.training_required && home.status !== 'completed' && home.status !== 'not_required' && (
        <Card className="mt-6" testId="training-overall-progress">
          <CardBody>
            <div class="flex flex-wrap items-center justify-between gap-2">
              <CardTitle size="base">Overall Required Training Completion</CardTitle>
              <Badge variant={statusBadgeVariant(home.status)}>{home.status_label}</Badge>
            </div>
            <div class="flex items-center gap-4 mt-3">
              <progress
                class="progress progress-primary flex-1"
                value={home.completion_percent}
                max={100}
              />
              <span class="font-bold text-lg min-w-[3.5rem] text-right">
                {home.completion_percent}%
              </span>
            </div>
            <p class="text-sm text-base-content/60 mt-2">
              {home.completed_lessons} of {home.required_lessons} required lessons completed
              {home.qualified_at && !home.restricted ? ' — qualified' : ''}.
            </p>
            {resumeHref && (
              <div class="mt-3">
                <Link href={resumeHref}>
                  <Button size="sm" testId="resume-training-inline">
                    {home.completed_lessons > 0 ? 'Continue where you left off' : 'Start training'}
                  </Button>
                </Link>
              </div>
            )}
          </CardBody>
        </Card>
      )}

      <h2 class="text-xl font-bold mt-8 mb-3">Assigned Training Programs</h2>
      {programs.length === 0 ? (
        <EmptyState testId="training-no-programs">
          {home.training_required
            ? 'No training programs have been assigned yet. Your administrator will assign your curriculum.'
            : 'You have no assigned training programs.'}
        </EmptyState>
      ) : (
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4" data-testid="training-program-list">
          {programs.map((program) => {
            const completedUnits = program.units_completed ?? [];
            const currentUnits = program.current_units ?? [];
            const upcomingUnits = program.upcoming_units ?? [];
            return (
              <Card key={program.id} testId={`training-program-${program.id}`}>
                <CardBody>
                  <div class="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <CardTitle size="base">{program.title}</CardTitle>
                      {program.description && (
                        <p class="text-sm text-base-content/60 mt-1">{program.description}</p>
                      )}
                    </div>
                    <Badge variant={statusBadgeVariant(program.status)}>{statusLabel(program)}</Badge>
                  </div>

                  {program.status === 'awaiting_configuration' || !program.configured ? (
                    <Alert variant="warning" className="mt-3">
                      This program is awaiting published training content.
                    </Alert>
                  ) : (
                    <>
                      <div class="flex items-center gap-3 mt-3">
                        <progress
                          class="progress progress-primary flex-1"
                          value={program.progress_percent}
                          max={100}
                        />
                        <span class="text-sm font-semibold min-w-[3rem] text-right">
                          {program.progress_percent}%
                        </span>
                      </div>
                      <p class="text-xs text-base-content/60 mt-1">
                        {program.completed_lessons} of {program.required_lessons} required lessons
                      </p>
                    </>
                  )}

                  <div class="mt-4 space-y-2 text-sm">
                    <div class="flex gap-2">
                      <span class="font-semibold min-w-[7.5rem]">Completed units:</span>
                      <UnitPillList units={completedUnits} tone="success" />
                    </div>
                    <div class="flex gap-2">
                      <span class="font-semibold min-w-[7.5rem]">Current units:</span>
                      <UnitPillList units={currentUnits} tone="info" />
                    </div>
                    <div class="flex gap-2">
                      <span class="font-semibold min-w-[7.5rem]">Upcoming units:</span>
                      <UnitPillList units={upcomingUnits} tone="ghost" />
                    </div>
                  </div>

                  <div class="mt-4 flex flex-wrap gap-2">
                    <Link href={`/training/programs/${program.id}`}>
                      <Button variant="ghost" outline size="sm">
                        View Program
                      </Button>
                    </Link>
                    {program.resume_lesson_id && (
                      <Link href={`/training/lessons/${program.resume_lesson_id}`}>
                        <Button size="sm">
                          {program.completed_lessons > 0 ? 'Resume' : 'Start'}
                        </Button>
                      </Link>
                    )}
                  </div>
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
