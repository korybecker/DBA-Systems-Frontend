/**
 * frontend/src/pages/TrainingLesson.tsx
 *
 * DBA Academy lesson route (/training/lessons/:lessonId). Thin page entry.
 */

import { TrainingLessonContainer } from '../components/containers/TrainingLessonContainer';

export function TrainingLesson({ lessonId }: { lessonId: string }) {
  return <TrainingLessonContainer lessonId={lessonId} />;
}
