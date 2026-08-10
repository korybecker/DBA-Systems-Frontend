/**
 * frontend/src/pages/AdminTeam.tsx
 *
 * ADMIN-only Team Management page (/admin/team).
 * Pure wiring — all state, side effects, and API calls live in
 * hooks/useAdminTeam.ts. Renders via AdminTeamPresenter.
 */

import { AdminTeamPresenter } from '../components/presenters/AdminTeamPresenter';
import { useAdminTeam } from '../hooks/useAdminTeam';

export function AdminTeam() {
  const team = useAdminTeam();
  return <AdminTeamPresenter {...team} />;
}
