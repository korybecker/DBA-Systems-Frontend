/**
 * frontend/src/components/presenters/TrainingAdminPresenter.tsx
 *
 * Academy administration UI exposed inside /training for administrators:
 * program directory + dedicated per-program curriculum editor (units →
 * lessons), publishing/archiving/reordering, lesson authoring via
 * AcademyLessonEditorModal, employee program assignment, retraining, and
 * reviewing individual training/quiz/assessment results.
 */

import { useEffect, useState } from 'preact/hooks';
import { Link } from 'wouter-preact';
import type {
  AcademyAdminLesson,
  AcademyAdminProgram,
  AcademyAdminUnit,
  AcademyCEAssignment,
  AcademyDeadlinePayload,
  AcademyEmployeeDetail,
  AcademyEmployeeTrainingRow,
  DeadlineMode,
  RequirementType,
} from '../../lib/academy';
import {
  CE_STATE_LABELS,
  LESSON_TYPE_LABELS,
  QUALIFICATION_STATUS_LABELS,
  REQUIREMENT_TYPE_LABELS,
} from '../../lib/academy';
import type { UseAcademyAdminResult } from '../../hooks/useAcademyAdmin';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardTitle,
  DataTable,
  EmptyState,
  FormField,
  Modal,
  PageHeader,
  SelectInput,
  TableEmptyRow,
  TextArea,
  TextInput,
  Toggle,
} from '../ui';
import { AcademyLessonEditorModal } from './AcademyLessonEditorModal';
import {
  ActionMenu,
  DeadlineFields,
  MenuItem,
  buildDeadlinePayload,
  moveItem,
} from './academyAdminShared';

function statusVariant(published: boolean, archived: boolean): 'success' | 'warning' | 'ghost' {
  if (archived) return 'ghost';
  return published ? 'success' : 'warning';
}

function qualificationBadgeVariant(status: string): 'success' | 'warning' | 'info' | 'neutral' | 'error' {
  switch (status) {
    case 'qualified':
      return 'success';
    case 'awaiting_configuration':
      return 'warning';
    case 'requalification_required':
      return 'error';
    case 'in_progress':
      return 'info';
    default:
      return 'neutral';
  }
}

function complianceBadgeVariant(status: string): 'success' | 'info' | 'error' | 'neutral' | 'ghost' {
  switch (status) {
    case 'up_to_date':
      return 'success';
    case 'outstanding':
      return 'info';
    case 'overdue':
      return 'error';
    default:
      return 'neutral';
  }
}

function requirementBadgeVariant(type: string): 'primary' | 'info' | 'ghost' | 'neutral' {
  if (type === 'qualification') return 'primary';
  if (type === 'continuing_education') return 'info';
  if (type === 'optional') return 'ghost';
  return 'neutral';
}

function displayDate(value: string | null | undefined): string {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString();
}

function displayDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString();
}

function trainingRowBadgeVariant(employee: AcademyEmployeeTrainingRow): 'success' | 'warning' | 'info' | 'neutral' | 'error' | 'ghost' {
  if (employee.compliance_status === 'overdue' || employee.qualification_status === 'requalification_required') {
    return 'error';
  }
  if (employee.qualification_status === 'awaiting_configuration') return 'warning';
  if (employee.qualification_status === 'qualified') {
    return employee.compliance_status === 'outstanding' ? 'info' : 'success';
  }
  if (employee.qualification_status === 'not_required') {
    return employee.compliance_status === 'outstanding' ? 'info' : 'ghost';
  }
  return 'info';
}

// ── Program / Unit modals ────────────────────────────────────────────────

