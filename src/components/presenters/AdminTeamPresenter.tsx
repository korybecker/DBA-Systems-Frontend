/**
 * frontend/src/components/presenters/AdminTeamPresenter.tsx
 *
 * Presenter for the ADMIN Team Management page (/admin/team).
 * Pure UI — receives all data and callbacks as props. Renders the employee
 * table (roles, scopes, claimed lists, activation toggle) and the
 * Create Employee modal.
 */

import { useState } from 'preact/hooks';
import type { EmployeeCreatePayload, TeamEmployee, TeamRole } from '../../api/client';
import {
  Alert,
  Badge,
  Button,
  DataTable,
  FormField,
  Modal,
  PageHeader,
  SelectInput,
  TableEmptyRow,
  TableLoadingRow,
  TextInput,
  Toggle,
} from '../ui';

interface AdminTeamPresenterProps {
  employees: TeamEmployee[];
  isLoading: boolean;
  error: string | null;
  currentUserId: string | null;
  isCreateModalOpen: boolean;
  openCreateModal: () => void;
  closeCreateModal: () => void;
  isCreating: boolean;
  createError: string | null;
  createEmployee: (payload: EmployeeCreatePayload) => Promise<void>;
  busyEmployeeId: string | null;
  toggleActive: (employee: TeamEmployee) => Promise<void>;
}

// Display metadata per role value (mirrors the backend role vocabulary).
const ROLE_META: Record<TeamRole, { label: string; badge: 'primary' | 'info' | 'neutral' }> = {
  admin: { label: 'Admin', badge: 'primary' },
  manager: { label: 'Manager', badge: 'info' },
  employee: { label: 'Employee', badge: 'neutral' },
};

function scopeBadges(employee: TeamEmployee) {
  // Admins bypass scope checks; managers/employees are scope-gated today.
  if (employee.role === 'admin') {
    return <Badge variant="primary" size="sm">Full Access</Badge>;
  }
  return (
    <span class="flex flex-wrap gap-1">
      {employee.prospect_dialer_access && <Badge variant="info" size="sm">Prospect Dialer</Badge>}
      {employee.agent_dialer_access && <Badge variant="info" size="sm">Agent Dialer</Badge>}
      {!employee.prospect_dialer_access && !employee.agent_dialer_access && (
        <Badge variant="ghost" size="sm">No Dialer Access</Badge>
      )}
    </span>
  );
}

function claimedListsCell(employee: TeamEmployee) {
  if (employee.claimed_lists.length === 0) {
    return <span class="text-base-content/40 text-sm">—</span>;
  }
  return (
    <span class="flex flex-wrap gap-1">
      {employee.claimed_lists.map((list) => (
        <Badge key={list.id} variant="warning" size="sm">
          📌 {list.name}
        </Badge>
      ))}
    </span>
  );
}

