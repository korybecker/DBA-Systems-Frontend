/**
 * frontend/src/components/presenters/TrainingHomePresenter.tsx
 *
 * Student-oriented DBA Academy homepage (/training).
 *
 * - Employees still in initial qualification get a focused "Continue
 *   Training" surface: personalized welcome, qualification progress, the next
 *   applicable lesson (program / unit / title) and a Resume Training action
 *   that opens it directly, plus assigned program cards.
 * - Previously qualified employees shift to ongoing education: qualification
 *   status, overdue / outstanding continuing education assignments, upcoming
 *   deadlines, a simple "up to date" indication, and program cards with
 *   Start / Continue / Review actions.
 *
 * Qualification progress is deliberately separated from overall educational
 * progress, and optional enrollment is never presented as a qualification
 * obligation.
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
} from '../ui';

export interface TrainingHomePresenterProps {
  home: AcademyHome | null;
  isLoading: boolean;
  error: string | null;
  isAdmin: boolean;
  refetch: () => Promise<AcademyHome | null> | void;
  /** Existing operator display name from the authenticated profile. */
  displayName?: string;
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
  if (program.status === 'not_required') return 'Not Required';
  return (
    QUALIFICATION_STATUS_LABELS[program.status as keyof typeof QUALIFICATION_STATUS_LABELS] ??
    program.status
  );
}

function findLessonInPrograms(
  programs: AcademyProgramSummary[],
  lessonId: string | null | undefined,
): { lesson: AcademyLessonProgressSummary; program: AcademyProgramSummary; unit: AcademyUnitView } | null {
  if (!lessonId) return null;
  for (const program of programs) {
    for (const unit of program.units ?? []) {
      const lesson = (unit.lessons ?? []).find(
        (item) => (item.id ?? item.lesson_id) === lessonId,
      );
      if (lesson) return { lesson, program, unit };
    }
  }
  return null;
}

function overallLearningStats(programs: AcademyProgramSummary[]) {
  const seen = new Set<string>();
  let total = 0;
  let completed = 0;
  for (const program of programs) {
    for (const unit of program.units ?? []) {
      for (const lesson of unit.lessons ?? []) {
        const id = lesson.id ?? lesson.lesson_id ?? `${program.id}-${lesson.title}`;
        if (seen.has(id)) continue;
        seen.add(id);
        total += 1;
        if (lesson.is_completed) completed += 1;
      }
    }
  }
  return { total, completed };
}

type ProgramCardMode = 'initial' | 'qualified' | 'not_required';

function programCardStats(program: AcademyProgramSummary, mode: ProgramCardMode) {
  const units = program.units ?? [];
  if (mode === 'initial') {
    const total = program.qualification_lessons ?? program.required_lessons ?? 0;
    const completed =
      program.completed_qualification_lessons ?? program.completed_lessons ?? 0;
    const percent =
      program.qualification_progress_percent ?? program.progress_percent ?? 0;
    return {
      total,
      completed,
      percent,
      label: `${completed} of ${total} qualification lesson${total === 1 ? '' : 's'} completed`,
    };
  }
  if (mode === 'not_required') {
    // Optional/voluntary enrollment: display actual lesson completion only —
    // never framed as a qualification obligation.
    let total = 0;
    let completed = 0;
    for (const unit of units) {
      for (const lesson of unit.lessons ?? []) {
        total += 1;
        if (lesson.is_completed) completed += 1;
      }
    }
    if (total === 0) {
      return { total: 0, completed: 0, percent: 0, label: 'No lessons available yet' };
    }
    return {
      total,
      completed,
      percent: Math.round((100 * completed) / total),
      label: `${completed} of ${total} lesson${total === 1 ? '' : 's'} completed`,
    };
  }
  // Qualified: qualification is already complete, so the card highlights
  // continuing education obligations (and completed material) instead of
  // re-tracking qualification lesson rows that may not exist historically.
  const ceOutstanding = program.outstanding_continuing_education ?? 0;
  const ceTotal = program.continuing_education_lessons ?? 0;
  if (ceTotal > 0) {
    const ceCompleted = Math.max(0, ceTotal - ceOutstanding);
    return {
      total: ceTotal,
      completed: ceCompleted,
      percent: Math.round((100 * ceCompleted) / ceTotal),
      label:
        ceOutstanding > 0
          ? `${ceCompleted} of ${ceTotal} continuing education lesson${ceTotal === 1 ? '' : 's'} completed`
          : 'Continuing education up to date',
    };
  }
  let totalRequired = 0;
  let completedRequired = 0;
  for (const unit of units) {
    for (const lesson of unit.lessons ?? []) {
      const effective = lesson.effective_requirement_type ?? lesson.requirement_type;
      if (effective === 'optional') continue;
      totalRequired += 1;
      if (lesson.is_completed) completedRequired += 1;
    }
  }
  if (totalRequired === 0) {
    return {
      total: 0,
      completed: 0,
      percent: 100,
      label: 'Qualification complete',
    };
  }
  return {
    total: totalRequired,
    completed: completedRequired,
    percent: Math.round((100 * completedRequired) / totalRequired),
    label: `${completedRequired} of ${totalRequired} lesson${totalRequired === 1 ? '' : 's'} completed`,
  };
}

