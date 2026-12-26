/**
 * frontend/src/components/containers/TrainingPreviewContainer.tsx
 *
 * Wires the read-only useAcademyPreview hooks to the shared Academy classroom
 * (with a persistent Preview Mode banner) for
 * /training/admin/preview/programs/:programId and
 * /training/admin/preview/lessons/:lessonId. No completion handlers are wired;
 * practical workspaces and quizzes render read-only.
 */

import {
  useAcademyPreviewClassroomProgram,
  useAcademyPreviewLesson,
  useAcademyPreviewProgram,
} from '../../hooks/useAcademyPreview';
import { TrainingClassroomPresenter } from '../presenters/TrainingClassroomPresenter';
import { TrainingLessonPresenter } from '../presenters/TrainingLessonPresenter';
import { TrainingProgramPresenter } from '../presenters/TrainingProgramPresenter';

const noopAsync = async () => {};
const noopAcknowledge = async () => null;

export function TrainingPreviewProgramContainer({ programId }: { programId: string }) {
  const { program, error, isLoading } = useAcademyPreviewProgram(programId);
  return (
    <TrainingClassroomPresenter
      program={program}
      programLoading={isLoading}
      programError={error}
      currentLessonId={null}
      preview
      exitHref="/training/admin"
      exitLabel="Academy Administration"
    >
      <TrainingProgramPresenter
        program={program}
        isLoading={isLoading}
        error={error}
        preview
      />
    </TrainingClassroomPresenter>
  );
}

export function TrainingPreviewLessonContainer({ lessonId }: { lessonId: string }) {
  const { detail, workspace, isLoading, error } = useAcademyPreviewLesson(lessonId);
  const programId = detail?.program.id ?? null;
  const classroomProgram = useAcademyPreviewClassroomProgram(programId);
  const sidebarProgram =
    classroomProgram.program && (!detail || classroomProgram.program.id === detail.program.id)
      ? classroomProgram.program
      : null;

  return (
    <TrainingClassroomPresenter
      program={sidebarProgram}
      programLoading={classroomProgram.isLoading}
      programError={classroomProgram.error}
      currentLessonId={lessonId}
      preview
      exitHref="/training/admin"
      exitLabel="Academy Administration"
    >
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
        acknowledge={noopAcknowledge}
        submitQuiz={noopAsync}
        clearQuizResult={() => {}}
        submitAction={noopAsync}
        resetWorkspace={noopAsync}
        submitAssessment={noopAsync}
        clearAssessmentResult={() => {}}
        previewMode
        suppressPreviewBanner
      />
    </TrainingClassroomPresenter>
  );
}
