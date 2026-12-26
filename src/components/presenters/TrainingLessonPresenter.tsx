/**
 * frontend/src/components/presenters/TrainingLessonPresenter.tsx
 *
 * DBA Academy lesson view (central classroom area): lesson title, program/unit
 * context, requirement classification, estimated duration, unified
 * instructional material (Markdown, videos, documentation references) and the
 * completion activity by lesson type (manual acknowledgment, quiz, guided
 * practical exercise, independent assessment), completion state, and
 * previous/next lesson navigation.
 */

import { useEffect, useState } from 'preact/hooks';
import { Link } from 'wouter-preact';
import type {
  AcademyAssessmentResult,
  AcademyInstructionalContent,
  AcademyLessonDetail,
  AcademyPracticalWorkspace,
  AcademyQuizContent,
  AcademyQuizSubmitResult,
  AcademyReadingContent,
  AcademyVideoContent,
} from '../../lib/academy';
import {
  CE_STATE_LABELS,
  LESSON_TYPE_LABELS,
  REQUIREMENT_TYPE_LABELS,
  normalizeInstructional,
} from '../../lib/academy';
import { AcademyInstructionalMaterial } from '../common/AcademyInstructionalMaterial';
import { PracticalWorkbench } from '../common/PracticalWorkbench';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardTitle,
  EmptyState,
} from '../ui';

export interface TrainingLessonPresenterProps {
  detail: AcademyLessonDetail | null;
  workspace: AcademyPracticalWorkspace | null;
  isLoading: boolean;
  error: string | null;
  actionError: string | null;
  practicalFeedback: string | null;
  quizResult: AcademyQuizSubmitResult | null;
  assessmentResult: AcademyAssessmentResult | null;
  isBusy: boolean;
  isResetting: boolean;
  acknowledge: () => Promise<AcademyLessonDetail | null>;
  submitQuiz: (answers: Array<{ question_id: string; selected_option_ids: string[] }>) => Promise<void>;
  clearQuizResult: () => void;
  submitAction: (actionKey: string, payload: Record<string, unknown>) => Promise<void>;
  resetWorkspace: () => Promise<void>;
  submitAssessment: () => Promise<void>;
  clearAssessmentResult: () => void;
  /** True when rendered inside the read-only administrator Preview Mode. */
  previewMode?: boolean;
  /** Records completion then navigates to the next applicable lesson. */
  onCompleteAndContinue?: () => void;
  /** Preview shell provides its own persistent banner; hide the local one. */
  suppressPreviewBanner?: boolean;
}

function formatDeadline(value: string | null | undefined): string {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString();
}

function asVideo(content: unknown): AcademyVideoContent {
  const c = (content && typeof content === 'object' ? content : {}) as Partial<AcademyVideoContent>;
  return {
    video_url: typeof c.video_url === 'string' ? c.video_url : '',
    title: typeof c.title === 'string' ? c.title : '',
    supporting_text: typeof c.supporting_text === 'string' ? c.supporting_text : '',
  };
}

function asReading(content: unknown): AcademyReadingContent {
  const c = (content && typeof content === 'object' ? content : {}) as Partial<AcademyReadingContent>;
  return {
    document_title: typeof c.document_title === 'string' ? c.document_title : '',
    document_url: typeof c.document_url === 'string' ? c.document_url : '',
    instructions: typeof c.instructions === 'string' ? c.instructions : '',
  };
}

function asQuiz(content: unknown): AcademyQuizContent {
  const c = (content && typeof content === 'object' ? content : {}) as Partial<AcademyQuizContent>;
  return {
    instructions: typeof c.instructions === 'string' ? c.instructions : '',
    passing_score: typeof c.passing_score === 'number' ? c.passing_score : 80,
    questions: Array.isArray(c.questions) ? c.questions : [],
    attempts: Array.isArray(c.attempts) ? c.attempts : [],
    attempts_count: typeof c.attempts_count === 'number' ? c.attempts_count : 0,
    best_score: typeof c.best_score === 'number' ? c.best_score : null,
    passed_before: Boolean(c.passed_before),
  };
}

