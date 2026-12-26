/**
 * frontend/src/components/presenters/TrainingLessonPresenter.tsx
 *
 * Consistent DBA Academy lesson view: lesson title, unit/program context,
 * content by lesson type (text/video/required reading/quiz/practical exercise/
 * independent assessment), required activity, completion state, and
 * previous/next lesson navigation.
 */

import { useEffect, useState } from 'preact/hooks';
import { Link } from 'wouter-preact';
import type {
  AcademyAssessmentResult,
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
} from '../../lib/academy';
import { AcademyMarkdown } from '../common/AcademyMarkdown';
import { PracticalWorkbench } from '../common/PracticalWorkbench';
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
  acknowledge: () => Promise<void>;
  submitQuiz: (answers: Array<{ question_id: string; selected_option_ids: string[] }>) => Promise<void>;
  clearQuizResult: () => void;
  submitAction: (actionKey: string, payload: Record<string, unknown>) => Promise<void>;
  resetWorkspace: () => Promise<void>;
  submitAssessment: () => Promise<void>;
  clearAssessmentResult: () => void;
  /** True when rendered inside the read-only administrator Preview Mode. */
  previewMode?: boolean;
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

function safeHttpUrl(value: string): string | null {
  return /^https?:\/\//i.test(value.trim()) ? value.trim() : null;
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
}: TrainingLessonPresenterProps) {
  if (isLoading) {
    return (
      <div data-testid="training-lesson-page">
        <div class="flex justify-center py-16">
          <span class="loading loading-spinner loading-lg text-primary"></span>
        </div>
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div data-testid="training-lesson-page">
        <PageHeader title={previewMode ? 'Lesson Preview' : 'Training Lesson'} />
        <Alert variant="error" className="mt-6" role="alert" testId="lesson-error">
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
  const video = detail.lesson_type === 'video' ? asVideo(detail.content) : null;
  const reading = detail.lesson_type === 'reading' ? asReading(detail.content) : null;
  const quiz = detail.lesson_type === 'quiz' ? asQuiz(detail.content) : null;

  const completeLabel =
    detail.lesson_type === 'video'
      ? 'Mark Video Watched'
      : detail.lesson_type === 'reading'
        ? 'I Have Completed the Required Reading'
        : 'Mark Lesson Complete';

  const showAcknowledge =
    !readOnlyPreview &&
    !detail.is_completed &&
    (detail.lesson_type === 'text' || detail.lesson_type === 'video' || detail.lesson_type === 'reading');

  return (
    <div data-testid="training-lesson-page">
      <div class="mb-3">
        <Link href={programHref}>
          <Button variant="ghost" size="sm" outline>
            ← Back to {readOnlyPreview ? `${detail.program.title} (Preview)` : detail.program.title}
          </Button>
        </Link>
      </div>

      <PageHeader
        title={detail.title}
        subtitle={
          <span>
            {detail.program.title} / {detail.unit.title}
          </span>
        }
        actions={
          <div class="flex flex-wrap items-center gap-2">
            <Badge variant="ghost">{typeLabel}</Badge>
            {effectiveRequirement !== 'optional' && (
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
            {detail.qualification_retained && (
              <Badge variant="success" size="sm">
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
        }
      />

      {readOnlyPreview ? (
        <Alert variant="warning" className="mt-4" role="status" testId="lesson-preview-banner">
          <strong>Preview Mode</strong> — read-only preview of{' '}
          {detail.is_published ? 'published' : 'draft'} content. Progress, assessment
          history, qualification records and production CRM data cannot be modified.
        </Alert>
      ) : detail.preview ? (
        <Alert variant="warning" className="mt-4" role="status" testId="lesson-preview-banner">
          Administrator view{detail.is_published ? '' : ' of an unpublished draft'}. If you are
          previewing unpublished content, it does not appear to employees or count toward training.
        </Alert>
      ) : null}

      {!readOnlyPreview && detail.assignment_id && (
        <Alert
          variant={detail.is_overdue ? 'error' : 'info'}
          className="mt-4"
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

      {detail.description && (
        <p class="text-base-content/70 mt-3">{detail.description}</p>
      )}

      {actionError && (
        <Alert variant="error" className="mt-4" role="alert" testId="lesson-action-error">
          {actionError}
        </Alert>
      )}

      <div class="mt-6 space-y-4">
        {detail.lesson_type === 'text' && (
          <Card>
            <CardBody>
              {typeof detail.content === 'string' && detail.content.trim() ? (
                <AcademyMarkdown content={detail.content} />
              ) : (
                <EmptyState>No lesson content has been authored yet.</EmptyState>
              )}
            </CardBody>
          </Card>
        )}

        {detail.lesson_type === 'video' && video && (
          <Card>
            <CardBody>
              {video.title && <CardTitle size="base">{video.title}</CardTitle>}
              {safeHttpUrl(video.video_url) ? (
                <div class="mt-3">
                  <iframe
                    src={video.video_url}
                    title={video.title || detail.title}
                    class="w-full aspect-video rounded-box border border-base-300"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                  <p class="mt-2 text-sm">
                    <a
                      href={video.video_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      class="link link-primary"
                    >
                      Open video in a new tab
                    </a>
                  </p>
                </div>
              ) : (
                <Alert variant="warning" className="mt-3">
                  No video URL has been configured for this lesson yet.
                </Alert>
              )}
              {video.supporting_text && (
                <p class="mt-3 text-base-content/70 whitespace-pre-wrap">{video.supporting_text}</p>
              )}
            </CardBody>
          </Card>
        )}

        {detail.lesson_type === 'reading' && reading && (
          <Card>
            <CardBody>
              <CardTitle size="base">
                {reading.document_title || detail.title}
              </CardTitle>
              {reading.instructions && (
                <p class="mt-2 whitespace-pre-wrap">{reading.instructions}</p>
              )}
              <div class="mt-4">
                {safeHttpUrl(reading.document_url) ? (
                  <a
                    href={reading.document_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    class="btn btn-primary"
                    data-testid="required-reading-link"
                  >
                    Open Required Reading
                  </a>
                ) : (
                  <Alert variant="warning">
                    No document URL has been configured for this reading assignment yet.
                  </Alert>
                )}
              </div>
              <p class="text-xs text-base-content/60 mt-3">
                Confluence remains the authoritative source for company documentation.
              </p>
            </CardBody>
          </Card>
        )}

        {detail.lesson_type === 'quiz' && quiz && (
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
      </div>

      {/* Completion state / required activity action */}
      {readOnlyPreview ? (
        <Alert variant="info" className="mt-6" testId="lesson-preview-readonly">
          Preview Mode is active. Lesson completion actions are disabled and no training
          records are modified.
        </Alert>
      ) : detail.is_completed ? (
        <Alert variant="success" className="mt-6" testId="lesson-completion-state">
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
        <Card className="mt-6">
          <CardBody>
            <CardTitle size="base">Required Activity</CardTitle>
            <p class="text-sm text-base-content/60 mt-1">
              {detail.lesson_type === 'reading'
                ? 'Confirm that you have read the required document above.'
                : detail.lesson_type === 'video'
                  ? 'Watch the video, then mark it as watched to record completion.'
                  : 'Review the lesson content, then mark it complete to record your progress.'}
            </p>
            <div class="mt-3">
              <Button
                onClick={() => void acknowledge()}
                loading={isBusy}
                disabled={isBusy}
                testId="acknowledge-lesson-btn"
              >
                {completeLabel}
              </Button>
            </div>
          </CardBody>
        </Card>
      ) : null}

      {/* Previous / next lesson navigation */}
      <div class="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-base-300 pt-4">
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
        <div>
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
          ) : (
            <Link href={programHref}>
              <Button variant="ghost" outline size="sm">
                Back to Program
              </Button>
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