function ProgramCard({
  program,
  mode,
}: {
  program: AcademyProgramSummary;
  mode: ProgramCardMode;
}) {
  const qualified = mode === 'qualified';
  const stats = programCardStats(program, mode);
  const hasUnits = (program.units?.length ?? 0) > 0;
  const ceOutstanding = program.outstanding_continuing_education ?? 0;
  const ceOverdue = program.overdue_continuing_education ?? 0;
  const resumeHref = program.resume_lesson_id
    ? `/training/lessons/${program.resume_lesson_id}`
    : `/training/programs/${program.id}`;
  const actionLabel = qualified
    ? ceOutstanding > 0 || ceOverdue > 0 || program.resume_lesson_id
      ? 'Continue'
      : 'Review'
    : mode === 'not_required'
      ? stats.total > 0 && stats.completed >= stats.total
        ? 'Review'
        : stats.completed > 0
          ? 'Continue'
          : 'Start'
      : stats.percent >= 100 || (program.status === 'qualified' && !program.resume_lesson_id)
        ? 'Review'
        : stats.completed > 0
          ? 'Continue'
          : 'Start';
  const actionHref =
    actionLabel === 'Review' ? `/training/programs/${program.id}` : resumeHref;

  return (
    <Card testId={`training-program-${program.id}`} className="h-full">
      <CardBody class="flex flex-col h-full">
        <div class="flex flex-wrap items-start justify-between gap-2">
          <CardTitle size="base">{program.title}</CardTitle>
          <Badge variant={qualificationBadgeVariant(program.status)}>
            {programStatusLabel(program, qualified)}
          </Badge>
        </div>
        {program.description && (
          <p class="text-sm text-base-content/60 mt-1">{program.description}</p>
        )}

        {!hasUnits && !program.configured ? (
          <p class="text-sm text-base-content/55 mt-3">
            {program.status === 'awaiting_configuration'
              ? 'This program is still being prepared.'
              : 'No lessons are available in this program yet.'}
          </p>
        ) : (
          <div class="mt-3">
            <div class="flex items-center gap-3">
              <progress
                class="progress progress-primary flex-1"
                value={stats.percent}
                max={100}
              />
              <span class="text-sm font-semibold min-w-[3rem] text-right">{stats.percent}%</span>
            </div>
            <p class="text-xs text-base-content/60 mt-1" data-testid={`program-progress-label-${program.id}`}>
              {stats.label}
            </p>
            {mode === 'not_required' && (
              <p class="text-xs text-base-content/50 mt-1">
                Enrollment is optional for your account.
              </p>
            )}
            {(ceOutstanding > 0 || ceOverdue > 0) && (
              <div class="flex flex-wrap gap-1.5 mt-2">
                {ceOverdue > 0 && (
                  <Badge variant="error" size="xs">
                    {ceOverdue} overdue continuing education
                  </Badge>
                )}
                {ceOutstanding - ceOverdue > 0 && (
                  <Badge variant="info" size="xs">
                    {ceOutstanding - ceOverdue} outstanding continuing education
                  </Badge>
                )}
              </div>
            )}
          </div>
        )}

        <div class="mt-auto pt-4 flex flex-wrap items-center gap-2">
          <Link href={actionHref}>
            <Button size="sm" testId={`program-action-${program.id}`}>
              {actionLabel}
            </Button>
          </Link>
          <Link href={`/training/programs/${program.id}`}>
            <Button size="sm" variant="ghost" outline>
              Program overview
            </Button>
          </Link>
        </div>
      </CardBody>
    </Card>
  );
}

