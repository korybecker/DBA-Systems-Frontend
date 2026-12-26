/**
 * frontend/src/components/containers/TrainingProgramContainer.tsx
 *
 * Wires useAcademyProgram to the persistent Academy classroom for
 * /training/programs/:programId (curriculum sidebar + program overview).
 */

import { useAcademyProgram } from '../../hooks/useAcademy';
import { TrainingClassroomPresenter } from '../presenters/TrainingClassroomPresenter';
import { TrainingProgramPresenter } from '../presenters/TrainingProgramPresenter';

export function TrainingProgramContainer({ programId }: { programId: string }) {
  const { program, isLoading, error } = useAcademyProgram(programId);
  return (
    <TrainingClassroomPresenter
      program={program}
      programLoading={isLoading}
      programError={error}
      currentLessonId={null}
      exitHref="/training"
      exitLabel="Academy"
    >
      <TrainingProgramPresenter
        program={program}
        isLoading={isLoading}
        error={error}
      />
    </TrainingClassroomPresenter>
  );
}
