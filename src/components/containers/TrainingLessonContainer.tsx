/**
 * frontend/src/components/containers/TrainingLessonContainer.tsx
 *
 * Wires useAcademyLesson + the classroom sidebar program lookup to the
 * persistent Academy classroom for /training/lessons/:lessonId. Records manual
 * completion through the backend then navigates to the next applicable lesson.
 */

import { useEffect } from 'preact/hooks';
import { useLocation } from 'wouter-preact';
import {
  useAcademyClassroomProgram,
  useAcademyLesson,
} from '../../hooks/useAcademy';
import { TrainingClassroomPresenter } from '../presenters/TrainingClassroomPresenter';
import { TrainingLessonPresenter } from '../presenters/TrainingLessonPresenter';

export function TrainingLessonContainer({ lessonId }: { lessonId: string }) {
  const [, setLocation] = useLocation();
  const lesson = useAcademyLesson(lessonId);
  const detail = lesson.detail;
  const programId = detail?.program.id ?? null;
  const classroomProgram = useAcademyClassroomProgram(programId);
  const sidebarProgram =
    classroomProgram.program && (!detail || classroomProgram.program.id === detail.program.id)
      ? classroomProgram.program
      : null;

  // Refresh the sidebar when the lesson changes or completion unlocks content.
  useEffect(() => {
    if (!programId) return;
    void classroomProgram.refetch();
  }, [programId, detail?.id, detail?.is_completed]);

  const completeAndContinue = async () => {
    const fresh = await lesson.acknowledge();
    if (!fresh) return;
    if (fresh.next_lesson) {
      setLocation(`/training/lessons/${fresh.next_lesson.id}`);
    } else {
      setLocation(`/training/programs/${fresh.program.id}`);
    }
  };

  return (
    <TrainingClassroomPresenter
      program={sidebarProgram}
      programLoading={classroomProgram.isLoading}
      programError={classroomProgram.error}
      currentLessonId={lessonId}
      exitHref="/training"
      exitLabel="Academy"
    >
      <TrainingLessonPresenter
        {...lesson}
        onCompleteAndContinue={completeAndContinue}
      />
    </TrainingClassroomPresenter>
  );
}