function CELessonRow({
  item,
  tone = 'default',
}: {
  item: AcademyCEAssignment;
  tone?: 'default' | 'overdue';
}) {
  return (
    <li
      class={`flex flex-wrap items-center justify-between gap-2 text-sm rounded-box px-3 py-2 border ${
        tone === 'overdue' ? 'border-error/50 bg-error/5' : 'border-base-300'
      }`}
      data-testid={`ce-assignment-${item.lesson_id}`}
    >
      <div class="min-w-0">
        <span class="font-medium">{item.lesson_title}</span>
        <span class="text-base-content/50"> · {item.program_title}</span>
        <span class="block text-xs text-base-content/60">
          {item.deadline_at
            ? item.is_overdue
              ? `Overdue — due ${formatDate(item.deadline_at)}`
              : `Due ${formatDate(item.deadline_at)}`
            : 'No deadline'}
        </span>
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
          <Button
            size="xs"
            variant={item.is_completed ? 'ghost' : item.is_overdue ? 'error' : 'primary'}
            outline={Boolean(item.is_completed)}
            testId={`ce-open-${item.lesson_id}`}
          >
            {item.is_completed ? 'Review' : item.is_overdue ? 'Complete' : 'Open'}
          </Button>
        </Link>
      </div>
    </li>
  );
}

function ContinuingEducationSection({ home }: { home: AcademyHome }) {
  const obligations = home.continuing_education ?? [];
  const overdue = obligations.filter((item) => item.is_overdue && !item.is_completed);
  const outstanding = obligations.filter(
    (item) => !item.is_completed && !item.is_overdue,
  );
  const upcoming = home.ce_upcoming_deadlines ?? [];
  const isUpToDate =
    home.ce_total_lessons === 0 || home.ce_outstanding_lessons === 0;

  return (
    <Card testId="training-compliance-card">
      <CardBody>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <CardTitle size="base">Continuing Education</CardTitle>
          <Badge variant={complianceBadgeVariant(home.compliance_status)}>
            {home.compliance_status_label ||
              COMPLIANCE_STATUS_LABELS[
                home.compliance_status as keyof typeof COMPLIANCE_STATUS_LABELS
              ] ||
              home.compliance_status}
          </Badge>
        </div>

        {isUpToDate ? (
          <div class="mt-3 flex items-center gap-2 text-sm" data-testid="training-up-to-date">
            <span class="inline-flex text-success" aria-hidden="true">
              <svg viewBox="0 0 24 24" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                <path d="m5 12 4.5 4.5L19 7" />
              </svg>
            </span>
            <span>
              You're up to date — no continuing education is outstanding
              {home.ce_total_lessons > 0 ? ' right now.' : '.'}
            </span>
          </div>
        ) : (
          <div class="mt-3">
            <div class="flex items-center gap-4">
              <progress
                class="progress progress-info flex-1"
                value={home.ce_progress_percent}
                max={100}
              />
              <span class="font-semibold min-w-[3rem] text-right">
                {home.ce_progress_percent}%
              </span>
            </div>
            <p class="text-sm text-base-content/60 mt-1">
              {home.ce_outstanding_lessons} outstanding
              {home.ce_overdue_lessons > 0
                ? ` · ${home.ce_overdue_lessons} overdue`
                : ''}
            </p>
          </div>
        )}

        {overdue.length > 0 && (
          <section class="mt-5" data-testid="overdue-assignments">
            <h3 class="font-semibold text-sm text-error">Overdue assignments</h3>
            <ul class="mt-2 space-y-1.5">
              {overdue.map((item) => (
                <CELessonRow key={item.assignment_id} item={item} tone="overdue" />
              ))}
            </ul>
          </section>
        )}

        {outstanding.length > 0 && (
          <section class="mt-5" data-testid="outstanding-continuing-education">
            <h3 class="font-semibold text-sm">Outstanding continuing education</h3>
            <ul class="mt-2 space-y-1.5">
              {outstanding.map((item) => (
                <CELessonRow key={item.assignment_id} item={item} />
              ))}
            </ul>
          </section>
        )}

        {upcoming.length > 0 && (
          <section class="mt-5" data-testid="upcoming-deadlines">
            <h3 class="font-semibold text-sm">Upcoming deadlines</h3>
            <ul class="mt-2 space-y-1.5">
              {upcoming.map((item) => (
                <CELessonRow key={`upcoming-${item.assignment_id}`} item={item} />
              ))}
            </ul>
          </section>
        )}
      </CardBody>
    </Card>
  );
}

