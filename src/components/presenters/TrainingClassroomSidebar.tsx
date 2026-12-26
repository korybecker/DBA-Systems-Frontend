/**
 * frontend/src/components/presenters/TrainingClassroomSidebar.tsx
 *
 * Curriculum sidebar for the persistent Academy classroom: Units → Lessons
 * hierarchy with collapsible units (auto-expanding the current lesson's unit),
 * clear state markers (current, completed, in progress, available, locked,
 * overdue continuing education) and lesson-type icons. Reused by the student
 * classroom and the read-only administrator preview (draft visibility).
 */

import { useEffect, useState } from 'preact/hooks';
import { Link } from 'wouter-preact';
import type {
  AcademyLessonProgressSummary,
  AcademyProgramDetail,
  AcademyUnitView,
} from '../../lib/academy';
import { CE_STATE_LABELS, LESSON_TYPE_LABELS } from '../../lib/academy';
import { Badge } from '../ui';

function ChevronIcon({ open }: { open: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      class={`w-4 h-4 transition-transform ${open ? 'rotate-90' : ''}`}
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      <path d="m9 6 6 6-6 6" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
      <path d="m5 12 4.5 4.5L19 7" />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
      <rect x="5" y="10" width="14" height="10" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

function LessonTypeIcon({ type }: { type?: string }) {
  const common = {
    'aria-hidden': 'true' as const,
    viewBox: '0 0 24 24',
    class: 'w-4 h-4 shrink-0',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.8',
    'stroke-linecap': 'round' as const,
    'stroke-linejoin': 'round' as const,
  };
  switch (type) {
    case 'video':
      return (
        <svg {...common}>
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <path d="m10 9 5 3-5 3V9Z" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'reading':
      return (
        <svg {...common}>
          <path d="M7 3h7l5 5v13H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" />
          <path d="M14 3v5h5" />
        </svg>
      );
    case 'quiz':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="M9.5 9a2.5 2.5 0 1 1 4 2c-.9.7-1.5 1.2-1.5 2.5" />
          <circle cx="12" cy="17" r="0.6" fill="currentColor" />
        </svg>
      );
    case 'exercise':
    case 'assessment':
      return (
        <svg {...common}>
          <rect x="4" y="4" width="16" height="16" rx="2" />
          <path d="m8.5 12 2.5 2.5 4.5-5" />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5v-15Z" />
          <path d="M4 20.5A2.5 2.5 0 0 1 6.5 18H20" />
        </svg>
      );
  }
}

function lessonStateLabel(lesson: AcademyLessonProgressSummary): string {
  if (lesson.is_completed) return 'Completed';
  if (lesson.is_locked) return 'Locked';
  if (lesson.in_progress) return 'In progress';
  return 'Available';
}

function LessonNavItem({
  lesson,
  current,
  preview,
  lessonHrefBase,
}: {
  lesson: AcademyLessonProgressSummary;
  current: boolean;
  preview: boolean;
  lessonHrefBase: string;
}) {
  const lessonId = lesson.id ?? lesson.lesson_id ?? '';
  const title = lesson.title ?? lesson.lesson_title ?? 'Lesson';
  const typeLabel = lesson.lesson_type
    ? LESSON_TYPE_LABELS[lesson.lesson_type] ?? lesson.lesson_type
    : 'Lesson';
  const isDraft = preview && lesson.is_draft;
  const isOverdue = Boolean(lesson.is_overdue || lesson.training_state === 'overdue');
  const accessible = preview || lesson.is_available !== false || Boolean(lesson.is_completed);
  const lockReason =
    lesson.lock_reason ||
    (isDraft
      ? 'Draft lesson (preview only)'
      : lesson.prerequisite_lesson_id
        ? 'Complete the prerequisite lesson first.'
        : 'Complete the previous lesson first.');

  const inner = (
    <>
      <span class="shrink-0 mt-0.5" aria-hidden="true">
        {lesson.is_completed ? (
          <span class="inline-flex text-success">
            <CheckIcon />
          </span>
        ) : lesson.is_locked && !preview ? (
          <span class="inline-flex text-base-content/40">
            <LockIcon />
          </span>
        ) : (
          <span class={`inline-flex ${current ? 'text-primary' : 'text-base-content/50'}`}>
            <LessonTypeIcon type={lesson.lesson_type} />
          </span>
        )}
      </span>
      <span class="min-w-0 flex-1">
        <span class="block text-sm leading-snug break-words">{title}</span>
        <span class="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-base-content/55">
          <span class="inline-flex items-center gap-1">
            <LessonTypeIcon type={lesson.lesson_type} />
            {typeLabel}
          </span>
          {lesson.estimated_minutes ? <span>· {lesson.estimated_minutes} min</span> : null}
          {isDraft && (
            <Badge variant="warning" size="xs">
              Draft
            </Badge>
          )}
          {isOverdue && !preview && (
            <Badge variant="error" size="xs" testId={`sidebar-overdue-${lessonId}`}>
              {lesson.assignment_id
                ? CE_STATE_LABELS[lesson.training_state as keyof typeof CE_STATE_LABELS] ?? 'Overdue'
                : 'Overdue'}
            </Badge>
          )}
        </span>
        {!accessible && (
          <span
            class="block mt-1 text-[11px] text-warning"
            data-testid={`sidebar-lock-reason-${lessonId}`}
          >
            {lockReason}
          </span>
        )}
      </span>
    </>
  );

  if (!accessible || !lessonId) {
    return (
      <div
        class="flex items-start gap-2 rounded-box px-2.5 py-2 text-base-content/60 border border-transparent"
        data-testid={`sidebar-lesson-${lessonId}`}
        aria-disabled="true"
      >
        {inner}
      </div>
    );
  }

  return (
    <Link
      href={`${lessonHrefBase}${lessonId}`}
      class={`flex items-start gap-2 rounded-box px-2.5 py-2 border transition-colors ${
        current
          ? 'border-primary bg-primary/10 text-primary font-semibold'
          : lesson.is_completed
            ? 'border-transparent hover:bg-base-200'
            : 'border-transparent hover:bg-base-200'
      }`}
      aria-current={current ? 'page' : undefined}
      data-testid={`sidebar-lesson-${lessonId}`}
      data-state={lessonStateLabel(lesson)}
    >
      {inner}
    </Link>
  );
}

function UnitSection({
  unit,
  currentLessonId,
  preview,
  lessonHrefBase,
  expanded,
  onToggle,
}: {
  unit: AcademyUnitView;
  currentLessonId: string | null | undefined;
  preview: boolean;
  lessonHrefBase: string;
  expanded: boolean;
  onToggle: () => void;
}) {
  const lessons = unit.lessons ?? [];
  const completed = lessons.filter((lesson) => lesson.is_completed).length;
  const isDraft = preview && unit.is_draft;
  return (
    <div class="rounded-box border border-base-300 bg-base-100" data-testid={`sidebar-unit-${unit.id}`}>
      <button
        type="button"
        class="w-full flex items-start gap-2 px-2.5 py-2.5 text-left hover:bg-base-200 rounded-box"
        onClick={onToggle}
        aria-expanded={expanded}
        data-testid={`sidebar-unit-toggle-${unit.id}`}
      >
        <span class="mt-0.5 text-base-content/60">
          <ChevronIcon open={expanded} />
        </span>
        <span class="min-w-0 flex-1">
          <span class="block text-sm font-semibold leading-snug break-words">{unit.title}</span>
          <span class="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-base-content/55">
            <span>
              {lessons.length} lesson{lessons.length === 1 ? '' : 's'}
              {lessons.length > 0 ? ` · ${completed} completed` : ''}
            </span>
            {unit.is_complete && (
              <span class="text-success inline-flex items-center" title="Unit complete">
                <CheckIcon />
              </span>
            )}
            {isDraft && (
              <Badge variant="warning" size="xs">
                Draft unit
              </Badge>
            )}
          </span>
        </span>
      </button>
      {expanded && (
        <div class="px-1.5 pb-2 space-y-0.5" data-testid={`sidebar-unit-lessons-${unit.id}`}>
          {lessons.length === 0 ? (
            <p class="px-2 py-2 text-xs text-base-content/50">
              {preview ? 'No lessons in this unit yet.' : 'No published lessons in this unit yet.'}
            </p>
          ) : (
            lessons.map((lesson) => (
              <LessonNavItem
                key={lesson.id ?? lesson.lesson_id}
                lesson={lesson}
                current={(lesson.id ?? lesson.lesson_id) === currentLessonId}
                preview={preview}
                lessonHrefBase={lessonHrefBase}
              />
            ))
          )}
        </div>
      )}
    </div>
  );
}

export function TrainingClassroomSidebar({
  program,
  currentLessonId,
  preview = false,
}: {
  program: AcademyProgramDetail;
  currentLessonId?: string | null;
  preview?: boolean;
}) {
  const [expandedUnits, setExpandedUnits] = useState<Set<string>>(() => new Set());
  const lessonHrefBase = preview
    ? '/training/admin/preview/lessons/'
    : '/training/lessons/';
  const programHref = preview
    ? `/training/admin/preview/programs/${program.id}`
    : `/training/programs/${program.id}`;

  const units = program.units ?? [];
  const currentUnit = units.find((unit) =>
    (unit.lessons ?? []).some((lesson) => (lesson.id ?? lesson.lesson_id) === currentLessonId),
  );

  useEffect(() => {
    if (!currentUnit) return;
    setExpandedUnits((prev) => {
      if (prev.has(currentUnit.id)) return prev;
      const next = new Set(prev);
      next.add(currentUnit.id);
      return next;
    });
  }, [currentUnit?.id, currentLessonId]);

  useEffect(() => {
    if (units.length === 0) return;
    setExpandedUnits((prev) => {
      if (prev.size > 0) return prev;
      const next = new Set<string>();
      const current = units.find((unit) => unit.status === 'current');
      next.add((current ?? units[0]).id);
      return next;
    });
  }, [program.id, units.length]);

  const toggleUnit = (unitId: string) => {
    setExpandedUnits((prev) => {
      const next = new Set(prev);
      if (next.has(unitId)) next.delete(unitId);
      else next.add(unitId);
      return next;
    });
  };

  return (
    <nav aria-label="Program curriculum" class="space-y-3" data-testid="classroom-sidebar">
      <div class="space-y-1">
        <Link
          href={programHref}
          class="flex items-center gap-2 rounded-box px-2.5 py-2 text-sm font-semibold hover:bg-base-200"
          data-testid="classroom-program-overview-link"
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" class="w-4 h-4 text-base-content/60" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M4 6h16M4 12h16M4 18h10" />
          </svg>
          <span class="break-words">{program.title}</span>
        </Link>
        {preview && (
          <div class="px-2.5 flex flex-wrap items-center gap-1.5">
            <Badge variant={program.is_published ? 'success' : 'warning'} size="xs">
              {program.is_published ? 'Published' : 'Draft program'}
            </Badge>
            <Badge variant={program.is_ready_for_qualification ? 'success' : 'warning'} size="xs">
              {program.is_ready_for_qualification ? 'Ready for qualification' : 'Not ready'}
            </Badge>
          </div>
        )}
      </div>

      {units.length === 0 ? (
        <p class="px-2.5 text-xs text-base-content/50">
          {preview
            ? 'No units have been created in this program yet.'
            : 'No published units are available in this program yet.'}
        </p>
      ) : (
        <div class="space-y-2">
          {units.map((unit) => (
            <UnitSection
              key={unit.id}
              unit={unit}
              currentLessonId={currentLessonId}
              preview={preview}
              lessonHrefBase={lessonHrefBase}
              expanded={expandedUnits.has(unit.id)}
              onToggle={() => toggleUnit(unit.id)}
            />
          ))}
        </div>
      )}
    </nav>
  );
}
