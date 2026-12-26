/**
 * frontend/src/components/presenters/AcademyLessonEditorModal.tsx
 *
 * Phase 2 administrator lesson authoring editor. Groups settings into
 * General Information, Instructional Content (Markdown with formatting
 * controls + rendered preview, videos, Confluence/documentation references),
 * Completion Requirements (manual completion, quiz, guided exercise,
 * practical assessment; prerequisites) and Publishing & Assignment (requirement
 * type, publication, continuing-education deadlines and assignment). Only the
 * configuration relevant to the selected completion activity is shown, and
 * discarding unsaved changes requires confirmation.
 */

import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type {
  AcademyActionCatalog,
  AcademyAdminLesson,
  AcademyAdminProgram,
  AcademyAdminQuizQuestion,
  AcademyLessonType,
  AcademyPublishImpact,
  DeadlineMode,
  RequirementType,
} from '../../lib/academy';
import {
  REQUIREMENT_TYPE_DESCRIPTIONS,
  REQUIREMENT_TYPE_LABELS,
  normalizeInstructional,
} from '../../lib/academy';
import type { AcademyLessonAdminPayload, AcademyQuizConfigPayload } from '../../api/client';
import { AcademyInstructionalMaterial } from '../common/AcademyInstructionalMaterial';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardTitle,
  FormField,
  Modal,
  SelectInput,
  TextArea,
  TextInput,
  Toggle,
} from '../ui';
import {
  DeadlineFields,
  PublishImpactNotice,
  asObject,
} from './academyAdminShared';

export interface QuizQuestionDraft {
  question_type: 'multiple_choice' | 'multiple_selection' | 'true_false';
  prompt: string;
  explanation: string;
  points: number;
  options: Array<{ label: string; is_correct: boolean }>;
}

export interface ExerciseStepDraft {
  id: string;
  instruction: string;
  action: string;
  validationType: string;
  paramsJson: string;
  feedback: string;
  highlight: string;
}

export interface AssessmentOutcomeDraft {
  id: string;
  description: string;
  validationType: string;
  paramsJson: string;
}

interface VideoDraft {
  title: string;
  url: string;
}

interface DocumentDraft {
  title: string;
  url: string;
  instruction: string;
}

interface LessonFormState {
  title: string;
  description: string;
  lessonType: AcademyLessonType;
  completionRequirement: string;
  passingScore: string;
  estimatedMinutes: string;
  requirementType: RequirementType;
  deadlineMode: DeadlineMode;
  deadlineDate: string;
  deadlineDays: string;
  assignToFutureEnrollees: boolean;
  assignToCurrentEnrollees: boolean;
  isPublished: boolean;
  prerequisiteId: string;
  markdown: string;
  videos: VideoDraft[];
  documents: DocumentDraft[];
  quizInstructions: string;
  quizQuestions: QuizQuestionDraft[];
  scenario: string;
  steps: ExerciseStepDraft[];
  outcomes: AssessmentOutcomeDraft[];
}

const DEFAULT_ACTION_FALLBACKS = [
  'select_agent_list',
  'select_agent',
  'save_agent_email',
  'save_agent_notes',
  'schedule_agent_followup',
  'advance_to_next_agent',
];

const DEFAULT_VALIDATOR_FALLBACKS = [
  'action_performed',
  'state_equals',
  'agent_email_equals',
  'agent_notes_contains',
  'agent_followup_scheduled',
  'agent_in_list',
];

const COMPLETION_BY_TYPE: Record<AcademyLessonType, string> = {
  text: 'acknowledge',
  video: 'view',
  reading: 'acknowledge',
  quiz: 'pass_quiz',
  exercise: 'complete_exercise',
  assessment: 'pass_assessment',
};

const ACTIVITY_OPTIONS: Array<{
  value: AcademyLessonType;
  label: string;
  description: string;
  legacy?: boolean;
}> = [
  {
    value: 'text',
    label: 'Manual completion',
    description: 'The employee reviews the instructional material and acknowledges completion.',
  },
  {
    value: 'quiz',
    label: 'Pass a quiz',
    description: 'The employee must pass the configured quiz; manual completion cannot bypass it.',
  },
  {
    value: 'exercise',
    label: 'Guided practical exercise',
    description: 'The employee completes the guided steps in the isolated training sandbox.',
  },
  {
    value: 'assessment',
    label: 'Practical assessment',
    description: 'The employee must satisfy every required outcome in the training sandbox.',
  },
  {
    value: 'video',
    label: 'Video lesson (manual completion)',
    description: 'Legacy video lesson type — renders the video from Video references below.',
    legacy: true,
  },
  {
    value: 'reading',
    label: 'Required reading (manual completion)',
    description: 'Legacy reading lesson type — renders the reading from Documentation references below.',
    legacy: true,
  },
];

function draftFromQuestions(questions: AcademyAdminQuizQuestion[] | undefined): QuizQuestionDraft[] {
  if (!questions || questions.length === 0) {
    return [
      {
        question_type: 'multiple_choice',
        prompt: '',
        explanation: '',
        points: 1,
        options: [
          { label: '', is_correct: true },
          { label: '', is_correct: false },
        ],
      },
    ];
  }
  return questions.map((q) => ({
    question_type: q.question_type,
    prompt: q.prompt,
    explanation: q.explanation || '',
    points: q.points || 1,
    options: (q.options || []).map((o) => ({ label: o.label, is_correct: Boolean(o.is_correct) })),
  }));
}

function emptyForm(): LessonFormState {
  return {
    title: '',
    description: '',
    lessonType: 'text',
    completionRequirement: 'acknowledge',
    passingScore: '80',
    estimatedMinutes: '',
    requirementType: 'qualification',
    deadlineMode: 'none',
    deadlineDate: '',
    deadlineDays: '',
    assignToFutureEnrollees: false,
    assignToCurrentEnrollees: false,
    isPublished: false,
    prerequisiteId: '',
    markdown: '',
    videos: [],
    documents: [],
    quizInstructions: '',
    quizQuestions: draftFromQuestions(undefined),
    scenario: '',
    steps: [],
    outcomes: [],
  };
}

