/**
 * frontend/src/components/presenters/TrainingPreviewPresenter.tsx
 *
 * Read-only administrator Preview Mode shell: persistent Preview Mode banner
 * with Exit Preview action, wrapping the existing student-facing program and
 * lesson presenters. No completion handlers are wired; practical workspaces
 * are rendered read-only.
 */

import { Link } from 'wouter-preact';
import type {
  AcademyLessonDetail,
  AcademyPracticalWorkspace,
  AcademyProgramDetail,
} from '../../lib/academy';
import { Button } from '../ui';
import { TrainingLessonPresenter } from './TrainingLessonPresenter';
import { TrainingProgramPresenter } from './TrainingProgramPresenter';

const noopAsync = async () => {};

export interface TrainingPreviewPresenterProps {
  mode: 'program' | 'lesson';
  program?: AcademyProgramDetail | null;
  detail?: AcademyLessonDetail | null;
  workspace?: AcademyPracticalWorkspace | null;
  isLoading: boolean;
  error: string | null;
}

export function TrainingPreviewPresenter({
  mode,
  program = null,
  detail = null,
  workspace = null,
  isLoading,
  error,
}: TrainingPreviewPresenterProps) {
  return (
    <div data-testid="training-preview-shell">
      <div
        class="sticky top-0 z-30 bg-warning/15 border border-warning rounded-box px-4 py-3 mb-4 flex flex-wrap items-center justify-between gap-3"
        role="status"
        data-testid="preview-mode-banner"
      >
        <div class="flex flex-wrap items-center gap-2">
          <span class="badge badge-warning font-semibold">Preview Mode</span>
          <span class="text-sm">
            Viewing {mode === 'program' ? 'program' : 'lesson content'} from an employee
            perspective. Published and draft content can be inspected; progress, assessment
            history, qualification records and production CRM data are not modified.
          </span>
        </div>
        <Link href="/training/admin">
          <Button size="sm" variant="warning" outline testId="exit-preview-btn">
            Exit Preview
          </Button>
        </Link>
      </div>

      {mode === 'program' ? (
        <TrainingProgramPresenter
          program={program}
          isLoading={isLoading}
          error={error}
          preview
          backHref={null}
        />
      ) : (
        <TrainingLessonPresenter
          detail={detail}
          workspace={workspace}
          isLoading={isLoading}
          error={error}
          actionError={null}
          practicalFeedback={null}
          quizResult={null}
          assessmentResult={null}
          isBusy={false}
          isResetting={false}
          acknowledge={noopAsync}
          submitQuiz={noopAsync}
          clearQuizResult={() => {}}
          submitAction={noopAsync}
          resetWorkspace={noopAsync}
          submitAssessment={noopAsync}
          clearAssessmentResult={() => {}}
          previewMode
        />
      )}
    </div>
  );
}
