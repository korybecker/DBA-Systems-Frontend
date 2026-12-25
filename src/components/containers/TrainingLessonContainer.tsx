/**
 * frontend/src/components/containers/TrainingLessonContainer.tsx
 *
 * Wires useAcademyLesson to the lesson presenter.
 */

import { useAcademyLesson } from '../../hooks/useAcademy';
import { TrainingLessonPresenter } from '../presenters/TrainingLessonPresenter';

export function TrainingLessonContainer({ lessonId }: { lessonId: string }) {
  const lesson = useAcademyLesson(lessonId);
  return <TrainingLessonPresenter {...lesson} />;
}