function formFromLesson(lesson: AcademyAdminLesson | null): LessonFormState {
  if (!lesson) return emptyForm();
  const type = (lesson.lesson_type ?? 'text') as AcademyLessonType;
  const cfg = asObject(lesson.content);
  const instructional = normalizeInstructional(lesson.instructional ?? null);
  let markdown = instructional.markdown;
  if (!markdown) {
    if (type === 'text' && typeof lesson.content === 'string') markdown = lesson.content;
    else if (type === 'video' && typeof cfg.supporting_text === 'string') markdown = cfg.supporting_text;
    else if (typeof cfg.markdown === 'string') markdown = cfg.markdown;
  }
  let videos = instructional.videos;
  if (videos.length === 0 && type === 'video' && typeof cfg.video_url === 'string' && cfg.video_url) {
    videos = [{ title: typeof cfg.title === 'string' ? cfg.title : '', url: cfg.video_url }];
  }
  let documents = instructional.documents;
  if (
    documents.length === 0 &&
    type === 'reading' &&
    typeof cfg.document_url === 'string' &&
    cfg.document_url
  ) {
    documents = [
      {
        title: typeof cfg.document_title === 'string' ? cfg.document_title : '',
        url: cfg.document_url,
        instruction: typeof cfg.instructions === 'string' ? cfg.instructions : '',
      },
    ];
  }
  const rawSteps = Array.isArray(cfg.steps) ? (cfg.steps as Array<Record<string, unknown>>) : [];
  const rawOutcomes = Array.isArray(cfg.required_outcomes)
    ? (cfg.required_outcomes as Array<Record<string, unknown>>)
    : [];
  return {
    title: lesson.title,
    description: lesson.description ?? '',
    lessonType: type,
    completionRequirement: lesson.completion_requirement ?? COMPLETION_BY_TYPE[type],
    passingScore: String(lesson.passing_score ?? 80),
    estimatedMinutes: lesson.estimated_minutes ? String(lesson.estimated_minutes) : '',
    requirementType: (lesson.requirement_type ?? 'qualification') as RequirementType,
    deadlineMode: (lesson.deadline_mode ?? 'none') as DeadlineMode,
    deadlineDate: lesson.deadline_date ?? '',
    deadlineDays: lesson.deadline_days ? String(lesson.deadline_days) : '',
    assignToFutureEnrollees: Boolean(lesson.assign_to_future_enrollees),
    assignToCurrentEnrollees: false,
    isPublished: Boolean(lesson.is_published),
    prerequisiteId: lesson.prerequisite_lesson_id ?? '',
    markdown,
    videos,
    documents,
    quizInstructions: typeof cfg.instructions === 'string' ? cfg.instructions : '',
    quizQuestions: draftFromQuestions(lesson.quiz_questions),
    scenario: typeof cfg.scenario === 'string' ? cfg.scenario : '',
    steps: rawSteps.map((step, index) => {
      const validation = asObject(step.validation);
      const expectedActions = Array.isArray(step.expected_actions)
        ? (step.expected_actions as string[])
        : [];
      return {
        id: typeof step.id === 'string' ? step.id : `step_${index + 1}`,
        instruction: typeof step.instruction === 'string' ? step.instruction : '',
        action: expectedActions[0] || '',
        validationType: typeof validation.type === 'string' ? validation.type : 'action_performed',
        paramsJson: JSON.stringify(validation.params ?? {}, null, 2),
        feedback: typeof step.feedback === 'string' ? step.feedback : '',
        highlight: typeof step.highlight === 'string' ? step.highlight : '',
      };
    }),
    outcomes: rawOutcomes.map((outcome, index) => {
      const validation = asObject(outcome.validation);
      return {
        id: typeof outcome.id === 'string' ? outcome.id : `outcome_${index + 1}`,
        description: typeof outcome.description === 'string' ? outcome.description : '',
        validationType:
          typeof validation.type === 'string' ? validation.type : 'action_performed',
        paramsJson: JSON.stringify(validation.params ?? {}, null, 2),
      };
    }),
  };
}

function safeHttpUrl(value: string): boolean {
  return /^https?:\/\/[^\s]+$/i.test(value.trim());
}

export interface AcademyLessonEditorModalProps {
  open: boolean;
  unitId: string | null;
  program: AcademyAdminProgram | null;
  lesson: AcademyAdminLesson | null;
  catalog: AcademyActionCatalog | null;
  isSaving: boolean;
  onClose: () => void;
  onSave: (payload: AcademyLessonAdminPayload, quiz?: AcademyQuizConfigPayload) => Promise<boolean>;
  getPublishImpact: (lessonId: string) => Promise<AcademyPublishImpact | null>;
}

