/**
 * frontend/src/components/presenters/TrainingAdminPresenter.tsx
 *
 * Academy administration UI exposed inside /training for administrators:
 * curriculum authoring (programs -> units -> lessons), publishing/archiving/
 * reordering, quiz configuration, practical-exercise/assessment configuration
 * from the supported action/outcome catalog, employee program assignment,
 * retraining, and reviewing individual training/quiz/assessment results.
 */

import { useEffect, useState } from 'preact/hooks';
import { Link } from 'wouter-preact';
import type {
  AcademyActionCatalog,
  AcademyAdminLesson,
  AcademyAdminProgram,
  AcademyAdminQuizQuestion,
  AcademyAdminUnit,
  AcademyEmployeeDetail,
  AcademyEmployeeTrainingRow,
  AcademyLessonType,
} from '../../lib/academy';
import { LESSON_TYPE_LABELS } from '../../lib/academy';
import type { AcademyLessonAdminPayload, AcademyQuizConfigPayload } from '../../api/client';
import type { UseAcademyAdminResult } from '../../hooks/useAcademyAdmin';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardTitle,
  DataTable,
  EmptyState,
  FormField,
  Modal,
  PageHeader,
  SelectInput,
  TableEmptyRow,
  TextArea,
  TextInput,
  Toggle,
} from '../ui';

function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function moveItem<T>(items: T[], index: number, direction: -1 | 1): T[] {
  const target = index + direction;
  if (target < 0 || target >= items.length) return items;
  const copy = [...items];
  const [item] = copy.splice(index, 1);
  copy.splice(target, 0, item);
  return copy;
}

function statusVariant(published: boolean, archived: boolean): 'success' | 'warning' | 'ghost' {
  if (archived) return 'ghost';
  return published ? 'success' : 'warning';
}

// ── Program / Unit modals ────────────────────────────────────────────────

