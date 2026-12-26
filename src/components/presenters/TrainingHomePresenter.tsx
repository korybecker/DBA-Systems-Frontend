/**
 * frontend/src/components/presenters/TrainingHomePresenter.tsx
 *
 * DBA Academy homepage (/training). Presents two independent statuses:
 *  - Qualification (initial / renewed production-access gate, qualification
 *    lessons only)
 *  - Training compliance (continuing-education obligations and deadlines —
 *    never restricts production access)
 * plus assigned programs, outstanding qualification requirements, upcoming
 * deadlines, overdue assignments, and a clear Resume Training action.
 */

import { Link } from 'wouter-preact';
import type {
  AcademyCEAssignment,
  AcademyHome,
  AcademyLessonProgressSummary,
  AcademyProgramSummary,
  AcademyUnitView,
} from '../../lib/academy';
import {
  CE_STATE_LABELS,
  COMPLIANCE_STATUS_LABELS,
  QUALIFICATION_STATUS_LABELS,
} from '../../lib/academy';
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

type BadgeVariant = 'success' | 'warning' | 'info' | 'neutral' | 'error';

function qualificationBadgeVariant(status: string): BadgeVariant {
  switch (status) {
    case 'qualified':
      return 'success';
    case 'awaiting_configuration':
      return 'warning';
    case 'requalification_required':
      return 'error';
    case 'in_progress':
      return 'info';
    case 'not_started':
      return 'neutral';
    default:
      return 'neutral';
  }
}

function complianceBadgeVariant(status: string): BadgeVariant {
  switch (status) {
    case 'up_to_date':
      return 'success';
    case 'outstanding':
      return 'info';
    case 'overdue':
      return 'error';
    default:
      return 'neutral';
  }
}

function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString();
}

function programStatusLabel(program: AcademyProgramSummary, qualified: boolean): string {
  if (program.status === 'qualified' || (qualified && program.status !== 'not_required')) {
    return 'Qualified';
  }
  if (program.status === 'in_progress') return `In Progress — ${program.progress_percent}%`;
  if (program.status === 'awaiting_configuration') return 'Awaiting Configuration';
  return (
    QUALIFICATION_STATUS_LABELS[program.status as keyof typeof QUALIFICATION_STATUS_LABELS] ??
    program.status
  );
}

