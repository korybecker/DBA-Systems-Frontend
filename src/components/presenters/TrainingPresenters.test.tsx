/**
 * frontend/src/components/presenters/TrainingPresenters.test.tsx
 *
 * DBA Academy frontend contract tests:
 *   1. /training homepage shows overall completion, programs, completed/current/
 *      upcoming units, qualification state, awaiting-configuration message and
 *      a resume action.
 *   2. Lesson view quiz does not pre-seed answers, requires a selection before
 *      submit, and renders backend feedback / retake action.
 *   3. Practical workbench emits semantic actions, shows corrective feedback,
 *      and supports reset (Training Mode indicator always visible).
 *   4. Team Management replaces Claimed Lists with the Training column and
 *      opens training details when the status is selected.
 *   5. Training-restricted shell hides production nav and shows Training Mode.
 *   6. isTrainingRestricted auth computed and admin/existing-account exemptions.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/preact';

import { TrainingHomePresenter } from './TrainingHomePresenter';
import { TrainingLessonPresenter } from './TrainingLessonPresenter';
import { PracticalWorkbench } from '../common/PracticalWorkbench';
import { AdminTeamPresenter } from './AdminTeamPresenter';
import { Layout } from '../Layout';
import { authState, isTrainingRestricted } from '../../lib/auth';
import type {
  AcademyHome,
  AcademyLessonDetail,
  AcademyPracticalWorkspace,
  AcademyQuizSubmitResult,
} from '../../lib/academy';

const baseHome: AcademyHome = {
  training_required: true,
  qualification_required: true,
  qualification_status: 'in_progress',
  qualification_status_label: 'In Progress',
  qualification_progress_percent: 45,
  qualification_lessons_total: 10,
  qualification_lessons_completed: 4,
  qualified: false,
  qualified_at: null,
  requalification_required: false,
  awaiting_configuration: false,
  configured: true,
  restricted: true,
  compliance_status: 'not_applicable',
  compliance_status_label: 'Not Applicable',
  ce_total_lessons: 0,
  ce_completed_lessons: 0,
  ce_outstanding_lessons: 0,
  ce_overdue_lessons: 0,
  ce_progress_percent: 0,
  ce_upcoming_deadlines: [],
  continuing_education: [],
  training_display_label: 'Initial Training — 45%',
  resume_lesson_id: 'lesson-2',
  resume_program_id: 'program-1',
  programs: [
    {
      id: 'program-1',
      title: 'Company Fundamentals',
      description: 'Core company knowledge.',
      display_order: 0,
      is_published: true,
      is_ready_for_qualification: true,
      required_lessons: 10,
      completed_lessons: 4,
      progress_percent: 45,
      qualification_lessons: 10,
      completed_qualification_lessons: 4,
      qualification_progress_percent: 45,
      continuing_education_lessons: 0,
      completed_continuing_education_lessons: 0,
      outstanding_continuing_education: 0,
      overdue_continuing_education: 0,
      optional_lessons: 1,
      completed_optional_lessons: 0,
      status: 'in_progress',
      configured: true,
      units_completed: [
        { id: 'unit-1', title: 'Company Overview', description: '', display_order: 0, lessons: [], status: 'completed' },
      ],
      current_units: [
        { id: 'unit-2', title: 'Mission, Vision and Core Values', description: '', display_order: 1, lessons: [], status: 'current' },
      ],
      upcoming_units: [
        { id: 'unit-3', title: 'Organizational Structure', description: '', display_order: 2, lessons: [], status: 'upcoming' },
      ],
      units: [
        {
          id: 'unit-2',
          title: 'Mission, Vision and Core Values',
          description: '',
          display_order: 1,
          status: 'current',
          lessons: [
            {
              id: 'lesson-2',
              title: 'Essential Calling Procedures',
              lesson_type: 'text',
              requirement_type: 'qualification',
              effective_requirement_type: 'qualification',
              is_completed: false,
              is_available: true,
              is_locked: false,
            },
          ],
        },
      ],
      units_total: 3,
    },
  ],
};

const baseDetail: AcademyLessonDetail = {
  id: 'lesson-1',
  title: 'Quiz Lesson',
  description: '',
  lesson_type: 'quiz',
  display_order: 0,
  requirement_type: 'qualification',
  requirement_type_label: 'Qualification',
  effective_requirement_type: 'qualification',
  effective_requirement_type_label: 'Qualification',
  qualification_retained: false,
  estimated_minutes: null,
  completion_requirement: 'pass_quiz',
  passing_score: 80,
  prerequisite_lesson_id: null,
  unit: { id: 'unit-1', title: 'Unit One', description: '', display_order: 0 },
  program: { id: 'program-1', title: 'Company Fundamentals', description: '' },
  is_published: true,
  is_draft: false,
  preview: false,
  read_only_preview: false,
  is_locked: false,
  lock_reason: null,
  is_available: true,
  is_completed: false,
  in_progress: false,
  completion: { status: 'not_started' },
  previous_lesson: null,
  next_lesson: null,
  training_status: baseHome,
  content: {
    instructions: 'Answer all questions.',
    passing_score: 80,
    questions: [
      {
        id: 'q1',
        question_type: 'multiple_choice',
        prompt: 'What is the correct answer?',
        points: 1,
        options: [
          { id: 'o1', label: 'Correct' },
          { id: 'o2', label: 'Wrong' },
        ],
      },
    ],
    attempts: [],
    attempts_count: 0,
    best_score: null,
    passed_before: false,
  },
};

const baseWorkspace: AcademyPracticalWorkspace = {
  lesson_id: 'lesson-poc',
  lesson_type: 'exercise',
  title: 'Practice: Agent Follow-Up Workflow',
  program: { id: 'program-1', title: 'Acquisitions Representative Training' },
  unit: { id: 'unit-p', title: 'Practical Qualification' },
  is_completed: false,
  completion: { status: 'not_started' },
  training_status: baseHome,
  scenario: 'Practice the agent follow-up workflow.',
  steps: [
    { index: 0, id: 'select_list', instruction: 'Select the Training: Agent Outreach list.', expected_actions: ['select_agent_list'], highlight: 'list-picker' },
  ],
  total_steps: 1,
  current_step_index: 0,
  current_step: {
    index: 0,
    id: 'select_list',
    instruction: 'Select the Training: Agent Outreach list.',
    expected_actions: ['select_agent_list'],
    highlight: 'list-picker',
  },
  steps_completed: 0,
  completed: false,
  configured: true,
  sandbox: {
    sandbox_organization_id: 'training-sandbox-op-1',
    lists: [
      { id: 'list-1', key: 'agent_outreach', name: 'Training: Agent Outreach', list_type: 'AGENT' },
      { id: 'list-2', key: 'agent_nurture', name: 'Training: Agent Nurture', list_type: 'AGENT' },
    ],
    agents: [
      {
        id: 'agent-1',
        key: 'marcus_reed',
        full_name: 'Marcus Reed',
        phone: '+15550101101',
        email: null,
        email_status: 'unknown',
        notes: '',
        connection_status: 'Cold',
        list_id: 'list-1',
        list_key: 'agent_outreach',
        brokerage: 'Training Realty',
      },
    ],
    leads: [],
    events: [],
    state: {},
  },
};

function lessonProps(overrides: Partial<Parameters<typeof TrainingLessonPresenter>[0]> = {}) {
  return {
    detail: baseDetail,
    workspace: null,
    isLoading: false,
    error: null,
    actionError: null,
    practicalFeedback: null,
    quizResult: null,
    assessmentResult: null,
    isBusy: false,
    isResetting: false,
    acknowledge: vi.fn(async () => null),
    submitQuiz: vi.fn(async () => {}),
    clearQuizResult: vi.fn(),
    submitAction: vi.fn(async () => {}),
    resetWorkspace: vi.fn(async () => {}),
    submitAssessment: vi.fn(async () => {}),
    clearAssessmentResult: vi.fn(),
    ...overrides,
  };
}

const teamBaseProps = {
  employees: [],
  managerOptions: [],
  isLoading: false,
  error: null,
  currentUserId: null,
  recordingsEnabled: true,
  isSavingRecordings: false,
  setRecordingsEnabled: vi.fn(async () => {}),
  autoTtsVoicemailEnabled: true,
  voicemailTtsMessage: 'Script',
  isSavingVoicemail: false,
  setAutoTtsVoicemail: vi.fn(async () => {}),
  saveVoicemailMessage: vi.fn(async () => {}),
  offlineForwardNumber: '',
  isSavingOfflineForward: false,
  saveOfflineForwardNumber: vi.fn(async () => {}),
  isCreateModalOpen: false,
  openCreateModal: vi.fn(),
  closeCreateModal: vi.fn(),
  isCreating: false,
  createError: null,
  createEmployee: vi.fn(async () => {}),
  editingEmployee: null,
  openEdit: vi.fn(),
  closeEdit: vi.fn(),
  isUpdating: false,
  updateError: null,
  updateEmployee: vi.fn(async () => {}),
  busyEmployeeId: null,
  toggleActive: vi.fn(async () => {}),
  setReceivesInboundCalls: vi.fn(async () => {}),
};

beforeEach(() => {
  localStorage.clear();
  authState.value = { isAuthenticated: false, token: null, username: null, profile: null };
});

describe('TrainingHomePresenter', () => {
  it('shows personalized welcome, qualification progress, next lesson context, resume action and program cards', () => {
    render(
      <TrainingHomePresenter
        home={{
          ...baseHome,
          display_name: 'Jordan Sample',
          resume_program_title: 'Company Fundamentals',
          resume_unit_title: 'Mission, Vision and Core Values',
          resume_lesson_title: 'Essential Calling Procedures',
        }}
        isLoading={false}
        error={null}
        isAdmin={false}
        refetch={vi.fn()}
      />,
    );
    expect(screen.getByText('DBA Academy')).toBeInTheDocument();
    expect(screen.getByText('Welcome, Jordan Sample')).toBeInTheDocument();
    expect(screen.getByText('Continue Training')).toBeInTheDocument();
    expect(screen.getAllByText('45%').length).toBeGreaterThan(0);
    expect(screen.getAllByText('4 of 10 qualification lessons completed').length).toBeGreaterThan(0);
    expect(screen.getByText('Next lesson')).toBeInTheDocument();
    expect(screen.getByText('Essential Calling Procedures')).toBeInTheDocument();
    expect(screen.getByText(/Mission, Vision and Core Values/)).toBeInTheDocument();
    expect(screen.getAllByText('Company Fundamentals').length).toBeGreaterThan(0);
    expect(screen.getByTestId('overall-learning-progress')).toBeInTheDocument();
    expect(screen.getByTestId('training-program-list')).toBeInTheDocument();
    expect(screen.getByTestId('resume-training-btn').closest('a')?.getAttribute('href')).toBe(
      '/training/lessons/lesson-2',
    );
    expect(screen.getByTestId('program-action-program-1').textContent).toBe('Continue');
    expect(screen.getByTestId('training-program-program-1')).toHaveTextContent(
      '4 of 10 qualification lessons completed',
    );
  });

  it('shows Start Training with a Start action for a new employee and keeps admin action admin-only', () => {
    const { rerender } = render(
      <TrainingHomePresenter
        home={{
          ...baseHome,
          display_name: 'New Hire',
          qualification_lessons_completed: 0,
          qualification_progress_percent: 0,
          programs: [
            {
              ...baseHome.programs[0],
              completed_qualification_lessons: 0,
              completed_lessons: 0,
              progress_percent: 0,
              qualification_progress_percent: 0,
              status: 'not_started',
            },
          ],
        }}
        isLoading={false}
        error={null}
        isAdmin={false}
        refetch={vi.fn()}
      />,
    );
    expect(screen.getByText('Welcome, New Hire')).toBeInTheDocument();
    expect(screen.getByText('Start Training')).toBeInTheDocument();
    expect(screen.getByTestId('program-action-program-1').textContent).toBe('Start');
    expect(screen.queryByTestId('academy-admin-btn')).toBeNull();

    rerender(
      <TrainingHomePresenter
        home={baseHome}
        isLoading={false}
        error={null}
        isAdmin
        refetch={vi.fn()}
      />,
    );
    expect(screen.getByTestId('academy-admin-btn').closest('a')?.getAttribute('href')).toBe(
      '/training/admin',
    );
  });

  it('explains when training is awaiting configuration', () => {
    render(
      <TrainingHomePresenter
        home={{
          ...baseHome,
          qualification_status: 'awaiting_configuration',
          qualification_status_label: 'Awaiting Configuration',
          qualification_progress_percent: 0,
          qualification_lessons_total: 0,
          qualification_lessons_completed: 0,
          configured: false,
          awaiting_configuration: true,
          resume_lesson_id: null,
          programs: [],
        }}
        isLoading={false}
        error={null}
        isAdmin={false}
        refetch={vi.fn()}
      />,
    );
    expect(screen.getByTestId('training-awaiting-config')).toBeInTheDocument();
    expect(screen.getAllByText(/awaiting configuration/i).length).toBeGreaterThan(0);
  });

  it('shows qualified status with independent overdue continuing education', () => {
    const overdueItem = {
      assignment_id: 'a1',
      lesson_id: 'ce-1',
      program_id: 'program-1',
      program_title: 'Company Fundamentals',
      lesson_title: 'Updated SOP',
      deadline_mode: 'fixed',
      deadline_at: '2026-01-01T23:59:59+00:00',
      training_state: 'overdue',
      is_completed: false,
      is_overdue: true,
    };
    render(
      <TrainingHomePresenter
        home={{
          ...baseHome,
          qualification_status: 'qualified',
          qualification_status_label: 'Qualified',
          qualification_progress_percent: 100,
          qualified: true,
          qualified_at: '2026-01-02T00:00:00+00:00',
          restricted: false,
          awaiting_configuration: false,
          compliance_status: 'overdue',
          compliance_status_label: 'Overdue',
          ce_total_lessons: 1,
          ce_completed_lessons: 0,
          ce_outstanding_lessons: 1,
          ce_overdue_lessons: 1,
          ce_progress_percent: 0,
          ce_upcoming_deadlines: [],
          continuing_education: [overdueItem],
          programs: [
            {
              ...baseHome.programs[0],
              status: 'qualified',
              qualification_progress_percent: 100,
              completed_qualification_lessons: 10,
              progress_percent: 100,
              completed_lessons: 10,
            },
          ],
        }}
        isLoading={false}
        error={null}
        isAdmin={false}
        refetch={vi.fn()}
      />,
    );
    expect(screen.getByTestId('training-qualified')).toBeInTheDocument();
    expect(screen.getByTestId('training-compliance-card')).toHaveTextContent('Overdue');
    expect(screen.getByTestId('overdue-assignments')).toHaveTextContent('Updated SOP');
    expect(screen.getByTestId('training-review-note')).toBeInTheDocument();
  });

  it('shows a simple up-to-date indication when a qualified employee has no outstanding CE', () => {
    render(
      <TrainingHomePresenter
        home={{
          ...baseHome,
          qualification_status: 'qualified',
          qualification_status_label: 'Qualified',
          qualification_progress_percent: 100,
          qualified: true,
          compliance_status: 'up_to_date',
          compliance_status_label: 'Up To Date',
          ce_total_lessons: 2,
          ce_completed_lessons: 2,
          ce_outstanding_lessons: 0,
          ce_overdue_lessons: 0,
          ce_progress_percent: 100,
          continuing_education: [],
          programs: [],
        }}
        isLoading={false}
        error={null}
        isAdmin={false}
        refetch={vi.fn()}
      />,
    );
    expect(screen.getByTestId('training-up-to-date')).toHaveTextContent(/up to date/i);
    expect(screen.queryByTestId('overdue-assignments')).toBeNull();
    expect(screen.getByTestId('training-no-programs')).toBeInTheDocument();
  });
});

describe('TrainingLessonPresenter quiz', () => {
  it('requires an answer before submit and shows backend feedback after submission', async () => {
    const submitQuiz = vi.fn(async () => {});
    const { rerender } = render(<TrainingLessonPresenter {...lessonProps({ submitQuiz })} />);

    const submit = screen.getByTestId('submit-quiz-btn') as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    // Correct answers are not present before submission.
    expect(screen.queryByText('Correct option IDs')).toBeNull();

    fireEvent.click(screen.getByLabelText('Correct'));
    expect(submit.disabled).toBe(false);
    fireEvent.click(submit);
    await waitFor(() =>
      expect(submitQuiz).toHaveBeenCalledWith([
        { question_id: 'q1', selected_option_ids: ['o1'] },
      ]),
    );

    const quizResult: AcademyQuizSubmitResult = {
      attempt: {
        id: 'a1',
        attempt_number: 1,
        score_percent: 100,
        passed: true,
        passing_score: 80,
        completed_at: '2026-01-01T00:00:00+00:00',
        feedback: [
          {
            question_id: 'q1',
            correct: true,
            selected_option_ids: ['o1'],
            correct_option_ids: ['o1'],
            explanation: 'Because it is the policy.',
          },
        ],
      },
      lesson_completed: true,
      training_status: {
        ...baseHome,
        qualification_status: 'qualified',
        qualification_status_label: 'Qualified',
        qualified: true,
        qualification_progress_percent: 100,
        qualification_lessons_completed: 10,
      },
    };
    rerender(<TrainingLessonPresenter {...lessonProps({ submitQuiz, quizResult })} />);
    expect(screen.getByTestId('quiz-result')).toBeInTheDocument();
    expect(screen.getByText(/Passed — 100%/)).toBeInTheDocument();
    expect(screen.getByText('Because it is the policy.')).toBeInTheDocument();
    expect(screen.getByTestId('retake-quiz-btn')).toBeInTheDocument();
  });

  it('renders read-only preview mode without submission or completion controls', () => {
    render(
      <TrainingLessonPresenter
        {...lessonProps({
          detail: {
            ...baseDetail,
            preview: true,
            read_only_preview: true,
            is_published: false,
            is_draft: true,
            content: {
              ...(baseDetail.content as Record<string, unknown>),
              questions: [
                {
                  id: 'q1',
                  question_type: 'multiple_choice',
                  prompt: 'What is the correct answer?',
                  points: 1,
                  options: [
                    { id: 'o1', label: 'Correct' },
                    { id: 'o2', label: 'Wrong' },
                  ],
                },
              ],
            },
          },
          previewMode: true,
        })}
      />,
    );
    expect(screen.getByTestId('lesson-preview-banner')).toHaveTextContent(/Read-only preview/i);
    expect(screen.getByTestId('lesson-draft-badge')).toBeInTheDocument();
    expect(screen.queryByTestId('submit-quiz-btn')).toBeNull();
    expect(screen.getByTestId('lesson-preview-readonly')).toBeInTheDocument();
  });
});

describe('PracticalWorkbench', () => {
  it('shows Training Mode, emits semantic actions, shows feedback and resets', async () => {
    const onAction = vi.fn(async () => {});
    const onReset = vi.fn(async () => {});
    render(
      <PracticalWorkbench
        workspace={baseWorkspace}
        feedback="Choose the Training: Agent Outreach list first."
        isBusy={false}
        isResetting={false}
        onAction={onAction}
        onReset={onReset}
      />,
    );
    expect(screen.getByTestId('workbench-training-mode')).toBeInTheDocument();
    expect(screen.getByText(/isolated practice workspace/i)).toBeInTheDocument();
    expect(screen.getByTestId('exercise-instruction').textContent).toMatch(/Training: Agent Outreach/);
    expect(screen.getByTestId('practical-feedback').textContent).toMatch(/Choose the Training/);

    fireEvent.click(screen.getByTestId('training-list-agent_outreach'));
    await waitFor(() =>
      expect(onAction).toHaveBeenCalledWith('select_agent_list', { list_key: 'agent_outreach' }),
    );

    fireEvent.click(screen.getByTestId('training-agent-marcus_reed'));
    await waitFor(() =>
      expect(onAction).toHaveBeenCalledWith('select_agent', { agent_key: 'marcus_reed' }),
    );

    fireEvent.click(screen.getByTestId('reset-workbench-btn'));
    await waitFor(() => expect(onReset).toHaveBeenCalled());
  });
});

describe('AdminTeamPresenter training column', () => {
  const EMPLOYEE = {
    id: 'emp-1',
    first_name: 'New',
    last_name: 'Hire',
    display_name: 'New Hire',
    email: 'new@example.com',
    username: 'new@example.com',
    role: 'employee' as const,
    is_active: true,
    prospect_dialer_access: true,
    agent_dialer_access: true,
    buyer_dialer_access: false,
    receives_inbound_calls: true,
    manager_id: null,
    manager_name: null,
    claimed_lists: [{ id: 'list-1', name: 'Some Claimed List', list_type: 'PROSPECT' }],
    created_at: '2026-01-01T00:00:00+00:00',
    training_required: true,
    qualification_status: 'in_progress' as const,
    qualification_status_label: 'In Progress',
    qualification_progress_percent: 45,
    qualification_lessons_total: 10,
    qualification_lessons_completed: 4,
    training_qualified_at: null,
    requalification_required: false,
    awaiting_configuration: false,
    restricted: true,
    compliance_status: 'not_applicable' as const,
    compliance_status_label: 'Not Applicable',
    ce_outstanding_lessons: 0,
    ce_overdue_lessons: 0,
    training_display_label: 'Initial Training — 45%',
    assigned_program_ids: ['program-1'],
  };

  it('replaces Claimed Lists with a clickable Training status column', () => {
    const openTrainingDetail = vi.fn();
    render(
      <AdminTeamPresenter
        {...teamBaseProps}
        employees={[EMPLOYEE]}
        openTrainingDetail={openTrainingDetail}
      />,
    );
    expect(screen.queryByText('Claimed Lists')).toBeNull();
    expect(screen.getByText('Training')).toBeInTheDocument();
    expect(screen.getByText('Initial Training — 45%')).toBeInTheDocument();
    expect(screen.queryByText(/Some Claimed List/)).toBeNull();

    fireEvent.click(screen.getByTestId('training-status-emp-1'));
    expect(openTrainingDetail).toHaveBeenCalledWith(EMPLOYEE);
  });

  it('shows combined qualified and overdue status label from backend summary', () => {
    render(
      <AdminTeamPresenter
        {...teamBaseProps}
        employees={[
          {
            ...EMPLOYEE,
            qualification_status: 'qualified',
            qualification_status_label: 'Qualified',
            training_qualified_at: '2026-01-02T00:00:00+00:00',
            restricted: false,
            compliance_status: 'overdue',
            compliance_status_label: 'Overdue',
            ce_overdue_lessons: 2,
            ce_outstanding_lessons: 2,
            training_display_label: 'Qualified — 2 Overdue Lessons',
          },
        ]}
      />,
    );
    expect(screen.getByText('Qualified — 2 Overdue Lessons')).toBeInTheDocument();
  });

  it('shows program enrollment checkboxes when creating an employee', async () => {
    const createEmployee = vi.fn(async () => {});
    render(
      <AdminTeamPresenter
        {...teamBaseProps}
        isCreateModalOpen
        createEmployee={createEmployee}
        trainingPrograms={[
          { id: 'program-1', title: 'Company Fundamentals', is_published: true },
          { id: 'program-2', title: 'Acquisitions Representative Training', is_published: true },
        ]}
      />,
    );
    expect(screen.getByText('Training Programs')).toBeInTheDocument();
    fireEvent.input(screen.getByPlaceholderText('First name'), { target: { value: 'New' } });
    fireEvent.input(screen.getByPlaceholderText('Last name'), { target: { value: 'Hire' } });
    fireEvent.input(screen.getByPlaceholderText('employee@example.com'), {
      target: { value: 'new@example.com' },
    });
    fireEvent.input(screen.getByPlaceholderText('Temporary password'), {
      target: { value: 'Password123!' },
    });
    const checkbox = screen
      .getByText('Acquisitions Representative Training')
      .closest('label')
      ?.querySelector('input') as HTMLInputElement;
    fireEvent.click(checkbox);
    fireEvent.click(screen.getByTestId('create-employee-submit'));
    await waitFor(() =>
      expect(createEmployee).toHaveBeenCalledWith(
        expect.objectContaining({ program_ids: ['program-2'] }),
      ),
    );
  });
});

describe('Training restricted shell and auth gate', () => {
  it('shows Training Mode and hides production nav for restricted employees', () => {
    authState.value = {
      isAuthenticated: true,
      token: 'token',
      username: 'new@example.com',
      profile: {
        username: 'new@example.com',
        id: 'op-1',
        email: 'new@example.com',
        first_name: 'New',
        last_name: 'Hire',
        role: 'employee',
        manager_id: null,
        manager_name: null,
        prospect_dialer_access: true,
        agent_dialer_access: true,
        buyer_dialer_access: false,
        is_demo: false,
        training_required: true,
        training_qualified_at: null,
        training_requalification_required: false,
        training_restricted: true,
        organization: null,
      },
    };
    render(
      <Layout restricted>
        <div>Academy content</div>
      </Layout>,
    );
    expect(screen.getByTestId('training-mode-banner')).toBeInTheDocument();
    expect(screen.getByTestId('training-mode-badge')).toBeInTheDocument();
    expect(screen.getByText('Academy content')).toBeInTheDocument();
    expect(screen.queryByText('Dashboard')).toBeNull();
    expect(screen.queryByText('Leads')).toBeNull();
  });

  it('computes training restriction with admin and existing-account exemptions', () => {
    const profile = (overrides: Record<string, unknown>) => ({
      username: 'u',
      id: 'op-1',
      email: null,
      first_name: null,
      last_name: null,
      role: 'employee' as const,
      manager_id: null,
      manager_name: null,
      prospect_dialer_access: true,
      agent_dialer_access: true,
      organization: null,
      ...overrides,
    });
    authState.value = {
      isAuthenticated: true,
      token: 't',
      username: 'u',
      profile: profile({
        training_required: true,
        training_qualified_at: null,
        training_restricted: true,
      }),
    };
    expect(isTrainingRestricted.value).toBe(true);

    authState.value = {
      ...authState.value,
      profile: profile({ training_required: false, training_restricted: false }),
    };
    expect(isTrainingRestricted.value).toBe(false);

    authState.value = {
      ...authState.value,
      profile: profile({
        role: 'admin',
        training_required: true,
        training_qualified_at: null,
        training_restricted: true,
      }),
    };
    expect(isTrainingRestricted.value).toBe(false);

    authState.value = {
      ...authState.value,
      profile: profile({
        training_required: true,
        training_qualified_at: '2026-01-01T00:00:00+00:00',
        training_requalification_required: false,
        training_restricted: false,
      }),
    };
    expect(isTrainingRestricted.value).toBe(false);

    authState.value = {
      ...authState.value,
      profile: profile({
        training_required: true,
        training_qualified_at: '2026-01-01T00:00:00+00:00',
        training_requalification_required: true,
        training_restricted: true,
      }),
    };
    expect(isTrainingRestricted.value).toBe(true);
  });
});
