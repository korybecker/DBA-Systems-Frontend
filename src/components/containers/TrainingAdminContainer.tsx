/**
 * frontend/src/components/containers/TrainingAdminContainer.tsx
 *
 * Wires useAcademyAdmin to the Academy administration presenter.
 */

import { useAcademyAdmin } from '../../hooks/useAcademyAdmin';
import { TrainingAdminPresenter } from '../presenters/TrainingAdminPresenter';

export function TrainingAdminContainer() {
  const admin = useAcademyAdmin();
  return <TrainingAdminPresenter {...admin} />;
}