function ProgramModal({
  open,
  program,
  isSaving,
  onClose,
  onSave,
}: {
  open: boolean;
  program: AcademyAdminProgram | null;
  isSaving: boolean;
  onClose: () => void;
  onSave: (payload: { title: string; description: string }) => Promise<boolean>;
}) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setTitle(program?.title ?? '');
    setDescription(program?.description ?? '');
    setError(null);
  }, [open, program?.id]);
  const handleSave = async (e: Event) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Title is required.');
      return;
    }
    const ok = await onSave({ title: title.trim(), description });
    if (ok) onClose();
  };
  return (
    <Modal open={open} onClose={onClose} title={program ? 'Edit Program' : 'New Program'} lockClose={isSaving}>
      <form onSubmit={handleSave}>
        {error && <Alert variant="error" className="mb-3">{error}</Alert>}
        <FormField label="Title">
          <TextInput value={title} onInput={(e) => setTitle((e.target as HTMLInputElement).value)} disabled={isSaving} required />
        </FormField>
        <FormField label="Description" className="mt-4">
          <TextArea rows={3} value={description} onInput={(e) => setDescription((e.target as HTMLTextAreaElement).value)} disabled={isSaving} />
        </FormField>
        <div class="modal-action">
          <Button variant="ghost" onClick={onClose} disabled={isSaving}>Cancel</Button>
          <Button type="submit" loading={isSaving} testId="save-program-btn">
            {program ? 'Save Program' : 'Create Program'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function UnitModal({
  open,
  unit,
  isSaving,
  onClose,
  onSave,
}: {
  open: boolean;
  unit: AcademyAdminUnit | null;
  isSaving: boolean;
  onClose: () => void;
  onSave: (payload: { title: string; description: string }) => Promise<boolean>;
}) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setTitle(unit?.title ?? '');
    setDescription(unit?.description ?? '');
    setError(null);
  }, [open, unit?.id]);
  const handleSave = async (e: Event) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Title is required.');
      return;
    }
    const ok = await onSave({ title: title.trim(), description });
    if (ok) onClose();
  };
  return (
    <Modal open={open} onClose={onClose} title={unit ? 'Edit Unit' : 'New Unit'} lockClose={isSaving}>
      <form onSubmit={handleSave}>
        {error && <Alert variant="error" className="mb-3">{error}</Alert>}
        <FormField label="Title">
          <TextInput value={title} onInput={(e) => setTitle((e.target as HTMLInputElement).value)} disabled={isSaving} required />
        </FormField>
        <FormField label="Description" className="mt-4">
          <TextArea rows={3} value={description} onInput={(e) => setDescription((e.target as HTMLTextAreaElement).value)} disabled={isSaving} />
        </FormField>
        <div class="modal-action">
          <Button variant="ghost" onClick={onClose} disabled={isSaving}>Cancel</Button>
          <Button type="submit" loading={isSaving} testId="save-unit-btn">
            {unit ? 'Save Unit' : 'Create Unit'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

// ── Lesson modal with per-type editors ───────────────────────────────────

interface QuizQuestionDraft {
  question_type: 'multiple_choice' | 'multiple_selection' | 'true_false';
  prompt: string;
  explanation: string;
  points: number;
  options: Array<{ label: string; is_correct: boolean }>;
}

interface ExerciseStepDraft {
  id: string;
  instruction: string;
  action: string;
  validationType: string;
  paramsJson: string;
  feedback: string;
  highlight: string;
}

interface AssessmentOutcomeDraft {
  id: string;
  description: string;
  validationType: string;
  paramsJson: string;
}

const COMPLETION_REQUIREMENTS = [
  'acknowledge',
  'view',
  'pass_quiz',
  'complete_exercise',
  'pass_assessment',
];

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

function LessonModal({
  open,
  unitId,
  program,
  lesson,
  catalog,
  isSaving,
  onClose,
  onSave,
}: {
  open: boolean;
  unitId: string | null;
  program: AcademyAdminProgram | null;
  lesson: AcademyAdminLesson | null;
  catalog: AcademyActionCatalog | null;
  isSaving: boolean;
  onClose: () => void;
  onSave: (payload: AcademyLessonAdminPayload, quiz?: AcademyQuizConfigPayload) => Promise<boolean>;
}) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [lessonType, setLessonType] = useState<AcademyLessonType>('text');
  const [completionRequirement, setCompletionRequirement] = useState('acknowledge');
  const [passingScore, setPassingScore] = useState('80');
  const [estimatedMinutes, setEstimatedMinutes] = useState('');
  const [isRequired, setIsRequired] = useState(true);
  const [isPublished, setIsPublished] = useState(false);
  const [prerequisiteId, setPrerequisiteId] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // text
  const [textContent, setTextContent] = useState('');
  // video
  const [videoUrl, setVideoUrl] = useState('');
  const [videoTitle, setVideoTitle] = useState('');
  const [videoSupporting, setVideoSupporting] = useState('');
  // reading
  const [docTitle, setDocTitle] = useState('');
  const [docUrl, setDocUrl] = useState('');
  const [readingInstructions, setReadingInstructions] = useState('');
  // quiz
  const [quizInstructions, setQuizInstructions] = useState('');
  const [quizQuestions, setQuizQuestions] = useState<QuizQuestionDraft[]>(draftFromQuestions(undefined));
  // exercise / assessment
  const [scenario, setScenario] = useState('');
  const [steps, setSteps] = useState<ExerciseStepDraft[]>([]);
  const [outcomes, setOutcomes] = useState<AssessmentOutcomeDraft[]>([]);

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    setTitle(lesson?.title ?? '');
    setDescription(lesson?.description ?? '');
    const type = (lesson?.lesson_type ?? 'text') as AcademyLessonType;
    setLessonType(type);
    setCompletionRequirement(lesson?.completion_requirement ?? 'acknowledge');
    setPassingScore(String(lesson?.passing_score ?? 80));
    setEstimatedMinutes(lesson?.estimated_minutes ? String(lesson.estimated_minutes) : '');
    setIsRequired(lesson?.is_required ?? true);
    setIsPublished(lesson?.is_published ?? false);
    setPrerequisiteId(lesson?.prerequisite_lesson_id ?? '');
    const content = lesson?.content;
    setTextContent(type === 'text' && typeof content === 'string' ? content : '');
    const cfg = asObject(content);
    setVideoUrl(typeof cfg.video_url === 'string' ? cfg.video_url : '');
    setVideoTitle(typeof cfg.title === 'string' ? cfg.title : '');
    setVideoSupporting(typeof cfg.supporting_text === 'string' ? cfg.supporting_text : '');
    setDocTitle(typeof cfg.document_title === 'string' ? cfg.document_title : '');
    setDocUrl(typeof cfg.document_url === 'string' ? cfg.document_url : '');
    setReadingInstructions(typeof cfg.instructions === 'string' ? cfg.instructions : '');
    setQuizInstructions(typeof cfg.instructions === 'string' ? cfg.instructions : '');
    setQuizQuestions(draftFromQuestions(lesson?.quiz_questions));
    setScenario(typeof cfg.scenario === 'string' ? cfg.scenario : '');
    const rawSteps = Array.isArray(cfg.steps) ? (cfg.steps as Array<Record<string, unknown>>) : [];
    setSteps(
      rawSteps.map((step, index) => {
        const validation = asObject(step.validation);
        const expectedActions = Array.isArray(step.expected_actions) ? (step.expected_actions as string[]) : [];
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
    );
    const rawOutcomes = Array.isArray(cfg.required_outcomes)
      ? (cfg.required_outcomes as Array<Record<string, unknown>>)
      : [];
    setOutcomes(
      rawOutcomes.map((outcome, index) => {
        const validation = asObject(outcome.validation);
        return {
          id: typeof outcome.id === 'string' ? outcome.id : `outcome_${index + 1}`,
          description: typeof outcome.description === 'string' ? outcome.description : '',
          validationType: typeof validation.type === 'string' ? validation.type : 'action_performed',
          paramsJson: JSON.stringify(validation.params ?? {}, null, 2),
        };
      }),
    );
  }, [open, lesson?.id]);

  const actionOptions = catalog?.actions.map((a) => a.key) ?? DEFAULT_ACTION_FALLBACKS;
  const validatorOptions = catalog?.outcome_validators.map((v) => v.type) ?? DEFAULT_VALIDATOR_FALLBACKS;

  const programLessons: AcademyAdminLesson[] = (program?.units ?? []).flatMap((u) => u.lessons || []);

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

  const buildQuizPayload = (): AcademyQuizConfigPayload | null => {
    const score = Number(passingScore);
    if (!Number.isFinite(score) || score < 0 || score > 100) {
      setFormError('Passing score must be between 0 and 100.');
      return null;
    }
    if (quizQuestions.length === 0) {
      setFormError('Add at least one quiz question.');
      return null;
    }
    const mapped = [];
    for (let i = 0; i < quizQuestions.length; i++) {
      const q = quizQuestions[i];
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
    return { passing_score: score, instructions: quizInstructions, questions: mapped };
  };

  const handleSave = async (e: Event) => {
    e.preventDefault();
    setFormError(null);
    if (!title.trim()) {
      setFormError('Title is required.');
      return;
    }
    let content: unknown = textContent;
    let quizPayload: AcademyQuizConfigPayload | undefined;
    if (lessonType === 'video') {
      content = { video_url: videoUrl.trim(), title: videoTitle.trim(), supporting_text: videoSupporting };
    } else if (lessonType === 'reading') {
      content = {
        document_title: docTitle.trim(),
        document_url: docUrl.trim(),
        instructions: readingInstructions,
      };
    } else if (lessonType === 'quiz') {
      const built = buildQuizPayload();
      if (!built) return;
      quizPayload = built;
      content = { instructions: quizInstructions };
    } else if (lessonType === 'exercise') {
      const builtSteps = [];
      for (let i = 0; i < steps.length; i++) {
        const s = steps[i];
        if (!s.instruction.trim()) {
          setFormError(`Step ${i + 1} requires an instruction.`);
          return;
        }
        const params = parseParams(s.paramsJson);
        if (params === null) {
          setFormError(`Step ${i + 1} validation params must be a valid JSON object.`);
          return;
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
      content = { scenario, steps: builtSteps };
    } else if (lessonType === 'assessment') {
      const builtOutcomes = [];
      for (let i = 0; i < outcomes.length; i++) {
        const o = outcomes[i];
        if (!o.description.trim()) {
          setFormError(`Outcome ${i + 1} requires a description.`);
          return;
        }
        const params = parseParams(o.paramsJson);
        if (params === null) {
          setFormError(`Outcome ${i + 1} validation params must be a valid JSON object.`);
          return;
        }
        builtOutcomes.push({
          id: o.id || `outcome_${i + 1}`,
          description: o.description.trim(),
          validation: { type: o.validationType, params },
        });
      }
      content = { scenario, required_outcomes: builtOutcomes };
    }

    const payload: AcademyLessonAdminPayload = {
      unit_id: lesson?.unit_id || unitId || undefined,
      title: title.trim(),
      description,
      lesson_type: lessonType,
      content,
      completion_requirement: completionRequirement,
      passing_score: lessonType === 'quiz' ? Number(passingScore) : null,
      prerequisite_lesson_id: prerequisiteId || null,
      is_required: isRequired,
      is_published: isPublished,
      estimated_minutes: estimatedMinutes.trim() ? Number(estimatedMinutes) : null,
    };
    const ok = await onSave(payload, quizPayload);
    if (ok) onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={lesson ? 'Edit Lesson' : 'New Lesson'}
      maxWidth="3xl"
      lockClose={isSaving}
      testId="lesson-modal"
    >
      <form onSubmit={handleSave} class="space-y-4 max-h-[70vh] overflow-y-auto pr-1">
        {formError && <Alert variant="error" role="alert">{formError}</Alert>}
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <FormField label="Title">
            <TextInput value={title} onInput={(e) => setTitle((e.target as HTMLInputElement).value)} disabled={isSaving} required />
          </FormField>
          <FormField label="Lesson Type">
            <SelectInput
              value={lessonType}
              onChange={(e) => {
                const next = (e.target as HTMLSelectElement).value as AcademyLessonType;
                setLessonType(next);
                const defaults: Record<AcademyLessonType, string> = {
                  text: 'acknowledge',
                  video: 'view',
                  reading: 'acknowledge',
                  quiz: 'pass_quiz',
                  exercise: 'complete_exercise',
                  assessment: 'pass_assessment',
                };
                setCompletionRequirement(defaults[next]);
              }}
              disabled={isSaving}
            >
              {(catalog?.lesson_types ?? Object.keys(LESSON_TYPE_LABELS)).map((type) => (
                <option key={type} value={type}>
                  {LESSON_TYPE_LABELS[type as AcademyLessonType] ?? type}
                </option>
              ))}
            </SelectInput>
          </FormField>
        </div>
        <FormField label="Description">
          <TextArea rows={2} value={description} onInput={(e) => setDescription((e.target as HTMLTextAreaElement).value)} disabled={isSaving} />
        </FormField>

        <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
          <FormField label="Completion Requirement">
            <SelectInput
              value={completionRequirement}
              onChange={(e) => setCompletionRequirement((e.target as HTMLSelectElement).value)}
              disabled={isSaving}
            >
              {COMPLETION_REQUIREMENTS.map((req) => (
                <option key={req} value={req}>{req}</option>
              ))}
            </SelectInput>
          </FormField>
          {lessonType === 'quiz' && (
            <FormField label="Passing Score (%)">
              <TextInput
                type="number"
                min={0}
                max={100}
                value={passingScore}
                onInput={(e) => setPassingScore((e.target as HTMLInputElement).value)}
                disabled={isSaving}
              />
            </FormField>
          )}
          <FormField label="Estimated Minutes">
            <TextInput
              type="number"
              min={1}
              value={estimatedMinutes}
              onInput={(e) => setEstimatedMinutes((e.target as HTMLInputElement).value)}
              disabled={isSaving}
            />
          </FormField>
        </div>

        <FormField label="Prerequisite Lesson" hint="Optional; lessons in a unit are also sequentially locked by display order.">
          <SelectInput
            value={prerequisiteId}
            onChange={(e) => setPrerequisiteId((e.target as HTMLSelectElement).value)}
            disabled={isSaving}
          >
            <option value="">None</option>
            {programLessons
              .filter((l) => l.id !== lesson?.id && l.lesson_type !== 'exercise' && l.lesson_type !== 'assessment')
              .map((l) => (
                <option key={l.id} value={l.id}>{l.title}</option>
              ))}
          </SelectInput>
        </FormField>

        {/* Content editors */}
        {lessonType === 'text' && (
          <FormField label="Text Content (Markdown subset: # headings, lists, links, images, tables, **bold**)" hint="Rendered safely as formatted educational content.">
            <TextArea
              rows={10}
              value={textContent}
              onInput={(e) => setTextContent((e.target as HTMLTextAreaElement).value)}
              disabled={isSaving}
              data-testid="lesson-text-content"
            />
          </FormField>
        )}

        {lessonType === 'video' && (
          <div class="space-y-3 p-3 rounded-box bg-base-200">
            <FormField label="Video URL" hint="Externally hosted training video (https://...)">
              <TextInput value={videoUrl} onInput={(e) => setVideoUrl((e.target as HTMLInputElement).value)} disabled={isSaving} placeholder="https://..." />
            </FormField>
            <FormField label="Video Title">
              <TextInput value={videoTitle} onInput={(e) => setVideoTitle((e.target as HTMLInputElement).value)} disabled={isSaving} />
            </FormField>
            <FormField label="Supporting Text">
              <TextArea rows={3} value={videoSupporting} onInput={(e) => setVideoSupporting((e.target as HTMLTextAreaElement).value)} disabled={isSaving} />
            </FormField>
          </div>
        )}

        {lessonType === 'reading' && (
          <div class="space-y-3 p-3 rounded-box bg-base-200">
            <FormField label="Document Title">
              <TextInput value={docTitle} onInput={(e) => setDocTitle((e.target as HTMLInputElement).value)} disabled={isSaving} />
            </FormField>
            <FormField label="Document URL" hint="Confluence page or external documentation URL">
              <TextInput value={docUrl} onInput={(e) => setDocUrl((e.target as HTMLInputElement).value)} disabled={isSaving} placeholder="https://..." />
            </FormField>
            <FormField label="Reading Instructions">
              <TextArea rows={3} value={readingInstructions} onInput={(e) => setReadingInstructions((e.target as HTMLTextAreaElement).value)} disabled={isSaving} />
            </FormField>
          </div>
        )}

        {lessonType === 'quiz' && (
          <div class="space-y-3 p-3 rounded-box bg-base-200">
            <FormField label="Quiz Instructions">
              <TextArea rows={2} value={quizInstructions} onInput={(e) => setQuizInstructions((e.target as HTMLTextAreaElement).value)} disabled={isSaving} />
            </FormField>
            {quizQuestions.map((q, qi) => (
              <div key={qi} class="p-3 rounded-box bg-base-100 border border-base-300">
                <div class="flex items-center justify-between gap-2">
                  <div class="font-semibold">Question {qi + 1}</div>
                  <Button
                    variant="ghost"
                    size="xs"
                    onClick={() => setQuizQuestions((prev) => prev.filter((_, idx) => idx !== qi))}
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
                        setQuizQuestions((prev) =>
                          prev.map((item, idx) =>
                            idx === qi
                              ? { ...item, question_type: (e.target as HTMLSelectElement).value as QuizQuestionDraft['question_type'] }
                              : item,
                          ),
                        )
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
                        setQuizQuestions((prev) =>
                          prev.map((item, idx) =>
                            idx === qi ? { ...item, points: Number((e.target as HTMLInputElement).value) || 1 } : item,
                          ),
                        )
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
                      setQuizQuestions((prev) =>
                        prev.map((item, idx) =>
                          idx === qi ? { ...item, prompt: (e.target as HTMLTextAreaElement).value } : item,
                        ),
                      )
                    }
                    disabled={isSaving}
                  />
                </FormField>
                <FormField label="Explanation (shown after submission)" className="mt-2">
                  <TextInput
                    value={q.explanation}
                    onInput={(e) =>
                      setQuizQuestions((prev) =>
                        prev.map((item, idx) =>
                          idx === qi ? { ...item, explanation: (e.target as HTMLInputElement).value } : item,
                        ),
                      )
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
                          setQuizQuestions((prev) =>
                            prev.map((item, idx) =>
                              idx === qi
                                ? {
                                    ...item,
                                    options: item.options.map((o, j) =>
                                      j === oi ? { ...o, label: (e.target as HTMLInputElement).value } : o,
                                    ),
                                  }
                                : item,
                            ),
                          )
                        }
                        disabled={isSaving}
                        className="max-w-md"
                      />
                      <label class="flex items-center gap-1 text-sm">
                        <input
                          type="checkbox"
                          checked={opt.is_correct}
                          onChange={(e) =>
                            setQuizQuestions((prev) =>
                              prev.map((item, idx) =>
                                idx === qi
                                  ? {
                                      ...item,
                                      options: item.options.map((o, j) =>
                                        j === oi
                                          ? { ...o, is_correct: (e.target as HTMLInputElement).checked }
                                          : o,
                                      ),
                                    }
                                  : item,
                              ),
                            )
                          }
                          disabled={isSaving}
                        />
                        Correct
                      </label>
                      <Button
                        variant="ghost"
                        size="xs"
                        onClick={() =>
                          setQuizQuestions((prev) =>
                            prev.map((item, idx) =>
                              idx === qi
                                ? { ...item, options: item.options.filter((_, j) => j !== oi) }
                                : item,
                            ),
                          )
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
                      setQuizQuestions((prev) =>
                        prev.map((item, idx) =>
                          idx === qi
                            ? { ...item, options: [...item.options, { label: '', is_correct: false }] }
                            : item,
                        ),
                      )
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
                setQuizQuestions((prev) => [
                  ...prev,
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
                ])
              }
              disabled={isSaving}
            >
              + Add Question
            </Button>
          </div>
        )}

        {lessonType === 'exercise' && (
          <div class="space-y-3 p-3 rounded-box bg-base-200">
            <FormField label="Exercise Scenario">
              <TextArea rows={2} value={scenario} onInput={(e) => setScenario((e.target as HTMLTextAreaElement).value)} disabled={isSaving} />
            </FormField>
            {steps.map((step, si) => (
              <div key={si} class="p-3 rounded-box bg-base-100 border border-base-300">
                <div class="flex items-center justify-between">
                  <div class="font-semibold">Step {si + 1}</div>
                  <Button variant="ghost" size="xs" onClick={() => setSteps((prev) => prev.filter((_, idx) => idx !== si))} disabled={isSaving}>
                    Remove
                  </Button>
                </div>
                <FormField label="Instruction" className="mt-2">
                  <TextArea
                    rows={2}
                    value={step.instruction}
                    onInput={(e) =>
                      setSteps((prev) =>
                        prev.map((item, idx) =>
                          idx === si ? { ...item, instruction: (e.target as HTMLTextAreaElement).value } : item,
                        ),
                      )
                    }
                    disabled={isSaving}
                  />
                </FormField>
                <div class="grid grid-cols-1 md:grid-cols-2 gap-3 mt-2">
                  <FormField label="Expected Action">
                    <SelectInput
                      value={step.action}
                      onChange={(e) =>
                        setSteps((prev) =>
                          prev.map((item, idx) =>
                            idx === si ? { ...item, action: (e.target as HTMLSelectElement).value } : item,
                          ),
                        )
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
                        setSteps((prev) =>
                          prev.map((item, idx) =>
                            idx === si ? { ...item, validationType: (e.target as HTMLSelectElement).value } : item,
                          ),
                        )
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
                      setSteps((prev) =>
                        prev.map((item, idx) =>
                          idx === si ? { ...item, paramsJson: (e.target as HTMLTextAreaElement).value } : item,
                        ),
                      )
                    }
                    disabled={isSaving}
                  />
                </FormField>
                <div class="grid grid-cols-1 md:grid-cols-2 gap-3 mt-2">
                  <FormField label="Corrective Feedback">
                    <TextInput
                      value={step.feedback}
                      onInput={(e) =>
                        setSteps((prev) =>
                          prev.map((item, idx) =>
                            idx === si ? { ...item, feedback: (e.target as HTMLInputElement).value } : item,
                          ),
                        )
                      }
                      disabled={isSaving}
                    />
                  </FormField>
                  <FormField label="Highlight Target">
                    <TextInput
                      value={step.highlight}
                      onInput={(e) =>
                        setSteps((prev) =>
                          prev.map((item, idx) =>
                            idx === si ? { ...item, highlight: (e.target as HTMLInputElement).value } : item,
                          ),
                        )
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
                setSteps((prev) => [
                  ...prev,
                  {
                    id: `step_${prev.length + 1}`,
                    instruction: '',
                    action: actionOptions[0] || '',
                    validationType: validatorOptions[0] || 'action_performed',
                    paramsJson: '{}',
                    feedback: '',
                    highlight: '',
                  },
                ])
              }
              disabled={isSaving}
            >
              + Add Step
            </Button>
          </div>
        )}

        {lessonType === 'assessment' && (
          <div class="space-y-3 p-3 rounded-box bg-base-200">
            <FormField label="Assessment Scenario">
              <TextArea rows={3} value={scenario} onInput={(e) => setScenario((e.target as HTMLTextAreaElement).value)} disabled={isSaving} />
            </FormField>
            {outcomes.map((outcome, oi) => (
              <div key={oi} class="p-3 rounded-box bg-base-100 border border-base-300">
                <div class="flex items-center justify-between">
                  <div class="font-semibold">Outcome {oi + 1}</div>
                  <Button variant="ghost" size="xs" onClick={() => setOutcomes((prev) => prev.filter((_, idx) => idx !== oi))} disabled={isSaving}>
                    Remove
                  </Button>
                </div>
                <FormField label="Description" className="mt-2">
                  <TextArea
                    rows={2}
                    value={outcome.description}
                    onInput={(e) =>
                      setOutcomes((prev) =>
                        prev.map((item, idx) =>
                          idx === oi ? { ...item, description: (e.target as HTMLTextAreaElement).value } : item,
                        ),
                      )
                    }
                    disabled={isSaving}
                  />
                </FormField>
                <FormField label="Outcome Validator" className="mt-2">
                  <SelectInput
                    value={outcome.validationType}
                    onChange={(e) =>
                      setOutcomes((prev) =>
                        prev.map((item, idx) =>
                          idx === oi ? { ...item, validationType: (e.target as HTMLSelectElement).value } : item,
                        ),
                      )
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
                      setOutcomes((prev) =>
                        prev.map((item, idx) =>
                          idx === oi ? { ...item, paramsJson: (e.target as HTMLTextAreaElement).value } : item,
                        ),
                      )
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
                setOutcomes((prev) => [
                  ...prev,
                  {
                    id: `outcome_${prev.length + 1}`,
                    description: '',
                    validationType: validatorOptions[0] || 'action_performed',
                    paramsJson: '{}',
                  },
                ])
              }
              disabled={isSaving}
            >
              + Add Outcome
            </Button>
          </div>
        )}

        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Toggle label="Required for qualification" checked={isRequired} onChange={setIsRequired} disabled={isSaving} size="sm" />
          <Toggle label="Published" checked={isPublished} onChange={setIsPublished} disabled={isSaving} size="sm" />
        </div>

        <div class="modal-action">
          <Button variant="ghost" onClick={onClose} disabled={isSaving}>Cancel</Button>
          <Button type="submit" loading={isSaving} testId="save-lesson-btn">
            {lesson ? 'Save Lesson' : 'Create Lesson'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

// ── Employee detail modal ────────────────────────────────────────────────

export function AcademyEmployeeDetailModal({
  detail,
  isSaving,
  onClose,
  onSavePrograms,
  onRequireRetraining,
}: {
  detail: AcademyEmployeeDetail;
  isSaving: boolean;
  onClose: () => void;
  onSavePrograms: (programIds: string[], trainingRequired: boolean) => Promise<boolean>;
  onRequireRetraining: () => Promise<boolean>;
}) {
  const [selectedProgramIds, setSelectedProgramIds] = useState<string[]>([]);
  const [trainingRequired, setTrainingRequired] = useState(false);
  useEffect(() => {
    setSelectedProgramIds(detail.assigned_programs.map((p) => p.id));
    setTrainingRequired(detail.employee.training_required);
  }, [
    detail.employee.id,
    detail.employee.training_required,
    detail.training_status.completed_lessons,
    detail.assigned_programs.map((p) => p.id).join(','),
  ]);

  const toggleProgram = (programId: string) => {
    setSelectedProgramIds((prev) =>
      prev.includes(programId) ? prev.filter((id) => id !== programId) : [...prev, programId],
    );
  };

  const status = detail.training_status;

  return (
    <Modal
      open
      onClose={onClose}
      title={`Training — ${detail.employee.display_name}`}
      maxWidth="3xl"
      lockClose={isSaving}
      testId="employee-training-detail-modal"
    >
      <div class="space-y-4 max-h-[72vh] overflow-y-auto pr-1">
        <div class="flex flex-wrap items-center gap-2">
          <Badge
            variant={
              status.status === 'completed'
                ? 'success'
                : status.status === 'awaiting_configuration'
                  ? 'warning'
                  : status.status === 'retraining_required'
                    ? 'error'
                    : 'info'
            }
          >
            {status.status_label}
          </Badge>
          <span class="text-sm text-base-content/60">
            {status.completion_percent}% complete · {status.completed_lessons}/{status.required_lessons} required lessons
          </span>
          {status.qualified_at && (
            <span class="text-sm text-base-content/60">
              · Qualified {new Date(status.qualified_at).toLocaleDateString()}
            </span>
          )}
          {detail.employee.training_retraining_required && (
            <Badge variant="warning" size="sm">Retraining Required</Badge>
          )}
        </div>

        <Card>
          <CardBody>
            <CardTitle size="base">Assigned Programs</CardTitle>
            <div class="mt-2 space-y-2">
              {detail.available_programs.map((program) => (
                <label key={program.id} class="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={selectedProgramIds.includes(program.id)}
                    onChange={() => toggleProgram(program.id)}
                    disabled={isSaving}
                  />
                  <span>{program.title}</span>
                  {!program.is_published && <Badge variant="warning" size="xs">Unpublished</Badge>}
                </label>
              ))}
            </div>
            <div class="mt-3">
              <Toggle
                label="Mandatory training required"
                checked={trainingRequired}
                onChange={setTrainingRequired}
                disabled={isSaving}
                size="sm"
                testId="employee-training-required-toggle"
              />
            </div>
            <div class="mt-3 flex flex-wrap gap-2">
              <Button
                size="sm"
                loading={isSaving}
                disabled={isSaving}
                onClick={() => void onSavePrograms(selectedProgramIds, trainingRequired)}
                testId="save-employee-programs-btn"
              >
                Save Training Assignment
              </Button>
              <Button
                size="sm"
                variant="warning"
                outline
                loading={isSaving}
                disabled={isSaving}
                onClick={() => {
                  if (confirm(`Require retraining for ${detail.employee.display_name}?`)) {
                    void onRequireRetraining();
                  }
                }}
                testId="require-retraining-btn"
              >
                Require Retraining
              </Button>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardBody>
            <CardTitle size="base">Program Progress</CardTitle>
            {detail.assigned_programs.length === 0 ? (
              <EmptyState>No programs assigned.</EmptyState>
            ) : (
              <div class="space-y-3 mt-2">
                {detail.assigned_programs.map((program) => (
                  <div key={program.id} class="p-3 rounded-box bg-base-200">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                      <span class="font-semibold">{program.title}</span>
                      <Badge variant={program.status === 'completed' ? 'success' : 'info'} size="sm">
                        {program.status === 'completed'
                          ? 'Completed'
                          : program.status === 'awaiting_configuration'
                            ? 'Awaiting Configuration'
                            : `${program.progress_percent}%`}
                      </Badge>
                    </div>
                    <progress class="progress progress-primary w-full mt-2" value={program.progress_percent} max={100} />
                    <div class="text-xs text-base-content/60 mt-1">
                      {program.completed_lessons} / {program.required_lessons} required lessons
                      {typeof program.units_total === 'number' ? ` · ${program.units_completed?.length ?? 0}/${program.units_total} units completed` : ''}
                    </div>
                    {program.units && program.units.length > 0 && (
                      <div class="mt-2 space-y-1">
                        {program.units.map((unit) => (
                          <div key={unit.id} class="flex flex-wrap items-center gap-2 text-xs">
                            <Badge
                              variant={
                                unit.status === 'completed'
                                  ? 'success'
                                  : unit.status === 'current'
                                    ? 'info'
                                    : 'ghost'
                              }
                              size="xs"
                            >
                              {unit.status}
                            </Badge>
                            <span>{unit.title}</span>
                            <span class="text-base-content/50">
                              {unit.completed_lessons ?? 0}/{unit.required_lessons ?? 0}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>

        {(detail.outstanding_lessons.length > 0 || detail.completed_lessons.length > 0) && (
          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card>
              <CardBody>
                <CardTitle size="sm">Outstanding Lessons</CardTitle>
                {detail.outstanding_lessons.length === 0 ? (
                  <p class="text-sm text-base-content/50 mt-1">None</p>
                ) : (
                  <ul class="list-disc pl-5 text-sm mt-1 space-y-1">
                    {detail.outstanding_lessons.map((lesson) => (
                      <li key={String(lesson.id)}>
                        {String(lesson.title)}
                        {lesson.program_title ? <span class="text-base-content/50"> — {String(lesson.program_title)}</span> : null}
                      </li>
                    ))}
                  </ul>
                )}
              </CardBody>
            </Card>
            <Card>
              <CardBody>
                <CardTitle size="sm">Completed Lessons</CardTitle>
                {detail.completed_lessons.length === 0 ? (
                  <p class="text-sm text-base-content/50 mt-1">None</p>
                ) : (
                  <ul class="list-disc pl-5 text-sm mt-1 space-y-1">
                    {detail.completed_lessons.map((lesson, idx) => (
                      <li key={`${String(lesson.lesson_id)}-${String(lesson.cycle)}-${idx}`}>
                        {String(lesson.lesson_title || lesson.lesson_id)}
                        {lesson.score_percent != null ? <span class="text-base-content/50"> — {String(lesson.score_percent)}%</span> : null}
                      </li>
                    ))}
                  </ul>
                )}
              </CardBody>
            </Card>
          </div>
        )}

        <Card>
          <CardBody>
            <CardTitle size="base">Quiz Results</CardTitle>
            {detail.quiz_attempts.length === 0 ? (
              <p class="text-sm text-base-content/50 mt-1">No quiz attempts recorded.</p>
            ) : (
              <div class="space-y-1 mt-2 text-sm">
                {detail.quiz_attempts.map((attempt) => (
                  <div key={attempt.id} class="flex flex-wrap items-center gap-2">
                    <Badge variant={attempt.passed ? 'success' : 'error'} size="xs">
                      {attempt.passed ? 'Passed' : 'Failed'}
                    </Badge>
                    <span>{attempt.lesson_title || attempt.lesson_id}</span>
                    <span>· Attempt {attempt.attempt_number}</span>
                    <span class="font-semibold">{attempt.score_percent}%</span>
                    <span class="text-base-content/50">
                      {attempt.completed_at ? new Date(attempt.completed_at).toLocaleString() : ''}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardBody>
            <CardTitle size="base">Practical Assessment Results</CardTitle>
            {detail.assessment_attempts.length === 0 ? (
              <p class="text-sm text-base-content/50 mt-1">No practical assessment attempts recorded.</p>
            ) : (
              <div class="space-y-2 mt-2 text-sm">
                {detail.assessment_attempts.map((attempt) => (
                  <div key={attempt.id} class="p-2 rounded-box bg-base-200">
                    <div class="flex flex-wrap items-center gap-2">
                      <Badge variant={attempt.passed ? 'success' : 'error'} size="xs">
                        {attempt.passed ? 'Passed' : 'Failed'}
                      </Badge>
                      <span class="font-medium">{attempt.lesson_title || attempt.lesson_id}</span>
                      <span class="text-base-content/50">
                        {attempt.completed_at ? new Date(attempt.completed_at).toLocaleString() : ''}
                      </span>
                    </div>
                    {attempt.outcomes.length > 0 && (
                      <ul class="list-disc pl-5 mt-1 text-xs">
                        {attempt.outcomes.map((outcome) => (
                          <li key={outcome.id}>
                            {outcome.passed ? '✓' : '✗'} {outcome.description || outcome.id}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>

        {detail.qualification_history.length > 0 && (
          <Card>
            <CardBody>
              <CardTitle size="base">Qualification History</CardTitle>
              <div class="mt-2 space-y-1 text-sm">
                {detail.qualification_history.map((q) => (
                  <div key={q.id} class="flex flex-wrap items-center gap-2">
                    <Badge variant="success" size="xs">{q.qualification_type}</Badge>
                    <span>{new Date(q.qualified_at).toLocaleString()}</span>
                    {q.note && <span class="text-base-content/50">— {q.note}</span>}
                  </div>
                ))}
              </div>
            </CardBody>
          </Card>
        )}
      </div>
    </Modal>
  );
}

// ── Main presenter ───────────────────────────────────────────────────────

export function TrainingAdminPresenter(props: UseAcademyAdminResult) {
  const {
    programs,
    employees,
    catalog,
    isLoading,
    error,
    actionError,
    clearActionError,
    isSaving,
    createProgram,
    updateProgram,
    reorderPrograms,
    createUnit,
    updateUnit,
    reorderUnits,
    createLesson,
    updateLesson,
    reorderLessons,
    selectedEmployee,
    isEmployeeLoading,
    employeeError,
    selectEmployee,
    clearSelectedEmployee,
    setEmployeePrograms,
    requireRetraining,
  } = props;

  const [tab, setTab] = useState<'curriculum' | 'employees'>('curriculum');
  const [programModal, setProgramModal] = useState<{ open: boolean; program: AcademyAdminProgram | null }>({
    open: false,
    program: null,
  });
  const [unitModal, setUnitModal] = useState<{ open: boolean; programId: string; unit: AcademyAdminUnit | null }>({
    open: false,
    programId: '',
    unit: null,
  });
  const [lessonModal, setLessonModal] = useState<{
    open: boolean;
    unitId: string;
    programId: string;
    lesson: AcademyAdminLesson | null;
  }>({ open: false, unitId: '', programId: '', lesson: null });

  const activeProgramForLesson = programs.find((p) => p.id === lessonModal.programId) ?? null;

  return (
    <div data-testid="training-admin-page">
      <PageHeader
        title="Academy Administration"
        subtitle="Manage curriculum, publishing, enrollments, and employee training results"
        actions={
          <Link href="/training">
            <Button variant="ghost" outline>Back to Academy</Button>
          </Link>
        }
      />

      <div class="tabs tabs-boxed mt-4 w-fit" role="tablist">
        <button
          type="button"
          role="tab"
          class={`tab ${tab === 'curriculum' ? 'tab-active' : ''}`}
          onClick={() => setTab('curriculum')}
          data-testid="academy-tab-curriculum"
        >
          Curriculum
        </button>
        <button
          type="button"
          role="tab"
          class={`tab ${tab === 'employees' ? 'tab-active' : ''}`}
          onClick={() => setTab('employees')}
          data-testid="academy-tab-employees"
        >
          Employee Progress
        </button>
      </div>

      {error && (
        <Alert variant="error" className="mt-4" role="alert">
          {error}
        </Alert>
      )}
      {actionError && (
        <Alert variant="error" className="mt-4" role="alert" testId="academy-admin-error">
          {actionError}{' '}
          <button type="button" class="link" onClick={clearActionError}>Dismiss</button>
        </Alert>
      )}

      {isLoading ? (
        <div class="flex justify-center py-16">
          <span class="loading loading-spinner loading-lg text-primary"></span>
        </div>
      ) : tab === 'curriculum' ? (
        <div class="mt-4">
          <div class="flex justify-end mb-3">
            <Button onClick={() => setProgramModal({ open: true, program: null })} testId="new-program-btn">
              + New Program
            </Button>
          </div>
          {programs.length === 0 ? (
            <EmptyState>No training programs exist yet. Create one to begin authoring curriculum.</EmptyState>
          ) : (
            <div class="space-y-4">
              {programs.map((program, programIndex) => (
                <Card key={program.id} testId={`admin-program-${program.id}`}>
                  <CardBody>
                    <div class="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div class="flex flex-wrap items-center gap-2">
                          <CardTitle size="base">{program.title}</CardTitle>
                          <Badge variant={statusVariant(program.is_published, program.is_archived)} size="sm">
                            {program.is_archived ? 'Archived' : program.is_published ? 'Published' : 'Draft'}
                          </Badge>
                        </div>
                        {program.description && (
                          <p class="text-sm text-base-content/60 mt-1">{program.description}</p>
                        )}
                      </div>
                      <div class="flex flex-wrap gap-1">
                        <Button
                          variant="ghost"
                          size="xs"
                          outline
                          disabled={programIndex === 0 || isSaving}
                          onClick={() => void reorderPrograms(moveItem(programs, programIndex, -1).map((p) => p.id))}
                        >
                          ↑
                        </Button>
                        <Button
                          variant="ghost"
                          size="xs"
                          outline
                          disabled={programIndex === programs.length - 1 || isSaving}
                          onClick={() => void reorderPrograms(moveItem(programs, programIndex, 1).map((p) => p.id))}
                        >
                          ↓
                        </Button>
                        <Button
                          variant="ghost"
                          size="xs"
                          outline
                          onClick={() => setProgramModal({ open: true, program })}
                          disabled={isSaving}
                        >
                          Edit
                        </Button>
                        <Button
                          variant="ghost"
                          size="xs"
                          outline
                          onClick={() =>
                            void updateProgram(program.id, { is_published: !program.is_published })
                          }
                          disabled={isSaving}
                        >
                          {program.is_published ? 'Unpublish' : 'Publish'}
                        </Button>
                        <Button
                          variant={program.is_archived ? 'success' : 'warning'}
                          size="xs"
                          outline
                          onClick={() =>
                            void updateProgram(program.id, { is_archived: !program.is_archived })
                          }
                          disabled={isSaving}
                        >
                          {program.is_archived ? 'Restore' : 'Archive'}
                        </Button>
                        <Button
                          size="xs"
                          onClick={() =>
                            setUnitModal({ open: true, programId: program.id, unit: null })
                          }
                          disabled={isSaving}
                        >
                          + Unit
                        </Button>
                      </div>
                    </div>

                    <div class="mt-4 space-y-3">
                      {program.units.length === 0 ? (
                        <EmptyState>No units yet. Add a unit to start building this program.</EmptyState>
                      ) : (
                        program.units.map((unit, unitIndex) => (
                          <div key={unit.id} class="p-3 rounded-box bg-base-200" data-testid={`admin-unit-${unit.id}`}>
                            <div class="flex flex-wrap items-start justify-between gap-2">
                              <div>
                                <div class="flex flex-wrap items-center gap-2">
                                  <span class="font-semibold">{unit.title}</span>
                                  <Badge variant={statusVariant(unit.is_published, unit.is_archived)} size="xs">
                                    {unit.is_archived ? 'Archived' : unit.is_published ? 'Published' : 'Draft'}
                                  </Badge>
                                </div>
                                {unit.description && (
                                  <p class="text-xs text-base-content/60 mt-1">{unit.description}</p>
                                )}
                              </div>
                              <div class="flex flex-wrap gap-1">
                                <Button
                                  variant="ghost"
                                  size="xs"
                                  outline
                                  disabled={unitIndex === 0 || isSaving}
                                  onClick={() => void reorderUnits(moveItem(program.units, unitIndex, -1).map((u) => u.id))}
                                >
                                  ↑
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="xs"
                                  outline
                                  disabled={unitIndex === program.units.length - 1 || isSaving}
                                  onClick={() => void reorderUnits(moveItem(program.units, unitIndex, 1).map((u) => u.id))}
                                >
                                  ↓
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="xs"
                                  outline
                                  onClick={() => setUnitModal({ open: true, programId: program.id, unit })}
                                  disabled={isSaving}
                                >
                                  Edit
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="xs"
                                  outline
                                  onClick={() => void updateUnit(unit.id, { is_published: !unit.is_published })}
                                  disabled={isSaving}
                                >
                                  {unit.is_published ? 'Unpublish' : 'Publish'}
                                </Button>
                                <Button
                                  variant={unit.is_archived ? 'success' : 'warning'}
                                  size="xs"
                                  outline
                                  onClick={() => void updateUnit(unit.id, { is_archived: !unit.is_archived })}
                                  disabled={isSaving}
                                >
                                  {unit.is_archived ? 'Restore' : 'Archive'}
                                </Button>
                                <Button
                                  size="xs"
                                  onClick={() =>
                                    setLessonModal({
                                      open: true,
                                      unitId: unit.id,
                                      programId: program.id,
                                      lesson: null,
                                    })
                                  }
                                  disabled={isSaving}
                                >
                                  + Lesson
                                </Button>
                              </div>
                            </div>

                            <div class="mt-3 space-y-2">
                              {unit.lessons.length === 0 ? (
                                <p class="text-xs text-base-content/50">No lessons in this unit yet.</p>
                              ) : (
                                unit.lessons.map((lesson, lessonIndex) => (
                                  <div
                                    key={lesson.id}
                                    class="flex flex-wrap items-center justify-between gap-2 p-2 rounded-box bg-base-100 border border-base-300"
                                  >
                                    <div class="flex flex-wrap items-center gap-2">
                                      <span class="text-sm font-medium">{lesson.title}</span>
                                      <Badge variant="ghost" size="xs">
                                        {LESSON_TYPE_LABELS[lesson.lesson_type] ?? lesson.lesson_type}
                                      </Badge>
                                      <Badge variant={statusVariant(lesson.is_published, lesson.is_archived)} size="xs">
                                        {lesson.is_archived ? 'Archived' : lesson.is_published ? 'Published' : 'Draft'}
                                      </Badge>
                                      {!lesson.is_required && <Badge variant="ghost" size="xs">Optional</Badge>}
                                    </div>
                                    <div class="flex flex-wrap gap-1">
                                      <Button
                                        variant="ghost"
                                        size="xs"
                                        outline
                                        disabled={lessonIndex === 0 || isSaving}
                                        onClick={() => void reorderLessons(moveItem(unit.lessons, lessonIndex, -1).map((l) => l.id))}
                                      >
                                        ↑
                                      </Button>
                                      <Button
                                        variant="ghost"
                                        size="xs"
                                        outline
                                        disabled={lessonIndex === unit.lessons.length - 1 || isSaving}
                                        onClick={() => void reorderLessons(moveItem(unit.lessons, lessonIndex, 1).map((l) => l.id))}
                                      >
                                        ↓
                                      </Button>
                                      <Button
                                        variant="ghost"
                                        size="xs"
                                        outline
                                        onClick={() =>
                                          setLessonModal({
                                            open: true,
                                            unitId: unit.id,
                                            programId: program.id,
                                            lesson,
                                          })
                                        }
                                        disabled={isSaving}
                                      >
                                        Edit
                                      </Button>
                                      <Button
                                        variant="ghost"
                                        size="xs"
                                        outline
                                        onClick={() => void updateLesson(lesson.id, { is_published: !lesson.is_published })}
                                        disabled={isSaving}
                                      >
                                        {lesson.is_published ? 'Unpublish' : 'Publish'}
                                      </Button>
                                      <Button
                                        variant={lesson.is_archived ? 'success' : 'warning'}
                                        size="xs"
                                        outline
                                        onClick={() => void updateLesson(lesson.id, { is_archived: !lesson.is_archived })}
                                        disabled={isSaving}
                                      >
                                        {lesson.is_archived ? 'Restore' : 'Archive'}
                                      </Button>
                                    </div>
                                  </div>
                                ))
                              )}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </CardBody>
                </Card>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div class="mt-4">
          {(isEmployeeLoading || isSaving) && (
            <progress class="progress progress-primary w-full mb-2" />
          )}
          <div class="bg-base-100 rounded-box shadow-sm">
            <DataTable
              framed
              head={
                <>
                  <th>Employee</th>
                  <th>Role</th>
                  <th>Training Status</th>
                  <th>Completion</th>
                  <th>Qualified</th>
                  <th>Actions</th>
                </>
              }
            >
              {employees.length === 0 ? (
                <TableEmptyRow colSpan={6} message="No employees found." />
              ) : (
                employees.map((employee: AcademyEmployeeTrainingRow) => (
                  <tr key={employee.id}>
                    <td class="font-medium">{employee.display_name}</td>
                    <td>{employee.role}</td>
                    <td>
                      <Badge
                        variant={
                          employee.training_status === 'completed'
                            ? 'success'
                            : employee.training_status === 'awaiting_configuration'
                              ? 'warning'
                              : employee.training_status === 'retraining_required'
                                ? 'error'
                                : employee.training_status === 'not_required'
                                  ? 'ghost'
                                  : 'info'
                        }
                        size="sm"
                      >
                        {employee.training_status_label}
                      </Badge>
                    </td>
                    <td>{employee.training_required ? `${employee.training_completion_percent}%` : '—'}</td>
                    <td>
                      {employee.training_qualified_at
                        ? new Date(employee.training_qualified_at).toLocaleDateString()
                        : '—'}
                    </td>
                    <td>
                      <Button
                        variant="ghost"
                        size="xs"
                        outline
                        onClick={() => void selectEmployee(employee.id)}
                        testId={`view-training-${employee.id}`}
                      >
                        View
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </DataTable>
          </div>
          {employeeError && (
            <Alert variant="error" className="mt-4" role="alert">{employeeError}</Alert>
          )}
        </div>
      )}

      <ProgramModal
        open={programModal.open}
        program={programModal.program}
        isSaving={isSaving}
        onClose={() => setProgramModal({ open: false, program: null })}
        onSave={async (payload) => {
          if (programModal.program) {
            return updateProgram(programModal.program.id, payload);
          }
          return createProgram(payload);
        }}
      />

      <UnitModal
        open={unitModal.open}
        unit={unitModal.unit}
        isSaving={isSaving}
        onClose={() => setUnitModal({ open: false, programId: '', unit: null })}
        onSave={async (payload) => {
          if (unitModal.unit) {
            return updateUnit(unitModal.unit.id, payload);
          }
          return createUnit({ program_id: unitModal.programId, ...payload });
        }}
      />

      <LessonModal
        open={lessonModal.open}
        unitId={lessonModal.unitId}
        program={activeProgramForLesson}
        lesson={lessonModal.lesson}
        catalog={catalog}
        isSaving={isSaving}
        onClose={() => setLessonModal({ open: false, unitId: '', programId: '', lesson: null })}
        onSave={async (payload, quiz) => {
          if (lessonModal.lesson) {
            return updateLesson(lessonModal.lesson.id, payload, quiz);
          }
          return createLesson({ ...payload, unit_id: lessonModal.unitId }, quiz);
        }}
      />

      {selectedEmployee && (
        <AcademyEmployeeDetailModal
          detail={selectedEmployee}
          isSaving={isSaving}
          onClose={clearSelectedEmployee}
          onSavePrograms={(programIds, trainingRequired) =>
            setEmployeePrograms(selectedEmployee.employee.id, programIds, trainingRequired)
          }
          onRequireRetraining={() => requireRetraining(selectedEmployee.employee.id)}
        />
      )}
    </div>
  );
}
