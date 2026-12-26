/**
 * frontend/src/pages/TrainingPreview.tsx
 *
 * Read-only administrator Preview Mode routes under /training/admin/preview/.
 */

import {
  TrainingPreviewLessonContainer,
  TrainingPreviewProgramContainer,
} from '../components/containers/TrainingPreviewContainer';

export function TrainingPreviewProgram({ programId }: { programId: string }) {
  return <TrainingPreviewProgramContainer programId={programId} />;
}

export function TrainingPreviewLesson({ lessonId }: { lessonId: string }) {
  return <TrainingPreviewLessonContainer lessonId={lessonId} />;
}