/** Resolve instructional material for both Phase 2 payloads and legacy records. */
function resolveInstructional(detail: AcademyLessonDetail): AcademyInstructionalContent {
  if (detail.instructional) {
    return normalizeInstructional(detail.instructional);
  }
  if (detail.lesson_type === 'text') {
    return {
      markdown: typeof detail.content === 'string' ? detail.content : '',
      videos: [],
      documents: [],
    };
  }
  if (detail.lesson_type === 'video') {
    const video = asVideo(detail.content);
    return {
      markdown: video.supporting_text || '',
      videos: video.video_url ? [{ title: video.title, url: video.video_url }] : [],
      documents: [],
    };
  }
  if (detail.lesson_type === 'reading') {
    const reading = asReading(detail.content);
    return {
      markdown: '',
      videos: [],
      documents: reading.document_url
        ? [
            {
              title: reading.document_title,
              url: reading.document_url,
              instruction: reading.instructions,
            },
          ]
        : [],
    };
  }
  return { markdown: '', videos: [], documents: [] };
}

function QuizRunner({
  lessonId,
  quiz,
  quizResult,
  isBusy,
  actionError,
  readOnly = false,
  onSubmit,
  onClearResult,
}: {
  lessonId: string;
  quiz: AcademyQuizContent;
  quizResult: AcademyQuizSubmitResult | null;
  isBusy: boolean;
  actionError: string | null;
  readOnly?: boolean;
  onSubmit: (answers: Array<{ question_id: string; selected_option_ids: string[] }>) => Promise<void>;
  onClearResult: () => void;
}) {
  const [answers, setAnswers] = useState<Record<string, string[]>>({});

  useEffect(() => {
    setAnswers({});
  }, [lessonId, quizResult?.attempt.id]);

  const toggleSingle = (questionId: string, optionId: string) => {
    setAnswers((prev) => ({ ...prev, [questionId]: [optionId] }));
  };

  const toggleMultiple = (questionId: string, optionId: string) => {
    setAnswers((prev) => {
      const current = prev[questionId] || [];
      const next = current.includes(optionId)
        ? current.filter((id) => id !== optionId)
        : [...current, optionId];
      return { ...prev, [questionId]: next };
    });
  };

  const allAnswered = quiz.questions.length > 0 && quiz.questions.every((q) => (answers[q.id] || []).length > 0);

  const handleSubmit = () => {
    const payload = quiz.questions.map((q) => ({
      question_id: q.id,
      selected_option_ids: answers[q.id] || [],
    }));
    void onSubmit(payload);
  };

  const feedbackByQuestion = new Map(
    (quizResult?.attempt.feedback || []).map((item) => [item.question_id, item]),
  );

  return (
    <div class="space-y-4" data-testid="quiz-runner">
      {quiz.instructions && (
        <Card>
          <CardBody>
            <p class="text-sm">{quiz.instructions}</p>
          </CardBody>
        </Card>
      )}
      <Alert variant="info">
        {readOnly ? (
          <>
            Preview Mode — questions are shown for inspection only. Passing score:{' '}
            <strong>{quiz.passing_score}%</strong>. Answers cannot be submitted and correct
            answers are not exposed.
          </>
        ) : (
          <>
            Passing score: <strong>{quiz.passing_score}%</strong>. You can retake the quiz if you do not
            pass. Correct answers are only revealed after you submit an attempt.
          </>
        )}
      </Alert>

      {actionError && (
        <Alert variant="error" role="alert">
          {actionError}
        </Alert>
      )}

      {quiz.questions.length === 0 ? (
        <EmptyState>This quiz has no questions configured yet.</EmptyState>
      ) : (
        <div class="space-y-4">
          {quiz.questions.map((question, index) => {
            const selected = answers[question.id] || [];
            const feedback = feedbackByQuestion.get(question.id);
            const isMultiple = question.question_type === 'multiple_selection';
            return (
              <Card key={question.id} testId={`quiz-question-${question.id}`}>
                <CardBody>
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle size="base">
                      {index + 1}. {question.prompt}
                    </CardTitle>
                    <Badge variant="ghost" size="xs">
                      {question.question_type === 'multiple_selection'
                        ? 'Select all that apply'
                        : question.question_type === 'true_false'
                          ? 'True / False'
                          : 'Multiple Choice'}
                    </Badge>
                  </div>
                  <div class="mt-3 space-y-2">
                    {question.options.map((option) => {
                      const checked = selected.includes(option.id);
                      const inputType = isMultiple ? 'checkbox' : 'radio';
                      return (
                        <label
                          key={option.id}
                          class={`flex items-center gap-3 p-2 rounded-box border cursor-pointer ${
                            checked ? 'border-primary bg-primary/10' : 'border-base-300'
                          } ${quizResult ? 'opacity-90' : ''}`}
                        >
                          <input
                            type={inputType}
                            name={`quiz-${lessonId}-${question.id}`}
                            checked={checked}
                            disabled={isBusy || readOnly}
                            onChange={() =>
                              isMultiple
                                ? toggleMultiple(question.id, option.id)
                                : toggleSingle(question.id, option.id)
                            }
                          />
                          <span>{option.label}</span>
                        </label>
                      );
                    })}
                  </div>

                  {feedback && (
                    <div class="mt-3 p-3 rounded-box bg-base-200">
                      <div class="flex items-center gap-2">
                        <Badge variant={feedback.correct ? 'success' : 'error'} size="sm">
                          {feedback.correct ? 'Correct' : 'Incorrect'}
                        </Badge>
                        {!feedback.correct && feedback.correct_option_ids.length > 0 && (
                          <span class="text-xs text-base-content/70">
                            Correct:{' '}
                            {feedback.correct_option_ids
                              .map(
                                (cid) =>
                                  question.options.find((o) => o.id === cid)?.label || cid,
                              )
                              .join(', ')}
                          </span>
                        )}
                      </div>
                      {feedback.explanation && (
                        <p class="text-sm mt-1">{feedback.explanation}</p>
                      )}
                    </div>
                  )}
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}

      {!readOnly && (quizResult ? (
        <Card testId="quiz-result">
          <CardBody>
            <div class="flex flex-wrap items-center justify-between gap-2">
              <CardTitle size="base">
                Attempt {quizResult.attempt.attempt_number} Result
              </CardTitle>
              <Badge variant={quizResult.attempt.passed ? 'success' : 'error'}>
                {quizResult.attempt.passed ? 'Passed' : 'Not Passed'} —{' '}
                {quizResult.attempt.score_percent}%
              </Badge>
            </div>
            <div class="mt-2">
              <progress
                class="progress progress-primary w-full"
                value={quizResult.attempt.score_percent}
                max={100}
              />
            </div>
            <p class="text-sm text-base-content/60 mt-2">
              {quizResult.attempt.passed
                ? 'You met the passing requirement for this quiz.'
                : `You need ${quizResult.attempt.passing_score}% to pass. Review the feedback above and retake the quiz when ready.`}
            </p>
            <div class="mt-3">
              <Button
                variant="ghost"
                outline
                size="sm"
                onClick={onClearResult}
                testId="retake-quiz-btn"
              >
                Retake Quiz
              </Button>
            </div>
          </CardBody>
        </Card>
      ) : (
        quiz.questions.length > 0 && (
          <Button
            onClick={handleSubmit}
            loading={isBusy}
            disabled={isBusy || !allAnswered}
            testId="submit-quiz-btn"
          >
            Submit Quiz
          </Button>
        )
      ))}

      {quiz.attempts.length > 0 && (
        <Card>
          <CardBody>
            <CardTitle size="sm">Quiz Attempts</CardTitle>
            <div class="mt-2 space-y-1">
              {quiz.attempts.map((attempt) => (
                <div key={attempt.attempt_number} class="flex flex-wrap items-center gap-2 text-sm">
                  <Badge variant={attempt.passed ? 'success' : 'error'} size="xs">
                    {attempt.passed ? 'Passed' : 'Failed'}
                  </Badge>
                  <span>Attempt {attempt.attempt_number}</span>
                  <span class="font-medium">{attempt.score_percent}%</span>
                  <span class="text-base-content/60">
                    {new Date(attempt.completed_at).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          </CardBody>
        </Card>
      )}
    </div>
  );
}

export function TrainingLessonPresenter({
  detail,
  workspace,
  isLoading,
  error,
  actionError,
  practicalFeedback,
  quizResult,
  assessmentResult,
  isBusy,
  isResetting,
  acknowledge,
  submitQuiz,
  clearQuizResult,
  submitAction,
  resetWorkspace,
  submitAssessment,
  clearAssessmentResult,
  previewMode = false,
  onCompleteAndContinue,
  suppressPreviewBanner = false,
}: TrainingLessonPresenterProps) {
  if (isLoading && !detail) {
    return (
      <div data-testid="training-lesson-page">
        <div class="flex justify-center py-16">
          <span class="loading loading-spinner loading-lg text-primary"></span>
        </div>
      </div>
    );
  }

  if (isLoading && detail) {
    return (
      <div data-testid="training-lesson-page" class="flex justify-center py-16">
        <span class="loading loading-spinner loading-lg text-primary"></span>
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div data-testid="training-lesson-page">
        <Alert variant="error" className="mt-2" role="alert" testId="lesson-error">
          {error || 'Training lesson not found.'}
        </Alert>
        <div class="mt-4">
          <Link href={previewMode ? '/training/admin' : '/training'}>
            <Button variant="ghost" outline>
              {previewMode ? 'Back to Academy Administration' : 'Back to Academy'}
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  const readOnlyPreview = Boolean(detail.read_only_preview || previewMode);
  const typeLabel = LESSON_TYPE_LABELS[detail.lesson_type] ?? detail.lesson_type;
  const effectiveRequirement =
    detail.effective_requirement_type ?? detail.requirement_type ?? 'optional';
  const requirementLabel =
    detail.effective_requirement_type_label ??
    REQUIREMENT_TYPE_LABELS[effectiveRequirement as keyof typeof REQUIREMENT_TYPE_LABELS] ??
    effectiveRequirement;
  const lessonHrefBase = readOnlyPreview
    ? '/training/admin/preview/lessons/'
    : '/training/lessons/';
  const programHref = readOnlyPreview
    ? `/training/admin/preview/programs/${detail.program.id}`
    : `/training/programs/${detail.program.id}`;
  const isPractical = detail.lesson_type === 'exercise' || detail.lesson_type === 'assessment';
  const isManualLesson =
    detail.lesson_type === 'text' ||
    detail.lesson_type === 'video' ||
    detail.lesson_type === 'reading';
  const instructional = resolveInstructional(detail);
  const hasInstructional =
    Boolean(instructional.markdown.trim()) ||
    instructional.videos.length > 0 ||
    instructional.documents.length > 0;
  const quiz = detail.lesson_type === 'quiz' ? asQuiz(detail.content) : null;

  const showAcknowledge = !readOnlyPreview && !detail.is_completed && isManualLesson;

  const completeLabel =
    detail.lesson_type === 'reading'
      ? 'I Have Completed the Required Reading'
      : detail.lesson_type === 'video'
        ? 'Mark Video Watched'
        : 'Mark Lesson Complete';

  const handleComplete = () => {
    if (onCompleteAndContinue) {
      onCompleteAndContinue();
      return;
    }
    void acknowledge();
  };

  return (
    <article data-testid="training-lesson-page" class="space-y-6">
      <header>
        <div class="flex flex-wrap items-center gap-1.5 text-sm text-base-content/60 mb-2">
          <Link href={programHref} class="link link-hover">
            {detail.program.title}
          </Link>
          <span aria-hidden="true">/</span>
          <span>{detail.unit.title}</span>
        </div>
        <h1 class="text-2xl lg:text-3xl font-bold leading-tight">{detail.title}</h1>
        <div class="mt-3 flex flex-wrap items-center gap-2">
          <Badge variant="ghost">{typeLabel}</Badge>
          {effectiveRequirement !== 'optional' &&
            !(detail.qualification_retained && effectiveRequirement === 'qualification') && (
              <Badge
                variant={
                  effectiveRequirement === 'qualification'
                    ? 'primary'
                    : effectiveRequirement === 'continuing_education'
                      ? 'info'
                      : 'ghost'
                }
                testId="lesson-requirement-badge"
              >
                {detail.requirement_type === 'qualification' &&
                effectiveRequirement === 'continuing_education'
                  ? 'Continuing Education (assigned)'
                  : requirementLabel}
              </Badge>
            )}
          {detail.estimated_minutes ? (
            <span class="inline-flex items-center gap-1 text-sm text-base-content/60">
              <svg aria-hidden="true" viewBox="0 0 24 24" class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="12" cy="12" r="9" />
                <path d="M12 7v5l3 2" />
              </svg>
              {detail.estimated_minutes} min
            </span>
          ) : null}
          {detail.qualification_retained && (
            <Badge variant="success" size="sm" testId="qualification-retained-badge">
              Qualification Retained
            </Badge>
          )}
          {readOnlyPreview && detail.is_published === false && (
            <Badge variant="warning" testId="lesson-draft-badge">
              Draft
            </Badge>
          )}
          {!readOnlyPreview && detail.is_overdue && (
            <Badge variant="error" testId="lesson-overdue-badge">
              Overdue
            </Badge>
          )}
          {!readOnlyPreview &&
            (detail.is_completed ? (
              <Badge variant="success" testId="lesson-completed-badge">Completed</Badge>
            ) : detail.in_progress ? (
              <Badge variant="info">In Progress</Badge>
            ) : (
              <Badge variant="neutral">Not Started</Badge>
            ))}
        </div>
        {detail.description && (
          <p class="text-base-content/70 mt-3">{detail.description}</p>
        )}
      </header>

      {!suppressPreviewBanner && readOnlyPreview ? (
        <Alert variant="warning" role="status" testId="lesson-preview-banner">
          <strong>Preview Mode</strong> — read-only preview of{' '}
          {detail.is_published ? 'published' : 'draft'} content. Progress, assessment
          history, qualification records and production CRM data cannot be modified.
        </Alert>
      ) : !suppressPreviewBanner && detail.preview ? (
        <Alert variant="warning" role="status" testId="lesson-preview-banner">
          Administrator view{detail.is_published ? '' : ' of an unpublished draft'}. If you are
          previewing unpublished content, it does not appear to employees or count toward training.
        </Alert>
      ) : null}

      {!readOnlyPreview && detail.assignment_id && (
        <Alert
          variant={detail.is_overdue ? 'error' : 'info'}
          role="status"
          testId="lesson-deadline-banner"
        >
          Continuing education deadline:{' '}
          <strong>{formatDeadline(detail.deadline_at)}</strong>
          {detail.is_overdue
            ? ' — Overdue. Complete this lesson to clear the overdue status; production access is unaffected.'
            : detail.training_state === 'completed'
              ? ' — Completed.'
              : '.'}
          {detail.training_state
            ? ` Status: ${
                CE_STATE_LABELS[detail.training_state as keyof typeof CE_STATE_LABELS] ??
                detail.training_state
              }.`
            : ''}
        </Alert>
      )}

      {actionError && (
        <Alert variant="error" role="alert" testId="lesson-action-error">
          {actionError}
        </Alert>
      )}

      {(hasInstructional || isManualLesson) && (
        <Card>
          <CardBody>
            {hasInstructional ? (
              <AcademyInstructionalMaterial instructional={instructional} />
            ) : (
              <EmptyState>No lesson content has been authored yet.</EmptyState>
            )}
          </CardBody>
        </Card>
      )}

      {quiz && (
        <QuizRunner
          lessonId={detail.id}
          quiz={quiz}
          quizResult={quizResult}
          isBusy={isBusy}
          actionError={actionError}
          readOnly={readOnlyPreview}
          onSubmit={submitQuiz}
          onClearResult={clearQuizResult}
        />
      )}

      {isPractical && workspace && (
        <PracticalWorkbench
          workspace={workspace}
          feedback={practicalFeedback}
          isBusy={isBusy}
          isResetting={isResetting}
          readOnly={readOnlyPreview}
          assessmentResult={assessmentResult}
          onAction={readOnlyPreview ? async () => {} : submitAction}
          onReset={async () => {
            if (readOnlyPreview) return;
            clearAssessmentResult();
            await resetWorkspace();
          }}
          onSubmitAssessment={
            readOnlyPreview ? undefined : submitAssessment
          }
        />
      )}

      {isPractical && !workspace && !isLoading && (
        <Alert variant="warning">
          The training workspace is not available yet.
        </Alert>
      )}

      {/* Completion state / required activity action */}
      {readOnlyPreview ? (
        <Alert variant="info" testId="lesson-preview-readonly">
          Preview Mode is active. Lesson completion actions are disabled and no training
          records are modified.
        </Alert>
      ) : detail.is_completed ? (
        <Alert variant="success" testId="lesson-completion-state">
          Completed
          {detail.completion.completed_at
            ? ` on ${new Date(detail.completion.completed_at).toLocaleString()}`
            : ''}
          {detail.completion.score_percent != null
            ? ` — score ${detail.completion.score_percent}%`
            : ''}
          . This lesson remains available for review.
        </Alert>
      ) : showAcknowledge ? (
        <Card>
          <CardBody>
            <CardTitle size="base">Complete this lesson</CardTitle>
            <p class="text-sm text-base-content/60 mt-1">
              {detail.lesson_type === 'reading'
                ? 'Confirm that you have read the required document above.'
                : detail.lesson_type === 'video'
                  ? 'Watch the video, then mark it as watched to record completion.'
                  : 'Review the instructional material, then record completion to continue.'}
            </p>
            <div class="mt-3 flex flex-wrap items-center gap-2">
              <Button
                onClick={handleComplete}
                loading={isBusy}
                disabled={isBusy}
                testId="acknowledge-lesson-btn"
              >
                {onCompleteAndContinue
                  ? detail.next_lesson
                    ? 'Complete & Continue'
                    : 'Complete Lesson'
                  : completeLabel}
              </Button>
              {onCompleteAndContinue && detail.next_lesson && (
                <span class="text-xs text-base-content/60">
                  Next: {detail.next_lesson.title}
                </span>
              )}
            </div>
          </CardBody>
        </Card>
      ) : null}

      {!readOnlyPreview && !isManualLesson && !detail.is_completed && (
        <p class="text-sm text-base-content/60" data-testid="lesson-activity-requirement-note">
          {detail.lesson_type === 'quiz'
            ? 'This lesson is completed by passing the quiz above.'
            : detail.lesson_type === 'exercise'
              ? 'This lesson is completed by finishing the guided exercise above.'
              : 'This lesson is completed by passing the practical assessment above.'}
        </p>
      )}

      {/* Previous / next lesson navigation */}
      <div class="flex flex-wrap items-center justify-between gap-4 border-t border-base-300 pt-4">
        <div>
          {detail.previous_lesson ? (
            <Link href={`${lessonHrefBase}${detail.previous_lesson.id}`}>
              <Button variant="ghost" outline size="sm" testId="previous-lesson-btn">
                ← {detail.previous_lesson.title}
                {readOnlyPreview &&
                detail.previous_lesson.is_published === false &&
                !/draft/i.test(detail.previous_lesson.title)
                  ? ' (Draft)'
                  : ''}
              </Button>
            </Link>
          ) : (
            <span />
          )}
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <Link href={programHref}>
            <Button variant="ghost" outline size="sm" testId="lesson-program-overview-link">
              Program overview
            </Button>
          </Link>
          {detail.next_lesson ? (
            <Link href={`${lessonHrefBase}${detail.next_lesson.id}`}>
              <Button variant="ghost" outline size="sm" testId="next-lesson-btn">
                {detail.next_lesson.title}
                {readOnlyPreview &&
                detail.next_lesson.is_published === false &&
                !/draft/i.test(detail.next_lesson.title)
                  ? ' (Draft)'
                  : ''}{' '}
                →
              </Button>
            </Link>
          ) : null}
        </div>
      </div>
    </article>
  );
}
