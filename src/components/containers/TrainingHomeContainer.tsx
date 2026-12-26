/**
 * frontend/src/components/containers/TrainingHomeContainer.tsx
 *
 * Wires useAcademyHome to the Academy homepage presenter.
 */

import { isAdmin, operatorDisplayName } from '../../lib/auth';
import { useAcademyHome } from '../../hooks/useAcademy';
import { TrainingHomePresenter } from '../presenters/TrainingHomePresenter';

export function TrainingHomeContainer() {
  const academy = useAcademyHome();
  return (
    <TrainingHomePresenter
      {...academy}
      isAdmin={isAdmin.value}
      displayName={operatorDisplayName.value}
    />
  );
}