function ProgramModal({
  open,
  program,
  isSaving,
  onClose,
  onSave,
}: {
  open: boolean;
  program: AcademyAdminProgram | null;
  isSaving: boolean;
  onClose: () => void;
  onSave: (payload: { title: string; description: string }) => Promise<boolean>;
}) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setTitle(program?.title ?? '');
    setDescription(program?.description ?? '');
    setError(null);
  }, [open, program?.id]);
  const handleSave = async (e: Event) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Title is required.');
      return;
    }
    const ok = await onSave({ title: title.trim(), description });
    if (ok) onClose();
  };
  return (
    <Modal open={open} onClose={onClose} title={program ? 'Edit Program' : 'New Program'} lockClose={isSaving}>
      <form onSubmit={handleSave}>
        {error && <Alert variant="error" className="mb-3">{error}</Alert>}
        <FormField label="Title">
          <TextInput value={title} onInput={(e) => setTitle((e.target as HTMLInputElement).value)} disabled={isSaving} required />
        </FormField>
        <FormField label="Description" className="mt-4">
          <TextArea rows={3} value={description} onInput={(e) => setDescription((e.target as HTMLTextAreaElement).value)} disabled={isSaving} />
        </FormField>
        <div class="modal-action">
          <Button variant="ghost" onClick={onClose} disabled={isSaving}>Cancel</Button>
          <Button type="submit" loading={isSaving} testId="save-program-btn">
            {program ? 'Save Program' : 'Create Program'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function UnitModal({
  open,
  unit,
  isSaving,
  onClose,
  onSave,
}: {
  open: boolean;
  unit: AcademyAdminUnit | null;
  isSaving: boolean;
  onClose: () => void;
  onSave: (payload: { title: string; description: string }) => Promise<boolean>;
}) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setTitle(unit?.title ?? '');
    setDescription(unit?.description ?? '');
    setError(null);
  }, [open, unit?.id]);
  const handleSave = async (e: Event) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Title is required.');
      return;
    }
    const ok = await onSave({ title: title.trim(), description });
    if (ok) onClose();
  };
  return (
    <Modal open={open} onClose={onClose} title={unit ? 'Edit Unit' : 'New Unit'} lockClose={isSaving}>
      <form onSubmit={handleSave}>
        {error && <Alert variant="error" className="mb-3">{error}</Alert>}
        <FormField label="Title">
          <TextInput value={title} onInput={(e) => setTitle((e.target as HTMLInputElement).value)} disabled={isSaving} required />
        </FormField>
        <FormField label="Description" className="mt-4">
          <TextArea rows={3} value={description} onInput={(e) => setDescription((e.target as HTMLTextAreaElement).value)} disabled={isSaving} />
        </FormField>
        <div class="modal-action">
          <Button variant="ghost" onClick={onClose} disabled={isSaving}>Cancel</Button>
          <Button type="submit" loading={isSaving} testId="save-unit-btn">
            {unit ? 'Save Unit' : 'Create Unit'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

// ── Employee detail modal ────────────────────────────────────────────────

function CEDeadlineEditorRow({
  item,
  isSaving,
  onUpdateDeadline,
}: {
  item: AcademyCEAssignment;
  isSaving: boolean;
  onUpdateDeadline: (assignmentId: string, deadline: AcademyDeadlinePayload) => Promise<boolean>;
}) {
  const [editing, setEditing] = useState(false);
  const [mode, setMode] = useState<DeadlineMode>('none');
  const [date, setDate] = useState('');
  const [days, setDays] = useState('');
  const [error, setError] = useState<string | null>(null);

  const startEdit = () => {
    setMode((item.deadline_mode as DeadlineMode) || 'none');
    setDate(item.deadline_at ? item.deadline_at.slice(0, 10) : '');
    setDays('');
    setError(null);
    setEditing(true);
  };

  const save = async () => {
    setError(null);
    const payload = buildDeadlinePayload(mode, date, days, setError);
    if (!payload) return;
    const ok = await onUpdateDeadline(item.assignment_id, payload);
    if (ok) setEditing(false);
  };

  const stateVariant =
    item.training_state === 'overdue'
      ? 'error'
      : item.training_state === 'completed'
        ? 'success'
        : item.training_state === 'in_progress'
          ? 'info'
          : 'neutral';

  return (
    <div
      class={`p-3 rounded-box border ${
        item.is_overdue ? 'border-error bg-error/5' : 'border-base-300 bg-base-100'
      }`}
      data-testid={`ce-assignment-${item.assignment_id}`}
    >
      <div class="flex flex-wrap items-start justify-between gap-2">
        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-2">
            <span class="font-medium">{item.lesson_title}</span>
            <Badge variant={stateVariant} size="xs">
              {CE_STATE_LABELS[item.training_state as keyof typeof CE_STATE_LABELS] ??
                item.training_state}
            </Badge>
            <Badge variant="ghost" size="xs">
              {item.program_title}
            </Badge>
          </div>
          <div class="text-xs text-base-content/60 mt-1">
            Deadline: {item.deadline_at ? displayDateTime(item.deadline_at) : 'No deadline'}
            {item.completed_at ? ` · Completed ${displayDateTime(item.completed_at)}` : ''}
            {item.score_percent != null ? ` · Score ${item.score_percent}%` : ''}
          </div>
        </div>
        <div class="flex flex-wrap items-center gap-1">
          <Link href={`/training/admin/preview/lessons/${item.lesson_id}`}>
            <Button size="xs" variant="ghost" outline>
              Preview Lesson
            </Button>
          </Link>
          {!item.is_completed && !editing && (
            <Button
              size="xs"
              variant="ghost"
              outline
              onClick={startEdit}
              disabled={isSaving}
              testId={`edit-ce-deadline-${item.assignment_id}`}
            >
              Adjust Deadline
            </Button>
          )}
        </div>
      </div>

      {editing && (
        <div class="mt-3 p-3 rounded-box bg-base-200 space-y-2">
          {error && (
            <Alert variant="error" role="alert">
              {error}
            </Alert>
          )}
          <DeadlineFields
            mode={mode}
            onModeChange={setMode}
            date={date}
            onDateChange={setDate}
            days={days}
            onDaysChange={setDays}
            disabled={isSaving}
            testPrefix={`ce-deadline-${item.assignment_id}`}
            hint="Adjusts only this employee's effective deadline."
          />
          <div class="flex flex-wrap gap-2">
            <Button
              size="sm"
              loading={isSaving}
              disabled={isSaving}
              onClick={() => void save()}
              testId={`save-ce-deadline-${item.assignment_id}`}
            >
              Save Deadline
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setEditing(false)}
              disabled={isSaving}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function AssignCELessonSection({
  eligibleLessons,
  isSaving,
  onAssign,
}: {
  eligibleLessons: AcademyEmployeeDetail['eligible_ce_lessons'];
  isSaving: boolean;
  onAssign: (lessonId: string, deadline: AcademyDeadlinePayload) => Promise<boolean>;
}) {
  const [lessonId, setLessonId] = useState('');
  const [mode, setMode] = useState<DeadlineMode>('none');
  const [date, setDate] = useState('');
  const [days, setDays] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (eligibleLessons.length > 0 && !eligibleLessons.some((l) => l.lesson_id === lessonId)) {
      setLessonId(eligibleLessons[0].lesson_id);
    }
  }, [eligibleLessons.map((l) => l.lesson_id).join(',')]);

  if (eligibleLessons.length === 0) {
    return (
      <p class="text-sm text-base-content/50 mt-2">
        No additional continuing education lessons are eligible to assign from the
        employee's enrolled programs.
      </p>
    );
  }

  const submit = async () => {
    setError(null);
    if (!lessonId) {
      setError('Choose a continuing education lesson to assign.');
      return;
    }
    const deadline = buildDeadlinePayload(mode, date, days, setError);
    if (!deadline) return;
    const ok = await onAssign(lessonId, deadline);
    if (ok) {
      setMode('none');
      setDate('');
      setDays('');
    }
  };

  return (
    <div class="mt-4 p-3 rounded-box bg-base-200 space-y-3" data-testid="assign-ce-section">
      <div class="font-semibold text-sm">Assign Continuing Education Lesson</div>
      {error && (
        <Alert variant="error" role="alert">
          {error}
        </Alert>
      )}
      <FormField label="Eligible Continuing Education Lesson">
        <SelectInput
          value={lessonId}
          onChange={(e) => setLessonId((e.target as HTMLSelectElement).value)}
          disabled={isSaving}
          data-testid="assign-ce-lesson-select"
        >
          {eligibleLessons.map((lesson) => (
            <option key={lesson.lesson_id} value={lesson.lesson_id}>
              {lesson.program_title} — {lesson.title}
            </option>
          ))}
        </SelectInput>
      </FormField>
      <DeadlineFields
        mode={mode}
        onModeChange={setMode}
        date={date}
        onDateChange={setDate}
        days={days}
        onDaysChange={setDays}
        disabled={isSaving}
        testPrefix="assign-ce-deadline"
      />
      <Button
        size="sm"
        loading={isSaving}
        disabled={isSaving}
        onClick={() => void submit()}
        testId="assign-ce-lesson-btn"
      >
        Assign Continuing Education
      </Button>
    </div>
  );
}

export function AcademyEmployeeDetailModal({
  detail,
  isSaving,
  saveError = null,
  saveSuccess = null,
  onClearFeedback,
  onClose,
  onSavePrograms,
  onRequireRequalification,
  onAssignCELesson,
  onUpdateAssignmentDeadline,
}: {
  detail: AcademyEmployeeDetail;
  isSaving: boolean;
  saveError?: string | null;
  saveSuccess?: string | null;
  onClearFeedback?: () => void;
  onClose: () => void;
  onSavePrograms: (programIds: string[], trainingRequired: boolean) => Promise<boolean>;
  onRequireRequalification: (confirm: boolean) => Promise<boolean>;
  onAssignCELesson?: (lessonId: string, deadline: AcademyDeadlinePayload) => Promise<boolean>;
  onUpdateAssignmentDeadline?: (
    assignmentId: string,
    deadline: AcademyDeadlinePayload,
  ) => Promise<boolean>;
}) {
  const [selectedProgramIds, setSelectedProgramIds] = useState<string[]>([]);
  const [trainingRequired, setTrainingRequired] = useState(false);
  const [confirmingRequalification, setConfirmingRequalification] = useState(false);
  useEffect(() => {
    setSelectedProgramIds(detail.assigned_programs.map((p) => p.id));
    setTrainingRequired(detail.employee.training_required);
    setConfirmingRequalification(false);
  }, [
    detail.employee.id,
    detail.employee.training_required,
    detail.employee.requalification_required,
    detail.assigned_programs.map((p) => p.id).join(','),
  ]);

  const toggleProgram = (programId: string) => {
    setSelectedProgramIds((prev) =>
      prev.includes(programId) ? prev.filter((id) => id !== programId) : [...prev, programId],
    );
  };

  const status = detail.training_status;
  const outstandingQualification =
    detail.outstanding_qualification_lessons ?? detail.outstanding_lessons ?? [];
  const ceAssignments = detail.continuing_education ?? [];
  const overdueCount = detail.overdue_lessons?.length ?? status.ce_overdue_lessons ?? 0;

  return (
    <Modal
      open
      onClose={onClose}
      title={`Training — ${detail.employee.display_name}`}
      maxWidth="3xl"
      lockClose={isSaving}
      testId="employee-training-detail-modal"
    >
      <div class="space-y-4 max-h-[72vh] overflow-y-auto pr-1">
        <div class="flex flex-wrap items-center gap-2">
          <Badge variant={qualificationBadgeVariant(status.qualification_status)} testId="employee-qualification-status">
            {status.qualification_status_label ||
              QUALIFICATION_STATUS_LABELS[status.qualification_status]}
          </Badge>
          <Badge variant={complianceBadgeVariant(status.compliance_status)} testId="employee-compliance-status">
            {status.compliance_status_label}
          </Badge>
          <span class="text-sm text-base-content/60">
            {status.qualification_progress_percent}% qualification progress ·{' '}
            {status.qualification_lessons_completed}/{status.qualification_lessons_total}{' '}
            qualification lessons
          </span>
          {status.qualified_at && (
            <span class="text-sm text-base-content/60">
              · {detail.employee.requalification_required ? 'Previously qualified' : 'Qualified'}{' '}
              {displayDate(status.qualified_at)}
            </span>
          )}
          {detail.employee.requalification_required && (
            <Badge variant="error" size="sm">Requalification Required</Badge>
          )}
          {status.restricted && (
            <Badge variant="warning" size="sm">Production Access Restricted</Badge>
          )}
        </div>

        {saveError && (
          <Alert variant="error" role="alert" testId="employee-save-error">
            {saveError}
            {onClearFeedback && (
              <>
                {' '}
                <button type="button" class="link" onClick={onClearFeedback}>Dismiss</button>
              </>
            )}
          </Alert>
        )}
        {saveSuccess && (
          <Alert variant="success" role="status" testId="employee-save-success">
            {saveSuccess}
            {onClearFeedback && (
              <>
                {' '}
                <button type="button" class="link" onClick={onClearFeedback}>Dismiss</button>
              </>
            )}
          </Alert>
        )}

        {detail.employee.training_required && status.awaiting_configuration && (
          <Alert variant="warning" role="status" data-testid="awaiting-configuration-warning">
            <strong>Awaiting Configuration:</strong> this employee requires qualification,
            but no assigned qualification program is currently published, marked{' '}
            <em>Ready for Qualification</em>, and containing at least one published
            qualification lesson. Assign a ready program or finish configuring and
            declaring the program ready — the employee cannot qualify until then.
          </Alert>
        )}

        <Card>
          <CardBody>
            <CardTitle size="base">Assigned Programs</CardTitle>
            <p class="text-xs text-base-content/60 mt-1">
              Assigning programs does not restrict CRM access or revoke an existing
              qualification. Only the explicit Require Requalification action does.
            </p>
            <div class="mt-2 space-y-2">
              {detail.available_programs.map((program) => (
                <label key={program.id} class="flex flex-wrap items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={selectedProgramIds.includes(program.id)}
                    onChange={() => toggleProgram(program.id)}
                    disabled={isSaving}
                  />
                  <span>{program.title}</span>
                  {!program.is_published && <Badge variant="warning" size="xs">Draft</Badge>}
                  {program.is_ready_for_qualification ? (
                    <Badge variant="success" size="xs">Ready for Qualification</Badge>
                  ) : (
                    <Badge variant="warning" size="xs">Not Ready for Qualification</Badge>
                  )}
                </label>
              ))}
            </div>
            <div class="mt-3">
              <Toggle
                label="Require qualification for production access"
                checked={trainingRequired}
                onChange={setTrainingRequired}
                disabled={isSaving}
                size="sm"
                testId="employee-training-required-toggle"
              />
              <p class="text-xs text-base-content/60 mt-1">
                Programs can be assigned to any employee at any time regardless of this
                setting. When disabled, the employee can still complete assigned programs
                as voluntary / continuing education without access restrictions.
              </p>
            </div>
            <div class="mt-3 flex flex-wrap gap-2">
              <Button
                size="sm"
                loading={isSaving}
                disabled={isSaving}
                onClick={() => void onSavePrograms(selectedProgramIds, trainingRequired)}
                testId="save-employee-programs-btn"
              >
                Save Training Assignment
              </Button>
              <Button
                size="sm"
                variant="warning"
                outline
                loading={isSaving}
                disabled={isSaving}
                onClick={() => setConfirmingRequalification(true)}
                testId="require-requalification-btn"
              >
                Require Requalification
              </Button>
            </div>
            {confirmingRequalification && (
              <div
                class="mt-3 p-3 rounded-box border border-warning space-y-2"
                data-testid="requalification-confirm-panel"
              >
                <Alert variant="warning" role="status">
                  Requiring requalification for <strong>{detail.employee.display_name}</strong>{' '}
                  revokes production access until they complete all qualification
                  requirements again. Historical progress, quiz/assessment attempts,
                  qualification history and continuing education assignments are preserved.
                  Unrelated continuing-education-only or optional programs are not reset.
                </Alert>
                <div class="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="warning"
                    loading={isSaving}
                    disabled={isSaving}
                    onClick={async () => {
                      const ok = await onRequireRequalification(true);
                      if (ok) setConfirmingRequalification(false);
                    }}
                    testId="confirm-requalification-btn"
                  >
                    Confirm Require Requalification
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setConfirmingRequalification(false)}
                    disabled={isSaving}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardBody>
            <CardTitle size="base">Program Progress</CardTitle>
            {detail.assigned_programs.length === 0 ? (
              <EmptyState>No programs assigned.</EmptyState>
            ) : (
              <div class="space-y-3 mt-2">
                {detail.assigned_programs.map((program) => (
                  <div key={program.id} class="p-3 rounded-box bg-base-200">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                      <span class="font-semibold">{program.title}</span>
                      <div class="flex flex-wrap items-center gap-1">
                        {!program.is_ready_for_qualification && (
                          <Badge variant="warning" size="sm">Not Ready for Qualification</Badge>
                        )}
                        <Badge
                          variant={qualificationBadgeVariant(program.status)}
                          size="sm"
                        >
                          {program.status === 'qualified'
                            ? 'Qualified'
                            : program.status === 'awaiting_configuration'
                              ? 'Awaiting Configuration'
                              : program.status === 'not_required'
                                ? 'Not Required'
                                : `${program.qualification_progress_percent ?? program.progress_percent}%`}
                        </Badge>
                      </div>
                    </div>
                    <progress
                      class="progress progress-primary w-full mt-2"
                      value={program.qualification_progress_percent ?? program.progress_percent}
                      max={100}
                    />
                    <div class="text-xs text-base-content/60 mt-1">
                      {program.completed_qualification_lessons ?? program.completed_lessons} /{' '}
                      {program.qualification_lessons ?? program.required_lessons} qualification
                      lessons
                      {typeof program.units_total === 'number'
                        ? ` · ${program.units_completed?.length ?? 0}/${program.units_total} units completed`
                        : ''}
                      {(program.outstanding_continuing_education ?? 0) > 0
                        ? ` · ${program.outstanding_continuing_education} continuing education outstanding`
                        : ''}
                      {(program.overdue_continuing_education ?? 0) > 0
                        ? ` (${program.overdue_continuing_education} overdue)`
                        : ''}
                    </div>
                    {program.units && program.units.length > 0 && (
                      <div class="mt-2 space-y-1">
                        {program.units.map((unit) => (
                          <div key={unit.id} class="flex flex-wrap items-center gap-2 text-xs">
                            <Badge
                              variant={
                                unit.status === 'completed'
                                  ? 'success'
                                  : unit.status === 'current'
                                    ? 'info'
                                    : 'ghost'
                              }
                              size="xs"
                            >
                              {unit.status}
                            </Badge>
                            <span>{unit.title}</span>
                            <span class="text-base-content/50">
                              {unit.completed_qualification_lessons ?? unit.completed_lessons ?? 0}/
                              {unit.qualification_lessons ?? unit.required_lessons ?? 0}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>

        <Card testId="employee-ce-card">
          <CardBody>
            <div class="flex flex-wrap items-center justify-between gap-2">
              <CardTitle size="base">Continuing Education</CardTitle>
              <div class="flex flex-wrap items-center gap-1">
                {overdueCount > 0 && (
                  <Badge variant="error" size="sm">{overdueCount} Overdue</Badge>
                )}
                {status.ce_outstanding_lessons > 0 && (
                  <Badge variant="info" size="sm">
                    {status.ce_outstanding_lessons} Outstanding
                  </Badge>
                )}
              </div>
            </div>
            <p class="text-xs text-base-content/60 mt-1">
              Continuing education never restricts production access. Completing an
              overdue lesson clears the overdue status while preserving the original
              deadline and completion timestamp.
            </p>
            {ceAssignments.length === 0 ? (
              <p class="text-sm text-base-content/50 mt-2">
                No continuing education assignments.
              </p>
            ) : (
              <div class="mt-2 space-y-2">
                {ceAssignments.map((item) => (
                  <CEDeadlineEditorRow
                    key={item.assignment_id}
                    item={item}
                    isSaving={isSaving}
                    onUpdateDeadline={async (assignmentId, deadline) => {
                      if (!onUpdateAssignmentDeadline) return false;
                      return onUpdateAssignmentDeadline(assignmentId, deadline);
                    }}
                  />
                ))}
              </div>
            )}
            {onAssignCELesson && (
              <AssignCELessonSection
                eligibleLessons={detail.eligible_ce_lessons ?? []}
                isSaving={isSaving}
                onAssign={onAssignCELesson}
              />
            )}
          </CardBody>
        </Card>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Card>
            <CardBody>
              <CardTitle size="sm">Outstanding Qualification Lessons</CardTitle>
              {outstandingQualification.length === 0 ? (
                <p class="text-sm text-base-content/50 mt-1">None</p>
              ) : (
                <ul class="list-disc pl-5 text-sm mt-1 space-y-1">
                  {outstandingQualification.map((lesson) => (
                    <li key={String(lesson.id)}>
                      {String(lesson.title)}
                      {lesson.program_title ? (
                        <span class="text-base-content/50"> — {String(lesson.program_title)}</span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>
          <Card>
            <CardBody>
              <CardTitle size="sm">Completed Lessons</CardTitle>
              {detail.completed_lessons.length === 0 ? (
                <p class="text-sm text-base-content/50 mt-1">None</p>
              ) : (
                <ul class="list-disc pl-5 text-sm mt-1 space-y-1">
                  {detail.completed_lessons.map((lesson, idx) => (
                    <li key={`${String(lesson.lesson_id)}-${String(lesson.cycle)}-${idx}`}>
                      {String(lesson.lesson_title || lesson.lesson_id)}
                      {lesson.score_percent != null ? (
                        <span class="text-base-content/50"> — {String(lesson.score_percent)}%</span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>
        </div>

        <Card>
          <CardBody>
            <CardTitle size="base">Quiz Results</CardTitle>
            {detail.quiz_attempts.length === 0 ? (
              <p class="text-sm text-base-content/50 mt-1">No quiz attempts recorded.</p>
            ) : (
              <div class="space-y-1 mt-2 text-sm">
                {detail.quiz_attempts.map((attempt) => (
                  <div key={attempt.id} class="flex flex-wrap items-center gap-2">
                    <Badge variant={attempt.passed ? 'success' : 'error'} size="xs">
                      {attempt.passed ? 'Passed' : 'Failed'}
                    </Badge>
                    <span>{attempt.lesson_title || attempt.lesson_id}</span>
                    <span>· Attempt {attempt.attempt_number}</span>
                    <span class="font-semibold">{attempt.score_percent}%</span>
                    <span class="text-base-content/50">
                      {attempt.completed_at ? new Date(attempt.completed_at).toLocaleString() : ''}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardBody>
            <CardTitle size="base">Practical Assessment Results</CardTitle>
            {detail.assessment_attempts.length === 0 ? (
              <p class="text-sm text-base-content/50 mt-1">No practical assessment attempts recorded.</p>
            ) : (
              <div class="space-y-2 mt-2 text-sm">
                {detail.assessment_attempts.map((attempt) => (
                  <div key={attempt.id} class="p-2 rounded-box bg-base-200">
                    <div class="flex flex-wrap items-center gap-2">
                      <Badge variant={attempt.passed ? 'success' : 'error'} size="xs">
                        {attempt.passed ? 'Passed' : 'Failed'}
                      </Badge>
                      <span class="font-medium">{attempt.lesson_title || attempt.lesson_id}</span>
                      <span class="text-base-content/50">
                        {attempt.completed_at ? new Date(attempt.completed_at).toLocaleString() : ''}
                      </span>
                    </div>
                    {attempt.outcomes.length > 0 && (
                      <ul class="list-disc pl-5 mt-1 text-xs">
                        {attempt.outcomes.map((outcome) => (
                          <li key={outcome.id}>
                            {outcome.passed ? '✓' : '✗'} {outcome.description || outcome.id}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>

        {detail.qualification_history.length > 0 && (
          <Card>
            <CardBody>
              <CardTitle size="base">Qualification History</CardTitle>
              <div class="mt-2 space-y-1 text-sm">
                {detail.qualification_history.map((q) => (
                  <div key={q.id} class="flex flex-wrap items-center gap-2">
                    <Badge
                      variant={q.qualification_type === 'requalification_required' ? 'warning' : 'success'}
                      size="xs"
                    >
                      {q.qualification_type === 'requalification_required'
                        ? 'Requalification Required'
                        : q.qualification_type}
                    </Badge>
                    <span>{new Date(q.qualified_at).toLocaleString()}</span>
                    {q.note && <span class="text-base-content/50">— {q.note}</span>}
                  </div>
                ))}
              </div>
            </CardBody>
          </Card>
        )}
      </div>
    </Modal>
  );
}

// ── Main presenter ───────────────────────────────────────────────────────

function publishedQualificationLessonCount(program: AcademyAdminProgram): number {
  return program.units.reduce((count, unit) => {
    if (unit.is_archived || !unit.is_published) return count;
    return (
      count +
      (unit.lessons || []).filter(
        (lesson) =>
          !lesson.is_archived &&
          lesson.is_published &&
          lesson.requirement_type === 'qualification',
      ).length
    );
  }, 0);
}

function draftLessonCountFor(program: AcademyAdminProgram): number {
  return program.units.reduce(
    (count, unit) =>
      count +
      (unit.lessons || []).filter((lesson) => !lesson.is_archived && !lesson.is_published).length,
    0,
  );
}

function lessonCountFor(program: AcademyAdminProgram): number {
  return program.units.reduce((count, unit) => count + (unit.lessons || []).length, 0);
}

function ProgramReadinessAlerts({ program }: { program: AcademyAdminProgram }) {
  const publishedQualificationCount = publishedQualificationLessonCount(program);
  return (
    <>
      {program.is_published && !program.is_ready_for_qualification && !program.is_archived && (
        <Alert variant="warning" className="mt-3" role="status">
          Published but not ready for qualification. New mandatory employees assigned to this
          program will remain <strong>Awaiting Configuration</strong> until you publish at least
          one qualification lesson and declare the program ready.
        </Alert>
      )}
      {program.is_ready_for_qualification && publishedQualificationCount === 0 && (
        <Alert variant="error" className="mt-3" role="alert">
          This program is marked ready for qualification but has no published qualification
          lessons. Employees cannot qualify until at least one qualification lesson is published
          in a published unit.
        </Alert>
      )}
    </>
  );
}

function UnitChevron({ open }: { open: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      class={`w-4 h-4 transition-transform ${open ? 'rotate-90' : ''}`}
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      <path d="m9 6 6 6-6 6" />
    </svg>
  );
}

export function TrainingAdminPresenter(props: UseAcademyAdminResult) {
  const {
    programs,
    employees,
    catalog,
    isLoading,
    error,
    actionError,
    actionSuccess,
    clearActionError,
    clearActionSuccess,
    isSaving,
    createProgram,
    updateProgram,
    reorderPrograms,
    createUnit,
    updateUnit,
    reorderUnits,
    createLesson,
    updateLesson,
    reorderLessons,
    selectedEmployee,
    isEmployeeLoading,
    employeeError,
    employeeSaveError,
    employeeSaveSuccess,
    clearEmployeeSaveFeedback,
    selectEmployee,
    clearSelectedEmployee,
    setEmployeePrograms,
    requireRequalification,
    assignCELesson,
    updateAssignmentDeadline,
    getLessonPublishImpact,
  } = props;

  const [tab, setTab] = useState<'curriculum' | 'employees'>('curriculum');
  const [managedProgramId, setManagedProgramId] = useState<string | null>(null);
  const [expandedUnits, setExpandedUnits] = useState<Set<string>>(() => new Set());
  const [programModal, setProgramModal] = useState<{ open: boolean; program: AcademyAdminProgram | null }>({
    open: false,
    program: null,
  });
  const [unitModal, setUnitModal] = useState<{ open: boolean; programId: string; unit: AcademyAdminUnit | null }>({
    open: false,
    programId: '',
    unit: null,
  });
  const [lessonModal, setLessonModal] = useState<{
    open: boolean;
    unitId: string;
    programId: string;
    lesson: AcademyAdminLesson | null;
  }>({ open: false, unitId: '', programId: '', lesson: null });

  const managedProgram = managedProgramId
    ? programs.find((program) => program.id === managedProgramId) ?? null
    : null;
  const activeProgramForLesson = programs.find((p) => p.id === lessonModal.programId) ?? null;

  useEffect(() => {
    if (managedProgramId && !isLoading && programs.length > 0 && !managedProgram) {
      setManagedProgramId(null);
    }
  }, [managedProgramId, isLoading, programs, managedProgram]);

  const toggleUnitExpanded = (unitId: string) => {
    setExpandedUnits((prev) => {
      const next = new Set(prev);
      if (next.has(unitId)) next.delete(unitId);
      else next.add(unitId);
      return next;
    });
  };

  const openProgramEditor = (program: AcademyAdminProgram) => {
    setManagedProgramId(program.id);
    setExpandedUnits(new Set());
  };

  const renderProgramMenuItems = (program: AcademyAdminProgram, programIndex: number) => (
    <>
      <MenuItem
        onClick={() => setProgramModal({ open: true, program })}
        disabled={isSaving}
        testId={`edit-program-${program.id}`}
      >
        Edit program details
      </MenuItem>
      <MenuItem
        onClick={() => void updateProgram(program.id, { is_published: !program.is_published })}
        disabled={isSaving}
        testId={`toggle-publish-program-${program.id}`}
      >
        {program.is_published ? 'Unpublish program' : 'Publish program'}
      </MenuItem>
      <MenuItem
        onClick={() =>
          void updateProgram(program.id, {
            is_ready_for_qualification: !program.is_ready_for_qualification,
          })
        }
        disabled={isSaving}
        testId={`toggle-readiness-${program.id}`}
      >
        {program.is_ready_for_qualification
          ? 'Withdraw qualification readiness'
          : 'Mark ready for qualification'}
      </MenuItem>
      <MenuItem
        onClick={() => void updateProgram(program.id, { is_archived: !program.is_archived })}
        disabled={isSaving}
        testId={`archive-program-${program.id}`}
      >
        {program.is_archived ? 'Restore program' : 'Archive program'}
      </MenuItem>
      <MenuItem
        onClick={() =>
          void reorderPrograms(moveItem(programs, programIndex, -1).map((p) => p.id))
        }
        disabled={programIndex === 0 || isSaving}
        testId={`move-program-up-${program.id}`}
      >
        Move up
      </MenuItem>
      <MenuItem
        onClick={() =>
          void reorderPrograms(moveItem(programs, programIndex, 1).map((p) => p.id))
        }
        disabled={programIndex === programs.length - 1 || isSaving}
        testId={`move-program-down-${program.id}`}
      >
        Move down
      </MenuItem>
    </>
  );

  const renderUnitMenuItems = (
    program: AcademyAdminProgram,
    unit: AcademyAdminUnit,
    unitIndex: number,
  ) => (
    <>
      <MenuItem
        onClick={() => setUnitModal({ open: true, programId: program.id, unit })}
        disabled={isSaving}
        testId={`edit-unit-${unit.id}`}
      >
        Edit unit
      </MenuItem>
      <MenuItem
        onClick={() => void updateUnit(unit.id, { is_published: !unit.is_published })}
        disabled={isSaving}
        testId={`toggle-publish-unit-${unit.id}`}
      >
        {unit.is_published ? 'Unpublish unit' : 'Publish unit'}
      </MenuItem>
      <MenuItem
        onClick={() => void updateUnit(unit.id, { is_archived: !unit.is_archived })}
        disabled={isSaving}
        testId={`archive-unit-${unit.id}`}
      >
        {unit.is_archived ? 'Restore unit' : 'Archive unit'}
      </MenuItem>
      <MenuItem
        onClick={() =>
          void reorderUnits(moveItem(program.units, unitIndex, -1).map((u) => u.id))
        }
        disabled={unitIndex === 0 || isSaving}
        testId={`move-unit-up-${unit.id}`}
      >
        Move up
      </MenuItem>
      <MenuItem
        onClick={() =>
          void reorderUnits(moveItem(program.units, unitIndex, 1).map((u) => u.id))
        }
        disabled={unitIndex === program.units.length - 1 || isSaving}
        testId={`move-unit-down-${unit.id}`}
      >
        Move down
      </MenuItem>
    </>
  );

  const renderLessonMenuItems = (
    unit: AcademyAdminUnit,
    lesson: AcademyAdminLesson,
    lessonIndex: number,
  ) => (
    <>
      <MenuItem
        onClick={() => void updateLesson(lesson.id, { is_published: !lesson.is_published })}
        disabled={isSaving}
        testId={`toggle-publish-lesson-${lesson.id}`}
      >
        {lesson.is_published ? 'Unpublish lesson' : 'Publish lesson'}
      </MenuItem>
      <MenuItem
        onClick={() => void updateLesson(lesson.id, { is_archived: !lesson.is_archived })}
        disabled={isSaving}
        testId={`archive-lesson-${lesson.id}`}
      >
        {lesson.is_archived ? 'Restore lesson' : 'Archive lesson'}
      </MenuItem>
      <MenuItem
        onClick={() =>
          void reorderLessons(moveItem(unit.lessons, lessonIndex, -1).map((l) => l.id))
        }
        disabled={lessonIndex === 0 || isSaving}
        testId={`move-lesson-up-${lesson.id}`}
      >
        Move up
      </MenuItem>
      <MenuItem
        onClick={() =>
          void reorderLessons(moveItem(unit.lessons, lessonIndex, 1).map((l) => l.id))
        }
        disabled={lessonIndex === unit.lessons.length - 1 || isSaving}
        testId={`move-lesson-down-${lesson.id}`}
      >
        Move down
      </MenuItem>
    </>
  );

  const renderProgramEditor = (program: AcademyAdminProgram, programIndex: number) => {
    const publishedQualificationCount = publishedQualificationLessonCount(program);
    const draftLessonCount = draftLessonCountFor(program);
    const lessonCount = lessonCountFor(program);
    return (
      <div class="space-y-4 mt-4" data-testid={`program-editor-${program.id}`}>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <Button
            variant="ghost"
            outline
            size="sm"
            onClick={() => setManagedProgramId(null)}
            testId="back-to-programs-btn"
          >
            ← All Programs
          </Button>
          <div class="flex flex-wrap items-center gap-1">
            <Link href={`/training/admin/preview/programs/${program.id}`}>
              <Button
                variant="ghost"
                size="sm"
                outline
                testId={`preview-program-${program.id}`}
              >
                Preview Program
              </Button>
            </Link>
            <Button
              variant="ghost"
              size="sm"
              outline
              onClick={() => setProgramModal({ open: true, program })}
              disabled={isSaving}
              testId="edit-program-details-btn"
            >
              Edit details
            </Button>
            <Button
              size="sm"
              onClick={() =>
                setUnitModal({ open: true, programId: program.id, unit: null })
              }
              disabled={isSaving}
              testId="add-unit-btn"
            >
              + Add Unit
            </Button>
            <ActionMenu label="Program actions" testId={`program-menu-${program.id}`}>
              {renderProgramMenuItems(program, programIndex)}
            </ActionMenu>
          </div>
        </div>

        <Card testId={`admin-program-${program.id}`}>
          <CardBody>
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-2">
                  <CardTitle size="lg">{program.title}</CardTitle>
                  <Badge
                    variant={statusVariant(program.is_published, program.is_archived)}
                    size="sm"
                  >
                    {program.is_archived ? 'Archived' : program.is_published ? 'Published' : 'Draft'}
                  </Badge>
                  <Badge
                    variant={program.is_ready_for_qualification ? 'success' : 'warning'}
                    size="sm"
                    testId={`program-readiness-badge-${program.id}`}
                  >
                    {program.is_ready_for_qualification
                      ? 'Ready for Qualification'
                      : 'Not Ready for Qualification'}
                  </Badge>
                  {program.is_ready_for_qualification && publishedQualificationCount === 0 && (
                    <Badge variant="error" size="sm">
                      0 published qualification lessons
                    </Badge>
                  )}
                  {draftLessonCount > 0 && (
                    <Badge variant="ghost" size="sm">
                      {draftLessonCount} draft lesson{draftLessonCount === 1 ? '' : 's'}
                    </Badge>
                  )}
                </div>
                {program.description && (
                  <p class="text-sm text-base-content/60 mt-1">{program.description}</p>
                )}
                <div class="mt-2 flex flex-wrap items-center gap-2 text-xs text-base-content/60">
                  <span>{program.units.length} unit{program.units.length === 1 ? '' : 's'}</span>
                  <span aria-hidden="true">·</span>
                  <span>{lessonCount} lesson{lessonCount === 1 ? '' : 's'}</span>
                  <span aria-hidden="true">·</span>
                  <span>{publishedQualificationCount} published qualification lesson{publishedQualificationCount === 1 ? '' : 's'}</span>
                </div>
              </div>
            </div>

            <ProgramReadinessAlerts program={program} />

            <div class="mt-4 space-y-2">
              {program.units.length === 0 ? (
                <EmptyState>
                  No units yet. Add a unit to start building this program.
                </EmptyState>
              ) : (
                program.units.map((unit, unitIndex) => {
                  const expanded = expandedUnits.has(unit.id);
                  const unitLessons = unit.lessons || [];
                  return (
                    <div
                      key={unit.id}
                      class="rounded-box bg-base-200 border border-base-300"
                      data-testid={`admin-unit-${unit.id}`}
                    >
                      <div class="flex flex-wrap items-start justify-between gap-2 p-3">
                        <button
                          type="button"
                          class="flex items-start gap-2 text-left flex-1 min-w-0"
                          onClick={() => toggleUnitExpanded(unit.id)}
                          aria-expanded={expanded}
                          data-testid={`unit-toggle-${unit.id}`}
                        >
                          <span class="mt-0.5 text-base-content/60">
                            <UnitChevron open={expanded} />
                          </span>
                          <span class="min-w-0">
                            <span class="flex flex-wrap items-center gap-2">
                              <span class="font-semibold">{unit.title}</span>
                              <Badge
                                variant={statusVariant(unit.is_published, unit.is_archived)}
                                size="xs"
                              >
                                {unit.is_archived
                                  ? 'Archived'
                                  : unit.is_published
                                    ? 'Published'
                                    : 'Draft'}
                              </Badge>
                              <Badge variant="ghost" size="xs">
                                {unitLessons.length} lesson{unitLessons.length === 1 ? '' : 's'}
                              </Badge>
                            </span>
                            {unit.description && (
                              <span class="block text-xs text-base-content/60 mt-1">
                                {unit.description}
                              </span>
                            )}
                          </span>
                        </button>
                        <div class="flex flex-wrap items-center gap-1">
                          <Button
                            variant="ghost"
                            size="xs"
                            outline
                            onClick={() => {
                              setExpandedUnits((prev) => new Set(prev).add(unit.id));
                              setLessonModal({
                                open: true,
                                unitId: unit.id,
                                programId: program.id,
                                lesson: null,
                              });
                            }}
                            disabled={isSaving}
                            testId={`add-lesson-${unit.id}`}
                          >
                            + Lesson
                          </Button>
                          <ActionMenu label="Unit actions" testId={`unit-menu-${unit.id}`}>
                            {renderUnitMenuItems(program, unit, unitIndex)}
                          </ActionMenu>
                        </div>
                      </div>

                      {expanded && (
                        <div class="px-3 pb-3 space-y-2" data-testid={`unit-lessons-${unit.id}`}>
                          {unitLessons.length === 0 ? (
                            <p class="text-xs text-base-content/50 px-1 py-2">
                              No lessons in this unit yet. Use Add Lesson to create one.
                            </p>
                          ) : (
                            unitLessons.map((lesson, lessonIndex) => (
                              <div
                                key={lesson.id}
                                class="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-box bg-base-100 border border-base-300"
                                data-testid={`admin-lesson-${lesson.id}`}
                              >
                                <div class="flex flex-wrap items-center gap-2 min-w-0">
                                  <span class="text-sm font-medium">{lesson.title}</span>
                                  <Badge variant="ghost" size="xs">
                                    {LESSON_TYPE_LABELS[lesson.lesson_type] ?? lesson.lesson_type}
                                  </Badge>
                                  <Badge
                                    variant={requirementBadgeVariant(lesson.requirement_type)}
                                    size="xs"
                                    testId={`lesson-requirement-badge-${lesson.id}`}
                                  >
                                    {REQUIREMENT_TYPE_LABELS[
                                      lesson.requirement_type as RequirementType
                                    ] ?? lesson.requirement_type}
                                  </Badge>
                                  <Badge
                                    variant={statusVariant(lesson.is_published, lesson.is_archived)}
                                    size="xs"
                                  >
                                    {lesson.is_archived
                                      ? 'Archived'
                                      : lesson.is_published
                                        ? 'Published'
                                        : 'Draft'}
                                  </Badge>
                                  {lesson.requirement_type !== 'optional' && (
                                    <Badge variant="ghost" size="xs">
                                      {lesson.deadline_mode === 'none' || !lesson.deadline_mode
                                        ? 'No deadline'
                                        : lesson.deadline_mode === 'fixed'
                                          ? `Deadline ${lesson.deadline_date ?? '—'}`
                                          : `${lesson.deadline_days ?? '—'} days after assignment`}
                                    </Badge>
                                  )}
                                  {lesson.requirement_type === 'continuing_education' &&
                                    lesson.assign_to_future_enrollees && (
                                      <Badge variant="info" size="xs">
                                        Future enrollees
                                      </Badge>
                                    )}
                                  {lesson.estimated_minutes ? (
                                    <span class="text-xs text-base-content/50">
                                      {lesson.estimated_minutes} min
                                    </span>
                                  ) : null}
                                </div>
                                <div class="flex flex-wrap items-center gap-1">
                                  <Button
                                    variant="ghost"
                                    size="xs"
                                    outline
                                    onClick={() =>
                                      setLessonModal({
                                        open: true,
                                        unitId: unit.id,
                                        programId: program.id,
                                        lesson,
                                      })
                                    }
                                    disabled={isSaving}
                                    testId={`edit-lesson-${lesson.id}`}
                                  >
                                    Edit
                                  </Button>
                                  <Link href={`/training/admin/preview/lessons/${lesson.id}`}>
                                    <Button
                                      variant="ghost"
                                      size="xs"
                                      outline
                                      disabled={isSaving}
                                      testId={`preview-lesson-${lesson.id}`}
                                    >
                                      Preview
                                    </Button>
                                  </Link>
                                  <ActionMenu
                                    label="Lesson actions"
                                    testId={`lesson-menu-${lesson.id}`}
                                  >
                                    {renderLessonMenuItems(unit, lesson, lessonIndex)}
                                  </ActionMenu>
                                </div>
                              </div>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </CardBody>
        </Card>
      </div>
    );
  };

  const renderProgramDirectory = () => (
    <div class="mt-4">
      <div class="flex flex-wrap items-center justify-between gap-2 mb-3">
        <p class="text-sm text-base-content/60">
          {programs.length} program{programs.length === 1 ? '' : 's'} · select Manage Program to
          edit its curriculum.
        </p>
        <Button
          onClick={() => setProgramModal({ open: true, program: null })}
          testId="new-program-btn"
        >
          + New Program
        </Button>
      </div>
      {programs.length === 0 ? (
        <EmptyState>
          No training programs exist yet. Create one to begin authoring curriculum.
        </EmptyState>
      ) : (
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4" data-testid="program-directory">
          {programs.map((program, programIndex) => {
            const publishedQualificationCount = publishedQualificationLessonCount(program);
            const draftLessonCount = draftLessonCountFor(program);
            return (
              <Card key={program.id} testId={`admin-program-${program.id}`} className="h-full">
                <CardBody class="flex flex-col h-full">
                  <div class="flex flex-wrap items-start justify-between gap-2">
                    <div class="min-w-0">
                      <div class="flex flex-wrap items-center gap-2">
                        <CardTitle size="base">{program.title}</CardTitle>
                        <Badge
                          variant={statusVariant(program.is_published, program.is_archived)}
                          size="sm"
                        >
                          {program.is_archived
                            ? 'Archived'
                            : program.is_published
                              ? 'Published'
                              : 'Draft'}
                        </Badge>
                        <Badge
                          variant={program.is_ready_for_qualification ? 'success' : 'warning'}
                          size="sm"
                          testId={`program-readiness-badge-${program.id}`}
                        >
                          {program.is_ready_for_qualification
                            ? 'Ready for Qualification'
                            : 'Not Ready for Qualification'}
                        </Badge>
                        {program.is_ready_for_qualification &&
                          publishedQualificationCount === 0 && (
                            <Badge variant="error" size="sm">
                              0 published qualification lessons
                            </Badge>
                          )}
                      </div>
                      {program.description && (
                        <p class="text-sm text-base-content/60 mt-1">{program.description}</p>
                      )}
                    </div>
                  </div>

                  <div class="mt-3 flex flex-wrap items-center gap-2 text-sm text-base-content/60">
                    <span>
                      {program.units.length} unit{program.units.length === 1 ? '' : 's'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {lessonCountFor(program)} lesson
                      {lessonCountFor(program) === 1 ? '' : 's'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {publishedQualificationCount} published qualification lesson
                      {publishedQualificationCount === 1 ? '' : 's'}
                    </span>
                    {draftLessonCount > 0 && (
                      <Badge variant="ghost" size="xs">
                        {draftLessonCount} draft lesson{draftLessonCount === 1 ? '' : 's'}
                      </Badge>
                    )}
                  </div>

                  <div class="mt-auto pt-4 flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      onClick={() => openProgramEditor(program)}
                      testId={`manage-program-${program.id}`}
                    >
                      Manage Program
                    </Button>
                    <Link href={`/training/admin/preview/programs/${program.id}`}>
                      <Button
                        variant="ghost"
                        size="sm"
                        outline
                        disabled={isSaving}
                        testId={`preview-program-${program.id}`}
                      >
                        Preview
                      </Button>
                    </Link>
                    <ActionMenu label="Program actions" testId={`program-menu-${program.id}`}>
                      {renderProgramMenuItems(program, programIndex)}
                    </ActionMenu>
                  </div>
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );

  return (
    <div data-testid="training-admin-page">
      <PageHeader
        title="Academy Administration"
        subtitle="Manage curriculum, publishing, enrollments, and employee training results"
        actions={
          <div class="flex flex-wrap items-center gap-2">
            <Link href="/training">
              <Button variant="ghost" outline>Back to Academy</Button>
            </Link>
          </div>
        }
      />

      <div class="tabs tabs-boxed mt-4 w-fit" role="tablist">
        <button
          type="button"
          role="tab"
          class={`tab ${tab === 'curriculum' ? 'tab-active' : ''}`}
          onClick={() => setTab('curriculum')}
          data-testid="academy-tab-curriculum"
        >
          Curriculum
        </button>
        <button
          type="button"
          role="tab"
          class={`tab ${tab === 'employees' ? 'tab-active' : ''}`}
          onClick={() => setTab('employees')}
          data-testid="academy-tab-employees"
        >
          Employee Progress
        </button>
      </div>

      {error && (
        <Alert variant="error" className="mt-4" role="alert">
          {error}
        </Alert>
      )}
      {actionError && (
        <Alert variant="error" className="mt-4" role="alert" testId="academy-admin-error">
          {actionError}{' '}
          <button type="button" class="link" onClick={clearActionError}>Dismiss</button>
        </Alert>
      )}
      {actionSuccess && (
        <Alert variant="success" className="mt-4" role="status" testId="academy-admin-success">
          {actionSuccess}{' '}
          <button type="button" class="link" onClick={clearActionSuccess}>Dismiss</button>
        </Alert>
      )}

      {isLoading ? (
        <div class="flex justify-center py-16">
          <span class="loading loading-spinner loading-lg text-primary"></span>
        </div>
      ) : tab === 'curriculum' ? (
        managedProgram ? (
          renderProgramEditor(managedProgram, programs.findIndex((p) => p.id === managedProgram.id))
        ) : (
          renderProgramDirectory()
        )
      ) : (
        <div class="mt-4">
          {(isEmployeeLoading || isSaving) && (
            <progress class="progress progress-primary w-full mb-2" />
          )}
          <div class="bg-base-100 rounded-box shadow-sm">
            <DataTable
              framed
              head={
                <>
                  <th>Employee</th>
                  <th>Role</th>
                  <th>Training Status</th>
                  <th>Qualification Progress</th>
                  <th>Qualified</th>
                  <th>Actions</th>
                </>
              }
            >
              {employees.length === 0 ? (
                <TableEmptyRow colSpan={6} message="No employees found." />
              ) : (
                employees.map((employee: AcademyEmployeeTrainingRow) => (
                  <tr key={employee.id}>
                    <td class="font-medium">{employee.display_name}</td>
                    <td>{employee.role}</td>
                    <td>
                      <Badge variant={trainingRowBadgeVariant(employee)} size="sm">
                        {employee.training_display_label}
                      </Badge>
                    </td>
                    <td>
                      {employee.qualification_status === 'not_required'
                        ? '—'
                        : `${employee.qualification_progress_percent}% (${employee.qualification_lessons_completed}/${employee.qualification_lessons_total})`}
                    </td>
                    <td>
                      {employee.training_qualified_at
                        ? displayDate(employee.training_qualified_at)
                        : '—'}
                    </td>
                    <td>
                      <Button
                        variant="ghost"
                        size="xs"
                        outline
                        onClick={() => void selectEmployee(employee.id)}
                        testId={`view-training-${employee.id}`}
                      >
                        View
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </DataTable>
          </div>
          {employeeError && (
            <Alert variant="error" className="mt-4" role="alert">{employeeError}</Alert>
          )}
        </div>
      )}

      <ProgramModal
        open={programModal.open}
        program={programModal.program}
        isSaving={isSaving}
        onClose={() => setProgramModal({ open: false, program: null })}
        onSave={async (payload) => {
          if (programModal.program) {
            return updateProgram(programModal.program.id, payload);
          }
          return createProgram(payload);
        }}
      />

      <UnitModal
        open={unitModal.open}
        unit={unitModal.unit}
        isSaving={isSaving}
        onClose={() => setUnitModal({ open: false, programId: '', unit: null })}
        onSave={async (payload) => {
          if (unitModal.unit) {
            return updateUnit(unitModal.unit.id, payload);
          }
          return createUnit({ program_id: unitModal.programId, ...payload });
        }}
      />

      <AcademyLessonEditorModal
        open={lessonModal.open}
        unitId={lessonModal.unitId}
        program={activeProgramForLesson}
        lesson={lessonModal.lesson}
        catalog={catalog}
        isSaving={isSaving}
        onClose={() => setLessonModal({ open: false, unitId: '', programId: '', lesson: null })}
        onSave={async (payload, quiz) => {
          if (lessonModal.lesson) {
            return updateLesson(lessonModal.lesson.id, payload, quiz);
          }
          return createLesson({ ...payload, unit_id: lessonModal.unitId }, quiz);
        }}
        getPublishImpact={getLessonPublishImpact}
      />

      {selectedEmployee && (
        <AcademyEmployeeDetailModal
          detail={selectedEmployee}
          isSaving={isSaving}
          saveError={employeeSaveError}
          saveSuccess={employeeSaveSuccess}
          onClearFeedback={clearEmployeeSaveFeedback}
          onClose={clearSelectedEmployee}
          onSavePrograms={(programIds, trainingRequired) =>
            setEmployeePrograms(selectedEmployee.employee.id, programIds, trainingRequired)
          }
          onRequireRequalification={(confirm) =>
            requireRequalification(selectedEmployee.employee.id, confirm)
          }
          onAssignCELesson={(lessonId, deadline) =>
            assignCELesson(selectedEmployee.employee.id, lessonId, deadline)
          }
          onUpdateAssignmentDeadline={(assignmentId, deadline) =>
            updateAssignmentDeadline(selectedEmployee.employee.id, assignmentId, deadline)
          }
        />
      )}
    </div>
  );
}