export function TrainingHomePresenter({
  home,
  isLoading,
  error,
  isAdmin,
  refetch,
  displayName: profileDisplayName,
}: TrainingHomePresenterProps) {
  const adminAction = isAdmin ? (
    <Link href="/training/admin">
      <Button variant="ghost" outline testId="academy-admin-btn">
        Academy Administration
      </Button>
    </Link>
  ) : null;

  if (isLoading) {
    return (
      <div data-testid="training-home-page">
        <div class="flex justify-center py-16">
          <span class="loading loading-spinner loading-lg text-primary"></span>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div data-testid="training-home-page">
        <h1 class="text-2xl font-bold">DBA Academy</h1>
        <Alert variant="error" className="mt-4" role="alert">
          {error}{' '}
          <button type="button" class="link" onClick={() => void refetch()}>
            Retry
          </button>
        </Alert>
        {adminAction && <div class="mt-4">{adminAction}</div>}
      </div>
    );
  }

  if (!home) {
    return (
      <div data-testid="training-home-page">
        <h1 class="text-2xl font-bold">DBA Academy</h1>
        <EmptyState>No training information is available yet.</EmptyState>
      </div>
    );
  }

  const programs = home.programs ?? [];
  const isQualified = home.qualification_status === 'qualified';
  const isNotRequired = home.qualification_status === 'not_required';
  const displayName = (home.display_name || profileDisplayName || '').trim();
  const resumeLessonId = home.resume_lesson_id;
  const resumeHref = resumeLessonId ? `/training/lessons/${resumeLessonId}` : null;
  const resumeContext = findLessonInPrograms(programs, resumeLessonId);
  const resumeProgramTitle =
    home.resume_program_title ??
    resumeContext?.program.title ??
    programs[0]?.title ??
    null;
  const resumeUnitTitle =
    home.resume_unit_title ?? resumeContext?.unit.title ?? null;
  const resumeLessonTitle =
    home.resume_lesson_title ?? resumeContext?.lesson.title ?? null;
  const overall = overallLearningStats(programs);

  const subtitle = isQualified
    ? 'Your continuing education and learning record'
    : isNotRequired
      ? 'Your learning workspace'
      : 'Your training path to qualification';

  return (
    <div data-testid="training-home-page" class="space-y-6">
      <header class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p class="text-xs font-semibold uppercase tracking-wide text-primary">DBA Academy</p>
          <h1 class="text-2xl lg:text-3xl font-bold mt-1">
            {displayName ? `Welcome, ${displayName}` : 'Welcome'}
          </h1>
          <p class="text-base-content/60 mt-1">{subtitle}</p>
        </div>
        {adminAction}
      </header>

      {isQualified ? (
        <>
          <div class="grid grid-cols-1 gap-4">
            <Card testId="training-qualified">
              <CardBody>
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle size="base">Qualification status</CardTitle>
                    <p class="text-sm text-base-content/60 mt-1">
                      Qualified
                      {home.qualified_at ? ` on ${formatDate(home.qualified_at)}` : ''}. Your
                      qualification is active.
                    </p>
                  </div>
                  <Badge variant="success">Qualified</Badge>
                </div>
              </CardBody>
            </Card>

            <ContinuingEducationSection home={home} />
          </div>

          <section>
            <div class="flex flex-wrap items-baseline justify-between gap-2 mb-3">
              <h2 class="text-xl font-bold">Your programs</h2>
              {overall.total > 0 && (
                <span class="text-sm text-base-content/60">
                  Overall learning: {overall.completed} of {overall.total} lessons completed
                </span>
              )}
            </div>
            {programs.length === 0 ? (
              <EmptyState testId="training-no-programs">
                You have no assigned training programs.
              </EmptyState>
            ) : (
              <div class="grid grid-cols-1 lg:grid-cols-2 gap-4" data-testid="training-program-list">
                {programs.map((program) => (
                  <ProgramCard key={program.id} program={program} mode="qualified" />
                ))}
              </div>
            )}
            <p class="text-sm text-base-content/60 mt-4" data-testid="training-review-note">
              Previously completed lessons remain available for review inside each program.
            </p>
          </section>
        </>
      ) : (
        <>
          {home.qualification_status === 'awaiting_configuration' && (
            <Alert variant="info" role="status" testId="training-awaiting-config">
              Your qualification curriculum is being prepared. Check back soon — your
              training will appear here as soon as it is available.
            </Alert>
          )}
          {home.qualification_status === 'requalification_required' && (
            <Alert variant="warning" role="status" testId="training-requalification">
              Requalification is required. Complete the qualification lessons below to restore
              production access.
            </Alert>
          )}
          {isNotRequired && (
            <Alert variant="info" testId="training-not-required">
              No mandatory qualification training is currently required for your account. You
              can still complete any assigned programs at your own pace.
            </Alert>
          )}

          {!isNotRequired && (
            <Card className="border-primary/40" testId="continue-training-card">
              <CardBody>
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle size="base">
                    {home.qualification_lessons_completed > 0 ? 'Continue Training' : 'Start Training'}
                  </CardTitle>
                  <Badge variant={qualificationBadgeVariant(home.qualification_status)}>
                    {home.qualification_status_label ||
                      QUALIFICATION_STATUS_LABELS[home.qualification_status]}
                  </Badge>
                </div>

                {!home.awaiting_configuration && (
                  <>
                    <div class="mt-3 flex items-center gap-4">
                      <progress
                        class="progress progress-primary flex-1"
                        value={home.qualification_progress_percent}
                        max={100}
                      />
                      <span class="font-bold text-xl min-w-[3.5rem] text-right">
                        {home.qualification_progress_percent}%
                      </span>
                    </div>
                    <p class="text-sm text-base-content/60 mt-1">
                      {home.qualification_lessons_completed} of{' '}
                      {home.qualification_lessons_total} qualification lessons completed
                    </p>
                  </>
                )}

                {resumeHref && resumeLessonTitle ? (
                  <div class="mt-4 rounded-box bg-base-200 p-4 flex flex-wrap items-end justify-between gap-3">
                    <div class="min-w-0">
                      <p class="text-xs uppercase tracking-wide text-base-content/50">Next lesson</p>
                      <p class="font-semibold text-lg mt-0.5">{resumeLessonTitle}</p>
                      <p class="text-sm text-base-content/60">
                        {resumeProgramTitle}
                        {resumeUnitTitle ? ` · ${resumeUnitTitle}` : ''}
                      </p>
                    </div>
                    <Link href={resumeHref}>
                      <Button size="lg" testId="resume-training-btn">
                        Resume Training
                      </Button>
                    </Link>
                  </div>
                ) : (
                  !home.awaiting_configuration && (
                    <p class="mt-4 text-sm text-base-content/60">
                      {home.qualification_lessons_total > 0 &&
                      home.qualification_lessons_completed >= home.qualification_lessons_total
                        ? 'All qualification lessons are complete.'
                        : 'No qualification lesson is available to open right now.'}
                    </p>
                  )
                )}

                {overall.total > 0 && (
                  <p class="text-xs text-base-content/60 mt-3" data-testid="overall-learning-progress">
                    Overall learning: {overall.completed} of {overall.total} lessons completed across
                    your assigned programs. Optional lessons never count toward qualification.
                  </p>
                )}
              </CardBody>
            </Card>
          )}

          <section>
            <div class="flex flex-wrap items-baseline justify-between gap-2 mb-3">
              <h2 class="text-xl font-bold">Your programs</h2>
              {isNotRequired && overall.total > 0 && (
                <span class="text-sm text-base-content/60">
                  Overall learning: {overall.completed} of {overall.total} lessons completed
                </span>
              )}
            </div>
            {programs.length === 0 ? (
              <EmptyState testId="training-no-programs">
                {home.training_required
                  ? 'No training programs have been assigned yet. Your curriculum will appear here once it is assigned.'
                  : 'You have no assigned training programs.'}
              </EmptyState>
            ) : (
              <div class="grid grid-cols-1 lg:grid-cols-2 gap-4" data-testid="training-program-list">
                {programs.map((program) => (
                  <ProgramCard
                  key={program.id}
                  program={program}
                  mode={isNotRequired ? 'not_required' : 'initial'}
                />
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
