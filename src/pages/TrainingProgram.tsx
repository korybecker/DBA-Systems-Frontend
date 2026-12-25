/**
 * frontend/src/pages/TrainingProgram.tsx
 *
 * DBA Academy program view route (/training/programs/:programId).
 */

import { TrainingProgramContainer } from '../components/containers/TrainingProgramContainer';

export function TrainingProgram({ programId }: { programId: string }) {
  return <TrainingProgramContainer programId={programId} />;
}