export function AdminTeamPresenter({
  employees,
  isLoading,
  error,
  currentUserId,
  isCreateModalOpen,
  openCreateModal,
  closeCreateModal,
  isCreating,
  createError,
  createEmployee,
  busyEmployeeId,
  toggleActive,
}: AdminTeamPresenterProps) {
  // ── Create Employee modal form state ─────────────────────────────────────
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<TeamRole>('employee');
  const [prospectAccess, setProspectAccess] = useState(true);
  const [agentAccess, setAgentAccess] = useState(true);

  const resetForm = () => {
    setFirstName('');
    setLastName('');
    setEmail('');
    setPassword('');
    setRole('employee');
    setProspectAccess(true);
    setAgentAccess(true);
  };

  const handleCloseModal = () => {
    if (isCreating) return;
    resetForm();
    closeCreateModal();
  };

  const handleCreate = async (e: Event) => {
    e.preventDefault();
    await createEmployee({
      first_name: firstName.trim(),
      last_name: lastName.trim(),
      email: email.trim(),
      password,
      role,
      prospect_dialer_access: prospectAccess,
      agent_dialer_access: agentAccess,
    });
    // The hook closes the modal on success; reset the form for next time.
    resetForm();
  };

  return (
    <div data-testid="admin-team-page">
      <PageHeader
        title="Team Management"
        actions={
          <Button onClick={openCreateModal} testId="create-employee-btn">
            + Create Employee
          </Button>
        }
      />

      {error && (
        <Alert variant="error" className="mt-4" role="alert">
          {error}
        </Alert>
      )}

      <div class="mt-6 bg-base-100 rounded-box shadow-sm">
        <DataTable
          framed
          pinRows
          head={
            <>
              <th>Employee</th>
              <th>Email</th>
              <th>Role</th>
              <th>Access Scopes</th>
              <th>Claimed Lists</th>
              <th>Status</th>
              <th>Actions</th>
            </>
          }
        >
          {isLoading ? (
            <TableLoadingRow colSpan={7} />
          ) : employees.length === 0 ? (
            <TableEmptyRow colSpan={7} message="No employees found." />
          ) : (
            employees.map((employee) => (
              <tr key={employee.id} class={!employee.is_active ? 'opacity-50' : ''}>
                <td class="font-medium">
                  {employee.display_name}
                  {employee.id === currentUserId && (
                    <Badge variant="ghost" size="sm" className="ml-2">You</Badge>
                  )}
                </td>
                <td>{employee.email || employee.username}</td>
                <td>
                  <Badge variant={ROLE_META[employee.role]?.badge ?? 'neutral'} size="sm">
                    {ROLE_META[employee.role]?.label ?? employee.role}
                  </Badge>
                </td>
                <td>{scopeBadges(employee)}</td>
                <td>{claimedListsCell(employee)}</td>
                <td>
                  <Badge variant={employee.is_active ? 'success' : 'error'} size="sm">
                    {employee.is_active ? 'Active' : 'Deactivated'}
                  </Badge>
                </td>
                <td>
                  {employee.id !== currentUserId && (
                    <Button
                      variant={employee.is_active ? 'error' : 'success'}
                      size="xs"
                      outline
                      loading={busyEmployeeId === employee.id}
                      onClick={() => toggleActive(employee)}
                      testId={`toggle-active-${employee.id}`}
                    >
                      {employee.is_active ? 'Deactivate Account' : 'Reactivate'}
                    </Button>
                  )}
                </td>
              </tr>
            ))
          )}
        </DataTable>
      </div>

      {/* Create Employee Modal */}
      <Modal
        open={isCreateModalOpen}
        onClose={handleCloseModal}
        lockClose={isCreating}
        title="Create Employee"
        testId="create-employee-modal"
      >
        {createError && (
          <Alert variant="error" className="mb-4" role="alert">
            {createError}
          </Alert>
        )}

        <form onSubmit={handleCreate}>
          <div class="grid grid-cols-2 gap-4">
            <FormField label="First Name">
              <TextInput
                id="emp-first-name"
                type="text"
                placeholder="First name"
                value={firstName}
                onInput={(e) => setFirstName((e.target as HTMLInputElement).value)}
                required
                disabled={isCreating}
              />
            </FormField>
            <FormField label="Last Name">
              <TextInput
                id="emp-last-name"
                type="text"
                placeholder="Last name"
                value={lastName}
                onInput={(e) => setLastName((e.target as HTMLInputElement).value)}
                required
                disabled={isCreating}
              />
            </FormField>
          </div>

          <FormField label="Email" className="mt-4" hint="This will be their sign-in email.">
            <TextInput
              id="emp-email"
              type="email"
              placeholder="employee@example.com"
              value={email}
              onInput={(e) => setEmail((e.target as HTMLInputElement).value)}
              required
              disabled={isCreating}
            />
          </FormField>

          <FormField label="Password" className="mt-4" hint="Minimum 8 characters.">
            <TextInput
              id="emp-password"
              type="password"
              placeholder="Temporary password"
              value={password}
              onInput={(e) => setPassword((e.target as HTMLInputElement).value)}
              required
              minLength={8}
              disabled={isCreating}
            />
          </FormField>

          <FormField label="Role" className="mt-4">
            <SelectInput
              id="emp-role"
              value={role}
              onChange={(e) => setRole((e.target as HTMLSelectElement).value as TeamRole)}
              disabled={isCreating}
            >
              <option value="employee">Employee</option>
              <option value="manager">Manager</option>
              <option value="admin">Admin</option>
            </SelectInput>
          </FormField>

          {/* Access scopes apply to employees and managers; admins always have full access */}
          {role !== 'admin' && (
            <div class="mt-4 p-3 rounded-box bg-base-200">
              <div class="text-sm font-semibold mb-2">Access Scopes</div>
              <Toggle
                label="Prospect Dialer Access"
                checked={prospectAccess}
                onChange={setProspectAccess}
                disabled={isCreating}
                size="sm"
              />
              <Toggle
                label="Agent Dialer Access"
                checked={agentAccess}
                onChange={setAgentAccess}
                disabled={isCreating}
                size="sm"
                className="mt-1"
              />
            </div>
          )}

          <div class="modal-action">
            <Button variant="ghost" onClick={handleCloseModal} disabled={isCreating}>
              Cancel
            </Button>
            <Button type="submit" loading={isCreating} testId="create-employee-submit">
              Create Employee
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
