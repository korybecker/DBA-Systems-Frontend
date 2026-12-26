/**
 * frontend/src/components/containers/TrainingPreviewContainer.tsx
 *
 * Wires the read-only useAcademyPreview hooks to TrainingPreviewPresenter for
 * /training/admin/preview/programs/:programId and
 * /training/admin/preview/lessons/:lessonId.
 */

import {
  useAcademyPreviewLesson,
  useAcademyPreviewProgram,
} from '../../hooks/useAcademyPreview';
import { TrainingPreviewPresenter } from '../presenters/TrainingPreviewPresenter';

export function TrainingPreviewProgramContainer({ programId }: { programId: string }) {
  const { program, error, isLoading } = useAcademyPreviewProgram(programId);
  return (
    <TrainingPreviewPresenter
      mode="program"
      program={program}
      isLoading={isLoading}
      error={error}
    />
  );
}

export function TrainingPreviewLessonContainer({ lessonId }: { lessonId: string }) {
  const { detail, workspace, isLoading, error } = useAcademyPreviewLesson(lessonId);
  return (
    <TrainingPreviewPresenter
      mode="lesson"
      detail={detail}
      workspace={workspace}
      isLoading={isLoading}
      error={error}
    />
  );
}