function UnitPillList({
  units,
  tone,
}: {
  units: AcademyUnitView[];
  tone: 'success' | 'info' | 'ghost';
}) {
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

function OutstandingQualificationList({
  programs,
}: {
  programs: AcademyProgramSummary[];
}) {
  const outstanding: Array<{
    lesson: AcademyLessonProgressSummary;
    program: AcademyProgramSummary;
  }> = [];
  for (const program of programs) {
    for (const unit of program.units ?? []) {
      for (const lesson of unit.lessons ?? []) {
        const effective = lesson.effective_requirement_type ?? lesson.requirement_type;
        if (
          effective === 'qualification' &&
          !lesson.qualification_retained &&
          !lesson.is_completed
        ) {
          outstanding.push({ lesson, program });
        }
      }
    }
  }
  if (outstanding.length === 0) {
    return (
      <p class="text-sm text-base-content/60">
        No outstanding qualification lessons are currently available.
      </p>
    );
  }
  return (
    <ul class="mt-2 space-y-1" data-testid="outstanding-qualification-list">
      {outstanding.slice(0, 6).map(({ lesson, program }) => (
        <li
          key={lesson.id ?? `${program.id}-${lesson.title}`}
          class="flex flex-wrap items-center justify-between gap-2 text-sm border border-base-300 rounded-box px-3 py-2"
        >
          <div class="min-w-0">
            <span class="font-medium">{lesson.title}</span>
            <span class="text-base-content/50"> · {program.title}</span>
            {lesson.is_locked && (
              <span class="block text-xs text-warning">
                {lesson.lock_reason || 'Complete the previous lesson first.'}
              </span>
            )}
          </div>
          {lesson.id && lesson.is_available !== false ? (
            <Link href={`/training/lessons/${lesson.id}`}>
              <Button size="xs" variant="ghost" outline>
                Open
              </Button>
            </Link>
          ) : (
            <Badge variant="warning" size="xs">Locked</Badge>
          )}
        </li>
      ))}
      {outstanding.length > 6 && (
        <li class="text-xs text-base-content/50">
          + {outstanding.length - 6} more outstanding qualification lesson
          {outstanding.length - 6 === 1 ? '' : 's'}
        </li>
      )}
    </ul>
  );
}

function ContinuingEducationSection({
  home,
}: {
  home: AcademyHome;
}) {
  const overdue = (home.continuing_education ?? []).filter((item) => item.is_overdue);
  const upcoming = home.ce_upcoming_deadlines ?? [];
  return (
    <div data-testid="training-compliance-card">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <CardTitle size="base">Continuing Education Compliance</CardTitle>
        <Badge variant={complianceBadgeVariant(home.compliance_status)}>
          {home.compliance_status_label ||
            COMPLIANCE_STATUS_LABELS[
              home.compliance_status as keyof typeof COMPLIANCE_STATUS_LABELS
            ] ||
            home.compliance_status}
        </Badge>
      </div>

      {home.ce_total_lessons === 0 ? (
        <p class="text-sm text-base-content/60 mt-2">
          No continuing education is currently assigned. Continuing education never
          affects production access.
        </p>
      ) : (
        <>
          <div class="flex items-center gap-4 mt-3">
            <progress
              class="progress progress-info flex-1"
              value={home.ce_progress_percent}
              max={100}
            />
            <span class="font-bold min-w-[3.5rem] text-right">
              {home.ce_progress_percent}%
            </span>
          </div>
          <p class="text-sm text-base-content/60 mt-2">
            {home.ce_completed_lessons} of {home.ce_total_lessons} assigned continuing
            education lessons completed
            {home.ce_outstanding_lessons > 0
              ? ` — ${home.ce_outstanding_lessons} outstanding`
              : ''}
            {home.ce_overdue_lessons > 0
              ? `, ${home.ce_overdue_lessons} overdue`
              : ''}
            .
          </p>
        </>
      )}

      {overdue.length > 0 && (
        <div class="mt-4" data-testid="overdue-assignments">
          <h4 class="font-semibold text-sm text-error flex items-center gap-2">
            Overdue Assignments
          </h4>
          <ul class="mt-2 space-y-1">
            {overdue.map((item) => (
              <CEAssignmentRow key={item.assignment_id} item={item} showDeadline />
            ))}
          </ul>
        </div>
      )}

      {upcoming.length > 0 && (
        <div class="mt-4" data-testid="upcoming-deadlines">
          <h4 class="font-semibold text-sm">Upcoming Deadlines</h4>
          <ul class="mt-2 space-y-1">
            {upcoming.map((item) => (
              <CEAssignmentRow key={item.assignment_id} item={item} showDeadline />
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function CEAssignmentRow({
  item,
  showDeadline = false,
}: {
  item: AcademyCEAssignment;
  showDeadline?: boolean;
}) {
  return (
    <li class="flex flex-wrap items-center justify-between gap-2 text-sm border border-base-300 rounded-box px-3 py-2">
      <div class="min-w-0">
        <span class="font-medium">{item.lesson_title}</span>
        <span class="text-base-content/50"> · {item.program_title}</span>
        {showDeadline && (
          <span class="block text-xs text-base-content/60">
            {item.is_completed
              ? `Completed ${formatDate(item.completed_at)}`
              : item.deadline_at
                ? `Due ${formatDate(item.deadline_at)}`
                : 'No deadline'}
          </span>
        )}
      </div>
      <div class="flex items-center gap-2">
        <Badge
          variant={
            item.training_state === 'overdue'
              ? 'error'
              : item.training_state === 'completed'
                ? 'success'
                : item.training_state === 'in_progress'
                  ? 'info'
                  : 'neutral'
          }
          size="xs"
        >
          {CE_STATE_LABELS[item.training_state as keyof typeof CE_STATE_LABELS] ??
            item.training_state}
        </Badge>
        <Link href={`/training/lessons/${item.lesson_id}`}>
          <Button size="xs" variant={item.is_completed ? 'ghost' : 'primary'} outline={item.is_completed}>
            {item.is_completed ? 'Review' : item.is_overdue ? 'Complete' : 'Open'}
          </Button>
        </Link>
      </div>
    </li>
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
  const isQualified = home.qualification_status === 'qualified';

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

      {home.qualification_status === 'not_required' && (
        <Alert variant="info" className="mt-6" testId="training-not-required">
          No mandatory qualification training is currently required for your account.
          You may still complete any assigned programs at your own pace.
        </Alert>
      )}

      {home.qualification_status === 'awaiting_configuration' && (
        <Alert variant="warning" className="mt-6" role="status" testId="training-awaiting-config">
          Your required qualification training is awaiting configuration. Your curriculum
          is not yet published and ready for qualification — please check back later or
          contact your administrator. Production access remains locked until your
          administrator publishes and marks your qualification program ready.
        </Alert>
      )}

      {home.qualification_status === 'requalification_required' && (
        <Alert variant="warning" className="mt-6" role="status" testId="training-requalification">
          Requalification is required. Complete all qualification requirements again to
          restore production access.
        </Alert>
      )}

      {isQualified && (
        <Alert variant="success" className="mt-6" testId="training-qualified">
          Qualification complete
          {home.qualified_at ? ` on ${formatDate(home.qualified_at)}` : ''}. Your
          production access is active according to your assigned permissions.
        </Alert>
      )}

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-6">
        <Card>
          <CardBody>
            <div class="flex flex-wrap items-center justify-between gap-2">
              <CardTitle size="base">
                {isQualified ? 'Qualification' : 'Initial Qualification'}
              </CardTitle>
              <Badge variant={qualificationBadgeVariant(home.qualification_status)}>
                {home.qualification_status_label ||
                  QUALIFICATION_STATUS_LABELS[home.qualification_status]}
              </Badge>
            </div>

            {home.qualification_status === 'not_required' ? (
              <p class="text-sm text-base-content/60 mt-2">
                Qualification is not required for your account. Enrollment in programs
                does not restrict CRM access.
              </p>
            ) : (
              <>
                <div class="flex items-center gap-4 mt-3">
                  <progress
                    class="progress progress-primary flex-1"
                    value={home.qualification_progress_percent}
                    max={100}
                  />
                  <span class="font-bold text-lg min-w-[3.5rem] text-right">
                    {home.qualification_progress_percent}%
                  </span>
                </div>
                <p class="text-sm text-base-content/60 mt-2">
                  {home.qualification_lessons_completed} of{' '}
                  {home.qualification_lessons_total} qualification lessons completed
                  {isQualified && home.qualified_at
                    ? ` — qualified ${formatDate(home.qualified_at)}`
                    : ''}
                  .
                </p>
                {!isQualified && (
                  <div class="mt-4" data-testid="qualification-outstanding">
                    <h4 class="font-semibold text-sm">Outstanding Qualification Requirements</h4>
                    <OutstandingQualificationList programs={programs} />
                  </div>
                )}
                {resumeHref && !isQualified && (
                  <div class="mt-4">
                    <Link href={resumeHref}>
                      <Button size="sm" testId="resume-training-inline">
                        {home.qualification_lessons_completed > 0
                          ? 'Continue qualification training'
                          : 'Start qualification training'}
                      </Button>
                    </Link>
                  </div>
                )}
              </>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardBody>
            <ContinuingEducationSection home={home} />
          </CardBody>
        </Card>
      </div>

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
            const qualificationLessons =
              program.qualification_lessons ?? program.required_lessons ?? 0;
            const completedQualification =
              program.completed_qualification_lessons ?? program.completed_lessons ?? 0;
            const qualificationPercent =
              program.qualification_progress_percent ?? program.progress_percent ?? 0;
            const ceOutstanding = program.outstanding_continuing_education ?? 0;
            const ceOverdue = program.overdue_continuing_education ?? 0;
            const hasUnits = (program.units?.length ?? 0) > 0;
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
                    <Badge variant={qualificationBadgeVariant(program.status)}>
                      {programStatusLabel(program, isQualified)}
                    </Badge>
                  </div>

                  {!program.configured && !isQualified && !hasUnits ? (
                    home.qualification_status === 'not_required' ? (
                      <p class="text-sm text-base-content/60 mt-3">
                        No published lessons are available in this program yet.
                      </p>
                    ) : (
                      <Alert variant="warning" className="mt-3">
                        This program is awaiting published qualification content.
                      </Alert>
                    )
                  ) : !hasUnits ? (
                    <p class="text-sm text-base-content/60 mt-3">
                      No published lessons are available in this program yet.
                    </p>
                  ) : (
                    <>
                      {home.qualification_status !== 'not_required' && (
                        <>
                          <div class="flex items-center gap-3 mt-3">
                            <progress
                              class="progress progress-primary flex-1"
                              value={qualificationPercent}
                              max={100}
                            />
                            <span class="text-sm font-semibold min-w-[3rem] text-right">
                              {qualificationPercent}%
                            </span>
                          </div>
                          <p class="text-xs text-base-content/60 mt-1">
                            {completedQualification} of {qualificationLessons} qualification
                            lessons completed
                          </p>
                        </>
                      )}
                      {(ceOutstanding > 0 || ceOverdue > 0) && (
                        <div class="flex flex-wrap gap-2 mt-2">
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
                      )}
                    </>
                  )}

                  {hasUnits && (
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
                  )}

                  <div class="mt-4 flex flex-wrap gap-2">
                    <Link href={`/training/programs/${program.id}`}>
                      <Button variant="ghost" outline size="sm">
                        View Program
                      </Button>
                    </Link>
                    {program.resume_lesson_id && (
                      <Link href={`/training/lessons/${program.resume_lesson_id}`}>
                        <Button size="sm">
                          {completedQualification > 0 ? 'Resume' : 'Start'}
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

      {isQualified && (
        <p class="text-sm text-base-content/60 mt-6" data-testid="training-review-note">
          Previously completed lessons remain available for review inside each program.
        </p>
      )}
    </div>
  );
}
