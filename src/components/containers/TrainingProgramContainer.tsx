/**
 * frontend/src/components/containers/TrainingProgramContainer.tsx
 *
 * Wires useAcademyProgram to the program view presenter.
 */

import { useAcademyProgram } from '../../hooks/useAcademy';
import { TrainingProgramPresenter } from '../presenters/TrainingProgramPresenter';

export function TrainingProgramContainer({ programId }: { programId: string }) {
  const { program, isLoading, error } = useAcademyProgram(programId);
  return (
    <TrainingProgramPresenter
      program={program}
      isLoading={isLoading}
      error={error}
    />
  );
}