export function AcademyLessonEditorModal({
  open,
  unitId,
  program,
  lesson,
  catalog,
  isSaving,
  onClose,
  onSave,
  getPublishImpact,
}: AcademyLessonEditorModalProps) {
  const [form, setForm] = useState<LessonFormState>(() => formFromLesson(null));
  const [initialSnapshot, setInitialSnapshot] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [discardPrompt, setDiscardPrompt] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [pendingPublish, setPendingPublish] = useState<{
    payload: AcademyLessonAdminPayload;
    quizPayload?: AcademyQuizConfigPayload;
    impact: AcademyPublishImpact | null;
  } | null>(null);
  const markdownRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const next = formFromLesson(lesson);
    setForm(next);
    setInitialSnapshot(JSON.stringify(next));
    setFormError(null);
    setPendingPublish(null);
    setDiscardPrompt(false);
    setShowPreview(false);
  }, [open, lesson?.id]);

  const update = (patch: Partial<LessonFormState>) => {
    setForm((prev) => ({ ...prev, ...patch }));
  };

  const currentSnapshot = JSON.stringify(form);
  const isDirty = initialSnapshot !== null && currentSnapshot !== initialSnapshot;

  const requestClose = () => {
    if (isSaving) return;
    if (isDirty) {
      setDiscardPrompt(true);
      return;
    }
    onClose();
  };

  const actionOptions = catalog?.actions.map((a) => a.key) ?? DEFAULT_ACTION_FALLBACKS;
  const validatorOptions =
    catalog?.outcome_validators.map((v) => v.type) ?? DEFAULT_VALIDATOR_FALLBACKS;
  const programLessons: AcademyAdminLesson[] = (program?.units ?? []).flatMap(
    (u) => u.lessons || [],
  );

  const changeActivity = (next: AcademyLessonType) => {
    const patch: Partial<LessonFormState> = {
      lessonType: next,
      completionRequirement: COMPLETION_BY_TYPE[next] ?? 'acknowledge',
    };
    if (next === 'video' && form.videos.length === 0) {
      patch.videos = [{ title: '', url: '' }];
    }
    if (next === 'reading' && form.documents.length === 0) {
      patch.documents = [{ title: '', url: '', instruction: '' }];
    }
    update(patch);
  };

  const insertMarkdown = (prefix: string, suffix = '', placeholder = '') => {
    const el = markdownRef.current;
    const value = form.markdown;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    const selected = value.slice(start, end) || placeholder;
    const next = value.slice(0, start) + prefix + selected + suffix + value.slice(end);
    update({ markdown: next });
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      const cursor = start + prefix.length + selected.length + suffix.length;
      try {
        el.setSelectionRange(cursor, cursor);
      } catch {
        /* ignore */
      }
    });
  };

  const parseParams = (json: string): Record<string, unknown> | null => {
    try {
      const parsed = json.trim() ? JSON.parse(json) : {};
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null;
    } catch {
      return null;
    }
  };

  const cleanedInstructional = (): {
    markdown: string;
    videos: VideoDraft[];
    documents: DocumentDraft[];
    error: string | null;
  } => {
    const videos: VideoDraft[] = [];
    for (let i = 0; i < form.videos.length; i++) {
      const video = form.videos[i];
      const title = video.title.trim();
      const url = video.url.trim();
      if (!title && !url) continue;
      if (!url || !safeHttpUrl(url)) {
        return {
          markdown: form.markdown,
          videos: [],
          documents: [],
          error: `Video ${i + 1} requires a valid http(s) URL.`,
        };
      }
      videos.push({ title, url });
    }
    const documents: DocumentDraft[] = [];
    for (let i = 0; i < form.documents.length; i++) {
      const doc = form.documents[i];
      const title = doc.title.trim();
      const url = doc.url.trim();
      const instruction = doc.instruction.trim();
      if (!title && !url && !instruction) continue;
      if (!url || !safeHttpUrl(url)) {
        return {
          markdown: form.markdown,
          videos: [],
          documents: [],
          error: `Documentation reference ${i + 1} requires a valid http(s) URL.`,
        };
      }
      documents.push({ title, url, instruction });
    }
    return { markdown: form.markdown, videos, documents, error: null };
  };

  const buildQuizPayload = (): AcademyQuizConfigPayload | null => {
    const score = Number(form.passingScore);
    if (!Number.isFinite(score) || score < 0 || score > 100) {
      setFormError('Passing score must be between 0 and 100.');
      return null;
    }
    if (form.quizQuestions.length === 0) {
      setFormError('Add at least one quiz question.');
      return null;
    }
    const mapped = [];
    for (let i = 0; i < form.quizQuestions.length; i++) {
      const q = form.quizQuestions[i];
      if (!q.prompt.trim()) {
        setFormError(`Question ${i + 1} requires a prompt.`);
        return null;
      }
      if (q.options.length < 2 || q.options.some((o) => !o.label.trim())) {
        setFormError(`Question ${i + 1} requires at least two non-empty answer choices.`);
        return null;
      }
      const correctCount = q.options.filter((o) => o.is_correct).length;
      if (correctCount === 0) {
        setFormError(`Question ${i + 1} must mark at least one correct answer.`);
        return null;
      }
      if (q.question_type !== 'multiple_selection' && correctCount !== 1) {
        setFormError(`Question ${i + 1} requires exactly one correct answer.`);
        return null;
      }
      mapped.push({
        question_type: q.question_type,
        prompt: q.prompt.trim(),
        explanation: q.explanation,
        display_order: i,
        points: Math.max(1, Number(q.points) || 1),
        options: q.options.map((o, oi) => ({
          label: o.label.trim(),
          is_correct: o.is_correct,
          display_order: oi,
        })),
      });
    }
    return { passing_score: score, instructions: form.quizInstructions, questions: mapped };
  };

  const buildPayload = (): {
    payload: AcademyLessonAdminPayload;
    quizPayload?: AcademyQuizConfigPayload;
  } | null => {
    const { title, description, lessonType, requirementType, deadlineMode } = form;
    if (!title.trim()) {
      setFormError('Title is required.');
      return null;
    }
    if (requirementType !== 'optional' && deadlineMode === 'fixed' && !form.deadlineDate) {
      setFormError('Choose a fixed completion date for the selected deadline.');
      return null;
    }
    if (
      requirementType !== 'optional' &&
      deadlineMode === 'relative' &&
      (!Number.isFinite(Number(form.deadlineDays)) || Number(form.deadlineDays) < 1)
    ) {
      setFormError('Enter a relative deadline of at least 1 day.');
      return null;
    }
    if (
      requirementType === 'continuing_education' &&
      form.assignToFutureEnrollees &&
      deadlineMode === 'fixed'
    ) {
      setFormError(
        'A fixed deadline cannot be reused for future enrollees. Choose a relative deadline or no deadline.',
      );
      return null;
    }
    if (form.assignToCurrentEnrollees && !form.isPublished) {
      setFormError(
        'Publish the lesson before assigning it to currently enrolled employees.',
      );
      return null;
    }

    const cleaned = cleanedInstructional();
    if (cleaned.error) {
      setFormError(cleaned.error);
      return null;
    }
    const baseInstructional = {
      markdown: cleaned.markdown,
      videos: cleaned.videos,
      documents: cleaned.documents,
    };

    let content: unknown = baseInstructional;
    let quizPayload: AcademyQuizConfigPayload | undefined;
    if (lessonType === 'video') {
      const primary = cleaned.videos[0];
      content = {
        ...baseInstructional,
        video_url: primary?.url ?? '',
        title: primary?.title || title.trim(),
        supporting_text: cleaned.markdown,
      };
    } else if (lessonType === 'reading') {
      const primary = cleaned.documents[0];
      content = {
        ...baseInstructional,
        document_title: primary?.title || title.trim(),
        document_url: primary?.url ?? '',
        instructions: primary?.instruction ?? '',
      };
    } else if (lessonType === 'quiz') {
      const built = buildQuizPayload();
      if (!built) return null;
      quizPayload = built;
      content = { ...baseInstructional, instructions: form.quizInstructions };
    } else if (lessonType === 'exercise') {
      const builtSteps = [];
      for (let i = 0; i < form.steps.length; i++) {
        const s = form.steps[i];
        if (!s.instruction.trim()) {
          setFormError(`Step ${i + 1} requires an instruction.`);
          return null;
        }
        const params = parseParams(s.paramsJson);
        if (params === null) {
          setFormError(`Step ${i + 1} validation params must be a valid JSON object.`);
          return null;
        }
        builtSteps.push({
          id: s.id || `step_${i + 1}`,
          instruction: s.instruction.trim(),
          expected_actions: s.action ? [s.action] : [],
          validation: { type: s.validationType, params },
          feedback: s.feedback,
          highlight: s.highlight || null,
        });
      }
      content = { ...baseInstructional, scenario: form.scenario, steps: builtSteps };
    } else if (lessonType === 'assessment') {
      const builtOutcomes = [];
      for (let i = 0; i < form.outcomes.length; i++) {
        const o = form.outcomes[i];
        if (!o.description.trim()) {
          setFormError(`Outcome ${i + 1} requires a description.`);
          return null;
        }
        const params = parseParams(o.paramsJson);
        if (params === null) {
          setFormError(`Outcome ${i + 1} validation params must be a valid JSON object.`);
          return null;
        }
        builtOutcomes.push({
          id: o.id || `outcome_${i + 1}`,
          description: o.description.trim(),
          validation: { type: o.validationType, params },
        });
      }
      content = {
        ...baseInstructional,
        scenario: form.scenario,
        required_outcomes: builtOutcomes,
      };
    }

    const effectiveDeadlineMode: DeadlineMode =
      requirementType === 'optional' ? 'none' : deadlineMode;
    const payload: AcademyLessonAdminPayload = {
      unit_id: lesson?.unit_id || unitId || undefined,
      title: title.trim(),
      description,
      lesson_type: lessonType,
      content,
      completion_requirement: form.completionRequirement || COMPLETION_BY_TYPE[lessonType],
      passing_score: lessonType === 'quiz' ? Number(form.passingScore) : null,
      prerequisite_lesson_id: form.prerequisiteId || null,
      requirement_type: requirementType,
      deadline_mode: effectiveDeadlineMode,
      deadline_date: effectiveDeadlineMode === 'fixed' ? form.deadlineDate : null,
      deadline_days:
        effectiveDeadlineMode === 'relative' ? Number(form.deadlineDays) : null,
      assign_to_future_enrollees:
        requirementType === 'continuing_education' ? form.assignToFutureEnrollees : false,
      assign_to_current_enrollees:
        requirementType !== 'optional' ? form.assignToCurrentEnrollees : false,
      is_published: form.isPublished,
      estimated_minutes: form.estimatedMinutes.trim() ? Number(form.estimatedMinutes) : null,
    };
    return { payload, quizPayload };
  };

  const handleSave = async (e: Event) => {
    e.preventDefault();
    setFormError(null);
    setPendingPublish(null);
    const built = buildPayload();
    if (!built) return;
    const publishingNewRequired =
      form.isPublished && !lesson?.is_published && form.requirementType !== 'optional';
    const assigningExisting =
      form.assignToCurrentEnrollees && form.requirementType !== 'optional';
    if (publishingNewRequired || assigningExisting) {
      const impact = lesson ? await getPublishImpact(lesson.id) : null;
      setPendingPublish({ ...built, impact });
      return;
    }
    const ok = await onSave(built.payload, built.quizPayload);
    if (ok) onClose();
  };

  const confirmPublish = async () => {
    if (!pendingPublish) return;
    const ok = await onSave(pendingPublish.payload, pendingPublish.quizPayload);
    if (ok) {
      setPendingPublish(null);
      onClose();
    }
  };

  const activityMeta = ACTIVITY_OPTIONS.find((option) => option.value === form.lessonType);
  const previewInstructional = useMemo(
    () =>
      normalizeInstructional({
        markdown: form.markdown,
        videos: form.videos.filter((video) => safeHttpUrl(video.url)),
        documents: form.documents
          .filter((doc) => safeHttpUrl(doc.url))
          .map((doc) => ({ ...doc, instruction: doc.instruction })),
      }),
    [form.markdown, form.videos, form.documents],
  );

  const legacyActivity = form.lessonType === 'video' || form.lessonType === 'reading';

  return (
    <Modal
      open={open}
      onClose={requestClose}
      title={lesson ? 'Edit Lesson' : 'New Lesson'}
      maxWidth="3xl"
      lockClose={isSaving}
      testId="lesson-modal"
    >
      <form onSubmit={handleSave} class="space-y-6 max-h-[72vh] overflow-y-auto pr-1">
        {formError && (
          <Alert variant="error" role="alert" testId="lesson-form-error">
            {formError}
          </Alert>
        )}

        {/* 1. General information */}
        <section class="space-y-3" data-testid="lesson-section-general">
          <h3 class="text-sm font-bold uppercase tracking-wide text-base-content/60">
            1. General Information
          </h3>
          <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
            <FormField label="Lesson Title" className="md:col-span-2">
              <TextInput
                value={form.title}
                onInput={(e) => update({ title: (e.target as HTMLInputElement).value })}
                disabled={isSaving}
                required
                data-testid="lesson-title-input"
              />
            </FormField>
            <FormField label="Estimated Duration (minutes)" hint="Optional">
              <TextInput
                type="number"
                min={1}
                value={form.estimatedMinutes}
                onInput={(e) => update({ estimatedMinutes: (e.target as HTMLInputElement).value })}
                disabled={isSaving}
                data-testid="lesson-estimated-minutes"
              />
            </FormField>
          </div>
          <FormField label="Description" hint="Short summary shown on the lesson header.">
            <TextArea
              rows={2}
              value={form.description}
              onInput={(e) => update({ description: (e.target as HTMLTextAreaElement).value })}
              disabled={isSaving}
            />
          </FormField>
        </section>

        {/* 2. Instructional content */}
        <section class="space-y-4 p-4 rounded-box bg-base-200" data-testid="lesson-section-instructional">
          <h3 class="text-sm font-bold uppercase tracking-wide text-base-content/60">
            2. Instructional Content
          </h3>
          <p class="text-xs text-base-content/60">
            Combine formatted text, videos and external documentation references in one lesson.
            The completion activity below decides how the employee completes it.
          </p>

          <FormField
            label="Formatted Instructional Text (Markdown)"
            hint="Supports headings, lists, tables, links, images, blockquotes and **bold**."
          >
            <div class="space-y-2">
              <div class="flex flex-wrap gap-1" role="toolbar" aria-label="Markdown formatting">
                <Button variant="ghost" size="xs" outline onClick={() => insertMarkdown('\n## ', '\n', 'Heading')} disabled={isSaving}>H2</Button>
                <Button variant="ghost" size="xs" outline onClick={() => insertMarkdown('**', '**', 'bold text')} disabled={isSaving}>Bold</Button>
                <Button variant="ghost" size="xs" outline onClick={() => insertMarkdown('\n- ', '\n', 'List item')} disabled={isSaving}>List</Button>
                <Button variant="ghost" size="xs" outline onClick={() => insertMarkdown('\n1. ', '\n', 'First item')} disabled={isSaving}>Numbered</Button>
                <Button variant="ghost" size="xs" outline onClick={() => insertMarkdown('\n> ', '\n', 'Callout')} disabled={isSaving}>Quote</Button>
                <Button variant="ghost" size="xs" outline onClick={() => insertMarkdown('[', '](https://)', 'Link text')} disabled={isSaving}>Link</Button>
                <Button variant="ghost" size="xs" outline onClick={() => insertMarkdown('![', '](https://)', 'Image description')} disabled={isSaving}>Image</Button>
                <Button variant="ghost" size="xs" outline onClick={() => insertMarkdown('`', '`', 'code')} disabled={isSaving}>Code</Button>
                <Button
                  variant="ghost"
                  size="xs"
                  outline
                  onClick={() => setShowPreview((value) => !value)}
                  testId="lesson-content-preview-toggle"
                >
                  {showPreview ? 'Hide preview' : 'Preview content'}
                </Button>
              </div>
              <TextArea
                innerRef={markdownRef}
                rows={10}
                value={form.markdown}
                onInput={(e) => update({ markdown: (e.target as HTMLTextAreaElement).value })}
                disabled={isSaving}
                data-testid="lesson-text-content"
                placeholder="Write the instructional material the employee will read..."
              />
            </div>
          </FormField>

          {showPreview && (
            <Card testId="lesson-content-preview">
              <CardBody>
                <div class="flex items-center justify-between gap-2 mb-2">
                  <CardTitle size="sm">Instructional content preview</CardTitle>
                  <Badge variant="ghost" size="xs">
                    Not published · progress untouched
                  </Badge>
                </div>
                <AcademyInstructionalMaterial instructional={previewInstructional} />
                {!previewInstructional.markdown.trim() &&
                  previewInstructional.videos.length === 0 &&
                  previewInstructional.documents.length === 0 && (
                    <p class="text-sm text-base-content/50">
                      Nothing to preview yet — add instructional text, a video or a documentation
                      reference.
                    </p>
                  )}
              </CardBody>
            </Card>
          )}

          <div class="space-y-2">
            <div class="flex items-center justify-between gap-2">
              <span class="text-sm font-semibold">Videos</span>
              <Button
                variant="ghost"
                size="xs"
                outline
                onClick={() => update({ videos: [...form.videos, { title: '', url: '' }] })}
                disabled={isSaving}
                testId="add-video-btn"
              >
                + Add video
              </Button>
            </div>
            {form.videos.length === 0 ? (
              <p class="text-xs text-base-content/50">
                No videos. Add an embed URL (YouTube/Vimeo/Loom iframe) or a direct MP4/WebM link.
              </p>
            ) : (
              form.videos.map((video, index) => (
                <div
                  key={index}
                  class="p-3 rounded-box bg-base-100 border border-base-300 space-y-2"
                  data-testid={`lesson-video-row-${index}`}
                >
                  <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <FormField label={`Video ${index + 1} Title`} className="md:col-span-1">
                      <TextInput
                        value={video.title}
                        onInput={(e) =>
                          update({
                            videos: form.videos.map((item, i) =>
                              i === index ? { ...item, title: (e.target as HTMLInputElement).value } : item,
                            ),
                          })
                        }
                        disabled={isSaving}
                        placeholder="e.g. Overview recording"
                      />
                    </FormField>
                    <FormField label="Video URL" className="md:col-span-2">
                      <div class="flex items-center gap-2">
                        <TextInput
                          value={video.url}
                          onInput={(e) =>
                            update({
                              videos: form.videos.map((item, i) =>
                                i === index ? { ...item, url: (e.target as HTMLInputElement).value } : item,
                              ),
                            })
                          }
                          disabled={isSaving}
                          placeholder="https://..."
                          className="flex-1"
                        />
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={() =>
                            update({ videos: form.videos.filter((_, i) => i !== index) })
                          }
                          disabled={isSaving}
                        >
                          Remove
                        </Button>
                      </div>
                    </FormField>
                  </div>
                </div>
              ))
            )}
          </div>

          <div class="space-y-2">
            <div class="flex items-center justify-between gap-2">
              <span class="text-sm font-semibold">Documentation References</span>
              <Button
                variant="ghost"
                size="xs"
                outline
                onClick={() =>
                  update({
                    documents: [...form.documents, { title: '', url: '', instruction: '' }],
                  })
                }
                disabled={isSaving}
                testId="add-document-btn"
              >
                + Add documentation reference
              </Button>
            </div>
            {form.documents.length === 0 ? (
              <p class="text-xs text-base-content/50">
                No documentation references. Add Confluence page links or other external reading
                with an optional instruction.
              </p>
            ) : (
              form.documents.map((doc, index) => (
                <div
                  key={index}
                  class="p-3 rounded-box bg-base-100 border border-base-300 space-y-2"
                  data-testid={`lesson-document-row-${index}`}
                >
                  <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <FormField label={`Document ${index + 1} Title`}>
                      <TextInput
                        value={doc.title}
                        onInput={(e) =>
                          update({
                            documents: form.documents.map((item, i) =>
                              i === index ? { ...item, title: (e.target as HTMLInputElement).value } : item,
                            ),
                          })
                        }
                        disabled={isSaving}
                        placeholder="e.g. Company policy page"
                      />
                    </FormField>
                    <FormField label="URL">
                      <TextInput
                        value={doc.url}
                        onInput={(e) =>
                          update({
                            documents: form.documents.map((item, i) =>
                              i === index ? { ...item, url: (e.target as HTMLInputElement).value } : item,
                            ),
                          })
                        }
                        disabled={isSaving}
                        placeholder="https://..."
                      />
                    </FormField>
                  </div>
                  <FormField label="Reading Instruction (optional)" hint="What the employee should read or focus on.">
                    <div class="flex items-start gap-2">
                      <TextArea
                        rows={2}
                        value={doc.instruction}
                        onInput={(e) =>
                          update({
                            documents: form.documents.map((item, i) =>
                              i === index
                                ? { ...item, instruction: (e.target as HTMLTextAreaElement).value }
                                : item,
                            ),
                          })
                        }
                        disabled={isSaving}
                        className="flex-1"
                      />
                      <Button
                        variant="ghost"
                        size="xs"
                        onClick={() =>
                          update({ documents: form.documents.filter((_, i) => i !== index) })
                        }
                        disabled={isSaving}
                      >
                        Remove
                      </Button>
                    </div>
                  </FormField>
                </div>
              ))
            )}
          </div>
        </section>

        {/* 3. Completion requirements */}
        <section class="space-y-4 p-4 rounded-box bg-base-200" data-testid="lesson-section-completion">
          <h3 class="text-sm font-bold uppercase tracking-wide text-base-content/60">
            3. Completion Requirements
          </h3>
          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <FormField
              label="Completion Activity"
              hint={activityMeta?.description}
            >
              <SelectInput
                value={form.lessonType}
                onChange={(e) =>
                  changeActivity((e.target as HTMLSelectElement).value as AcademyLessonType)
                }
                disabled={isSaving}
                data-testid="lesson-activity-select"
              >
                <optgroup label="Completion activity">
                  {ACTIVITY_OPTIONS.filter((option) => !option.legacy).map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Legacy lesson types (manual completion)">
                  {ACTIVITY_OPTIONS.filter((option) => option.legacy).map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </optgroup>
              </SelectInput>
            </FormField>
            {form.lessonType === 'quiz' && (
              <FormField label="Passing Score (%)">
                <TextInput
                  type="number"
                  min={0}
                  max={100}
                  value={form.passingScore}
                  onInput={(e) => update({ passingScore: (e.target as HTMLInputElement).value })}
                  disabled={isSaving}
                  data-testid="lesson-passing-score"
                />
              </FormField>
            )}
          </div>
          {legacyActivity && (
            <p class="text-xs text-base-content/60">
              {form.lessonType === 'video'
                ? 'The first entry in Videos is used as the primary video. Supporting text uses the instructional Markdown above.'
                : 'The first entry in Documentation References is used as the primary required reading. Reading instructions come from its instruction field.'}
            </p>
          )}
          {form.lessonType === 'text' && (
            <p class="text-xs text-base-content/60">
              Employees record completion manually after reviewing the instructional material. No
              quiz or practical assessment is required.
            </p>
          )}

          {form.lessonType === 'quiz' && (
            <div class="space-y-3" data-testid="lesson-quiz-config">
              <FormField label="Quiz Instructions">
                <TextArea
                  rows={2}
                  value={form.quizInstructions}
                  onInput={(e) =>
                    update({ quizInstructions: (e.target as HTMLTextAreaElement).value })
                  }
                  disabled={isSaving}
                />
              </FormField>
              {form.quizQuestions.map((q, qi) => (
                <div key={qi} class="p-3 rounded-box bg-base-100 border border-base-300">
                  <div class="flex items-center justify-between gap-2">
                    <div class="font-semibold">Question {qi + 1}</div>
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={() =>
                        update({
                          quizQuestions: form.quizQuestions.filter((_, idx) => idx !== qi),
                        })
                      }
                      disabled={isSaving}
                    >
                      Remove
                    </Button>
                  </div>
                  <div class="grid grid-cols-1 md:grid-cols-3 gap-3 mt-2">
                    <FormField label="Type">
                      <SelectInput
                        value={q.question_type}
                        onChange={(e) =>
                          update({
                            quizQuestions: form.quizQuestions.map((item, idx) =>
                              idx === qi
                                ? {
                                    ...item,
                                    question_type: (e.target as HTMLSelectElement)
                                      .value as QuizQuestionDraft['question_type'],
                                  }
                                : item,
                            ),
                          })
                        }
                        disabled={isSaving}
                      >
                        <option value="multiple_choice">Multiple Choice</option>
                        <option value="multiple_selection">Multiple Selection</option>
                        <option value="true_false">True / False</option>
                      </SelectInput>
                    </FormField>
                    <FormField label="Points">
                      <TextInput
                        type="number"
                        min={1}
                        value={String(q.points)}
                        onInput={(e) =>
                          update({
                            quizQuestions: form.quizQuestions.map((item, idx) =>
                              idx === qi
                                ? {
                                    ...item,
                                    points: Number((e.target as HTMLInputElement).value) || 1,
                                  }
                                : item,
                            ),
                          })
                        }
                        disabled={isSaving}
                      />
                    </FormField>
                  </div>
                  <FormField label="Prompt" className="mt-2">
                    <TextArea
                      rows={2}
                      value={q.prompt}
                      onInput={(e) =>
                        update({
                          quizQuestions: form.quizQuestions.map((item, idx) =>
                            idx === qi
                              ? { ...item, prompt: (e.target as HTMLTextAreaElement).value }
                              : item,
                          ),
                        })
                      }
                      disabled={isSaving}
                    />
                  </FormField>
                  <FormField label="Explanation (shown after submission)" className="mt-2">
                    <TextInput
                      value={q.explanation}
                      onInput={(e) =>
                        update({
                          quizQuestions: form.quizQuestions.map((item, idx) =>
                            idx === qi
                              ? { ...item, explanation: (e.target as HTMLInputElement).value }
                              : item,
                          ),
                        })
                      }
                      disabled={isSaving}
                    />
                  </FormField>
                  <div class="mt-3">
                    <div class="text-sm font-semibold mb-1">Answer Choices</div>
                    {q.options.map((opt, oi) => (
                      <div key={oi} class="flex flex-wrap items-center gap-2 mb-2">
                        <TextInput
                          value={opt.label}
                          placeholder={`Choice ${oi + 1}`}
                          onInput={(e) =>
                            update({
                              quizQuestions: form.quizQuestions.map((item, idx) =>
                                idx === qi
                                  ? {
                                      ...item,
                                      options: item.options.map((o, j) =>
                                        j === oi
                                          ? { ...o, label: (e.target as HTMLInputElement).value }
                                          : o,
                                      ),
                                    }
                                  : item,
                              ),
                            })
                          }
                          disabled={isSaving}
                          className="max-w-md"
                        />
                        <label class="flex items-center gap-1 text-sm">
                          <input
                            type="checkbox"
                            checked={opt.is_correct}
                            onChange={(e) =>
                              update({
                                quizQuestions: form.quizQuestions.map((item, idx) =>
                                  idx === qi
                                    ? {
                                        ...item,
                                        options: item.options.map((o, j) =>
                                          j === oi
                                            ? {
                                                ...o,
                                                is_correct: (e.target as HTMLInputElement).checked,
                                              }
                                            : o,
                                        ),
                                      }
                                    : item,
                                ),
                              })
                            }
                            disabled={isSaving}
                          />
                          Correct
                        </label>
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={() =>
                            update({
                              quizQuestions: form.quizQuestions.map((item, idx) =>
                                idx === qi
                                  ? { ...item, options: item.options.filter((_, j) => j !== oi) }
                                  : item,
                              ),
                            })
                          }
                          disabled={isSaving}
                        >
                          Remove
                        </Button>
                      </div>
                    ))}
                    <Button
                      variant="ghost"
                      size="xs"
                      outline
                      onClick={() =>
                        update({
                          quizQuestions: form.quizQuestions.map((item, idx) =>
                            idx === qi
                              ? {
                                  ...item,
                                  options: [...item.options, { label: '', is_correct: false }],
                                }
                              : item,
                          ),
                        })
                      }
                      disabled={isSaving}
                    >
                      + Add Choice
                    </Button>
                  </div>
                </div>
              ))}
              <Button
                variant="ghost"
                outline
                size="sm"
                onClick={() =>
                  update({
                    quizQuestions: [
                      ...form.quizQuestions,
                      {
                        question_type: 'multiple_choice',
                        prompt: '',
                        explanation: '',
                        points: 1,
                        options: [
                          { label: '', is_correct: true },
                          { label: '', is_correct: false },
                        ],
                      },
                    ],
                  })
                }
                disabled={isSaving}
              >
                + Add Question
              </Button>
            </div>
          )}

          {form.lessonType === 'exercise' && (
            <div class="space-y-3" data-testid="lesson-exercise-config">
              <FormField label="Exercise Scenario">
                <TextArea
                  rows={2}
                  value={form.scenario}
                  onInput={(e) => update({ scenario: (e.target as HTMLTextAreaElement).value })}
                  disabled={isSaving}
                />
              </FormField>
              {form.steps.map((step, si) => (
                <div key={si} class="p-3 rounded-box bg-base-100 border border-base-300">
                  <div class="flex items-center justify-between">
                    <div class="font-semibold">Step {si + 1}</div>
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={() =>
                        update({ steps: form.steps.filter((_, idx) => idx !== si) })
                      }
                      disabled={isSaving}
                    >
                      Remove
                    </Button>
                  </div>
                  <FormField label="Instruction" className="mt-2">
                    <TextArea
                      rows={2}
                      value={step.instruction}
                      onInput={(e) =>
                        update({
                          steps: form.steps.map((item, idx) =>
                            idx === si
                              ? { ...item, instruction: (e.target as HTMLTextAreaElement).value }
                              : item,
                          ),
                        })
                      }
                      disabled={isSaving}
                    />
                  </FormField>
                  <div class="grid grid-cols-1 md:grid-cols-2 gap-3 mt-2">
                    <FormField label="Expected Action">
                      <SelectInput
                        value={step.action}
                        onChange={(e) =>
                          update({
                            steps: form.steps.map((item, idx) =>
                              idx === si
                                ? {
                                    ...item,
                                    action: (e.target as HTMLSelectElement).value,
                                  }
                                : item,
                            ),
                          })
                        }
                        disabled={isSaving}
                      >
                        <option value="">None</option>
                        {actionOptions.map((key) => (
                          <option key={key} value={key}>{key}</option>
                        ))}
                      </SelectInput>
                    </FormField>
                    <FormField label="Outcome Validator">
                      <SelectInput
                        value={step.validationType}
                        onChange={(e) =>
                          update({
                            steps: form.steps.map((item, idx) =>
                              idx === si
                                ? {
                                    ...item,
                                    validationType: (e.target as HTMLSelectElement).value,
                                  }
                                : item,
                            ),
                          })
                        }
                        disabled={isSaving}
                      >
                        {validatorOptions.map((type) => (
                          <option key={type} value={type}>{type}</option>
                        ))}
                      </SelectInput>
                    </FormField>
                  </div>
                  <FormField label="Validation Params (JSON)" className="mt-2">
                    <TextArea
                      rows={3}
                      value={step.paramsJson}
                      onInput={(e) =>
                        update({
                          steps: form.steps.map((item, idx) =>
                            idx === si
                              ? { ...item, paramsJson: (e.target as HTMLTextAreaElement).value }
                              : item,
                          ),
                        })
                      }
                      disabled={isSaving}
                    />
                  </FormField>
                  <div class="grid grid-cols-1 md:grid-cols-2 gap-3 mt-2">
                    <FormField label="Corrective Feedback">
                      <TextInput
                        value={step.feedback}
                        onInput={(e) =>
                          update({
                            steps: form.steps.map((item, idx) =>
                              idx === si
                                ? { ...item, feedback: (e.target as HTMLInputElement).value }
                                : item,
                            ),
                          })
                        }
                        disabled={isSaving}
                      />
                    </FormField>
                    <FormField label="Highlight Target">
                      <TextInput
                        value={step.highlight}
                        onInput={(e) =>
                          update({
                            steps: form.steps.map((item, idx) =>
                              idx === si
                                ? { ...item, highlight: (e.target as HTMLInputElement).value }
                                : item,
                            ),
                          })
                        }
                        disabled={isSaving}
                      />
                    </FormField>
                  </div>
                </div>
              ))}
              <Button
                variant="ghost"
                outline
                size="sm"
                onClick={() =>
                  update({
                    steps: [
                      ...form.steps,
                      {
                        id: `step_${form.steps.length + 1}`,
                        instruction: '',
                        action: actionOptions[0] || '',
                        validationType: validatorOptions[0] || 'action_performed',
                        paramsJson: '{}',
                        feedback: '',
                        highlight: '',
                      },
                    ],
                  })
                }
                disabled={isSaving}
              >
                + Add Step
              </Button>
            </div>
          )}

          {form.lessonType === 'assessment' && (
            <div class="space-y-3" data-testid="lesson-assessment-config">
              <FormField label="Assessment Scenario">
                <TextArea
                  rows={3}
                  value={form.scenario}
                  onInput={(e) => update({ scenario: (e.target as HTMLTextAreaElement).value })}
                  disabled={isSaving}
                />
              </FormField>
              {form.outcomes.map((outcome, oi) => (
                <div key={oi} class="p-3 rounded-box bg-base-100 border border-base-300">
                  <div class="flex items-center justify-between">
                    <div class="font-semibold">Outcome {oi + 1}</div>
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={() =>
                        update({ outcomes: form.outcomes.filter((_, idx) => idx !== oi) })
                      }
                      disabled={isSaving}
                    >
                      Remove
                    </Button>
                  </div>
                  <FormField label="Description" className="mt-2">
                    <TextArea
                      rows={2}
                      value={outcome.description}
                      onInput={(e) =>
                        update({
                          outcomes: form.outcomes.map((item, idx) =>
                            idx === oi
                              ? {
                                  ...item,
                                  description: (e.target as HTMLTextAreaElement).value,
                                }
                              : item,
                          ),
                        })
                      }
                      disabled={isSaving}
                    />
                  </FormField>
                  <FormField label="Outcome Validator" className="mt-2">
                    <SelectInput
                      value={outcome.validationType}
                      onChange={(e) =>
                        update({
                          outcomes: form.outcomes.map((item, idx) =>
                            idx === oi
                              ? {
                                  ...item,
                                  validationType: (e.target as HTMLSelectElement).value,
                                }
                              : item,
                          ),
                        })
                      }
                      disabled={isSaving}
                    >
                      {validatorOptions.map((type) => (
                        <option key={type} value={type}>{type}</option>
                      ))}
                    </SelectInput>
                  </FormField>
                  <FormField label="Validation Params (JSON)" className="mt-2">
                    <TextArea
                      rows={3}
                      value={outcome.paramsJson}
                      onInput={(e) =>
                        update({
                          outcomes: form.outcomes.map((item, idx) =>
                            idx === oi
                              ? {
                                  ...item,
                                  paramsJson: (e.target as HTMLTextAreaElement).value,
                                }
                              : item,
                          ),
                        })
                      }
                      disabled={isSaving}
                    />
                  </FormField>
                </div>
              ))}
              <Button
                variant="ghost"
                outline
                size="sm"
                onClick={() =>
                  update({
                    outcomes: [
                      ...form.outcomes,
                      {
                        id: `outcome_${form.outcomes.length + 1}`,
                        description: '',
                        validationType: validatorOptions[0] || 'action_performed',
                        paramsJson: '{}',
                      },
                    ],
                  })
                }
                disabled={isSaving}
              >
                + Add Outcome
              </Button>
            </div>
          )}

          <FormField
            label="Prerequisite Lesson"
            hint="Optional explicit prerequisite. Only qualification lessons are sequentially locked by display order; optional or continuing education lessons never block qualification."
          >
            <SelectInput
              value={form.prerequisiteId}
              onChange={(e) =>
                update({ prerequisiteId: (e.target as HTMLSelectElement).value })
              }
              disabled={isSaving}
              data-testid="lesson-prerequisite-select"
            >
              <option value="">None</option>
              {programLessons
                .filter(
                  (l) =>
                    l.id !== lesson?.id &&
                    l.lesson_type !== 'exercise' &&
                    l.lesson_type !== 'assessment',
                )
                .map((l) => (
                  <option key={l.id} value={l.id}>{l.title}</option>
                ))}
            </SelectInput>
          </FormField>
        </section>

        {/* 4. Publishing & assignment */}
        <section class="space-y-4 p-4 rounded-box bg-base-200" data-testid="lesson-requirement-section">
          <h3 class="text-sm font-bold uppercase tracking-wide text-base-content/60">
            4. Publishing & Assignment
          </h3>
          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <FormField
              label="Requirement Type"
              hint={REQUIREMENT_TYPE_DESCRIPTIONS[form.requirementType]}
            >
              <SelectInput
                value={form.requirementType}
                onChange={(e) => {
                  const next = (e.target as HTMLSelectElement).value as RequirementType;
                  update(
                    next === 'optional'
                      ? {
                          requirementType: next,
                          deadlineMode: 'none',
                          deadlineDate: '',
                          deadlineDays: '',
                          assignToFutureEnrollees: false,
                          assignToCurrentEnrollees: false,
                        }
                      : { requirementType: next },
                  );
                }}
                disabled={isSaving}
                data-testid="lesson-requirement-type"
              >
                {(Object.keys(REQUIREMENT_TYPE_LABELS) as RequirementType[]).map((type) => (
                  <option key={type} value={type}>
                    {REQUIREMENT_TYPE_LABELS[type]}
                  </option>
                ))}
              </SelectInput>
            </FormField>
            <div class="flex flex-col justify-end">
              <Toggle
                label="Published"
                checked={form.isPublished}
                onChange={(value) => {
                  if (!value) update({ isPublished: value, assignToCurrentEnrollees: false });
                  else update({ isPublished: value });
                }}
                disabled={isSaving}
                size="sm"
                testId="lesson-published-toggle"
              />
            </div>
          </div>

          {form.requirementType === 'qualification' && (
            <div class="space-y-2 p-3 rounded-box bg-base-100 border border-base-300">
              <p class="text-xs text-base-content/70">
                Qualification lessons are required for future employee onboarding and for any
                employee who has not yet qualified. Already-qualified employees keep their
                qualification; optionally assign this lesson to them as continuing education
                with its own deadline.
              </p>
              <Toggle
                label="Assign to currently qualified employees as continuing education"
                checked={form.assignToCurrentEnrollees}
                onChange={(value) => update({ assignToCurrentEnrollees: value })}
                disabled={isSaving}
                size="sm"
                testId="assign-current-enrollees-toggle"
              />
              {(form.assignToCurrentEnrollees || form.deadlineMode !== 'none') && (
                <DeadlineFields
                  mode={form.deadlineMode}
                  onModeChange={(mode) => update({ deadlineMode: mode })}
                  date={form.deadlineDate}
                  onDateChange={(deadlineDate) => update({ deadlineDate })}
                  days={form.deadlineDays}
                  onDaysChange={(deadlineDays) => update({ deadlineDays })}
                  disabled={isSaving}
                  testPrefix="lesson-deadline"
                  hint="Deadline for the continuing education obligation created for already-qualified employees."
                />
              )}
            </div>
          )}

          {form.requirementType === 'continuing_education' && (
            <div class="space-y-2 p-3 rounded-box bg-base-100 border border-base-300">
              <p class="text-xs text-base-content/70">
                Continuing education is mandatory but never blocks production access. Assign now
                to currently enrolled employees, to future enrollees, or both. A fixed date cannot
                be reused for future enrollees — use a relative deadline (days after assignment)
                or no deadline for future enrollees.
              </p>
              <DeadlineFields
                mode={form.deadlineMode}
                onModeChange={(mode) => update({ deadlineMode: mode })}
                date={form.deadlineDate}
                onDateChange={(deadlineDate) => update({ deadlineDate })}
                days={form.deadlineDays}
                onDaysChange={(deadlineDays) => update({ deadlineDays })}
                disabled={isSaving}
                testPrefix="lesson-deadline"
              />
              <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                <Toggle
                  label="Assign to currently enrolled employees now"
                  checked={form.assignToCurrentEnrollees}
                  onChange={(value) => update({ assignToCurrentEnrollees: value })}
                  disabled={isSaving}
                  size="sm"
                  testId="assign-current-enrollees-toggle"
                />
                <Toggle
                  label="Assign to future enrollees"
                  checked={form.assignToFutureEnrollees}
                  onChange={(value) => update({ assignToFutureEnrollees: value })}
                  disabled={isSaving}
                  size="sm"
                  testId="assign-future-enrollees-toggle"
                />
              </div>
              {form.assignToFutureEnrollees && form.deadlineMode === 'fixed' && (
                <Alert variant="warning" role="status">
                  Fixed deadlines cannot be applied to future enrollees. Choose a relative
                  deadline or no deadline before saving.
                </Alert>
              )}
            </div>
          )}

          {form.requirementType === 'optional' && (
            <p class="text-xs text-base-content/60">
              Optional lessons never affect qualification, compliance, overdue status, or required
              training progress.
            </p>
          )}
        </section>

        {pendingPublish && (
          <div class="p-3 rounded-box border border-warning space-y-3" data-testid="publish-confirm-panel">
            <div class="font-semibold text-sm">Confirm Publishing New Required Content</div>
            <PublishImpactNotice
              requirementType={form.requirementType}
              impact={pendingPublish.impact}
              assigningToCurrent={form.assignToCurrentEnrollees}
            />
            <div class="flex flex-wrap gap-2">
              <Button
                variant="ghost"
                onClick={() => setPendingPublish(null)}
                disabled={isSaving}
                testId="cancel-publish-btn"
              >
                Back to Editing
              </Button>
              <Button
                onClick={() => void confirmPublish()}
                loading={isSaving}
                disabled={isSaving}
                testId="confirm-publish-lesson-btn"
              >
                Confirm & Publish
              </Button>
            </div>
          </div>
        )}

        {discardPrompt && (
          <Alert variant="warning" role="alert" testId="discard-changes-warning">
            You have unsaved changes. Discard them and close the editor?
            <div class="mt-2 flex flex-wrap gap-2">
              <Button
                size="xs"
                variant="ghost"
                outline
                onClick={() => setDiscardPrompt(false)}
                disabled={isSaving}
                testId="keep-editing-btn"
              >
                Keep editing
              </Button>
              <Button
                size="xs"
                variant="warning"
                onClick={() => {
                  setDiscardPrompt(false);
                  onClose();
                }}
                disabled={isSaving}
                testId="discard-changes-btn"
              >
                Discard changes
              </Button>
            </div>
          </Alert>
        )}

        {!pendingPublish && (
          <div class="modal-action sticky bottom-0 bg-base-100 pt-2">
            <Button variant="ghost" onClick={requestClose} disabled={isSaving}>
              Cancel
            </Button>
            <Button type="submit" loading={isSaving} testId="save-lesson-btn">
              {lesson ? 'Save Lesson' : 'Create Lesson'}
            </Button>
          </div>
        )}
      </form>
    </Modal>
  );
}
