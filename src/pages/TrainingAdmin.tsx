/**
 * frontend/src/pages/TrainingAdmin.tsx
 *
 * DBA Academy administration route (/training/admin), reachable only inside
 * /training for administrators — intentionally absent from main navigation.
 */

import { TrainingAdminContainer } from '../components/containers/TrainingAdminContainer';

export function TrainingAdmin() {
  return <TrainingAdminContainer />;
}
