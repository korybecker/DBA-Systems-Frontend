/**
 * frontend/src/components/presenters/TrainingPhaseTwo.test.tsx
 *
 * DBA Academy Phase 2 learning-experience tests: persistent classroom
 * sidebar/workspace, flexible instructional content (Markdown + video +
 * documentation references), Complete & Continue behavior, and the
 * administrator program directory / program editor / lesson authoring modal.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/preact';

import type {
  AcademyAdminProgram,
  AcademyLessonDetail,
  AcademyProgramDetail,
} from '../../lib/academy';
import type { UseAcademyAdminResult } from '../../hooks/useAcademyAdmin';
import { TrainingClassroomPresenter } from './TrainingClassroomPresenter';
import { TrainingLessonPresenter } from './TrainingLessonPresenter';
import { TrainingAdminPresenter } from './TrainingAdminPresenter';

const programDetail: AcademyProgramDetail = {
  id: 'program-1',
  title: 'Company Fundamentals',
  description: 'Core company knowledge.',
  display_order: 0,
  is_published: true,
  is_ready_for_qualification: true,
  progress_percent: 33,
  required_lessons: 3,
  completed_lessons: 1,
  configured: true,
  awaiting_configuration: false,
  units: [
    {
      id: 'unit-1',
      title: 'Unit One',
      description: '',
      display_order: 0,
      status: 'current',
      lessons: [
        {
          id: 'lesson-1',
          title: 'Completed Lesson',
          lesson_type: 'text',
          requirement_type: 'qualification',
          effective_requirement_type: 'qualification',
          is_completed: true,
          is_available: true,
          is_locked: false,
        },
        {
          id: 'lesson-2',
          title: 'Current Lesson',
          lesson_type: 'text',
          requirement_type: 'qualification',
          effective_requirement_type: 'qualification',
          is_completed: false,
          in_progress: true,
          is_available: true,
          is_locked: false,
        },
        {
          id: 'lesson-3',
          title: 'Locked Lesson',
          lesson_type: 'quiz',
          requirement_type: 'qualification',
          effective_requirement_type: 'qualification',
          is_completed: false,
          is_available: false,
          is_locked: true,
          lock_reason: 'Complete the prerequisite lesson first.',
        },
      ],
    },
    {
      id: 'unit-2',
      title: 'Unit Two',
      description: '',
      display_order: 1,
      status: 'upcoming',
      lessons: [
        {
          id: 'lesson-4',
          title: 'Overdue CE Lesson',
          lesson_type: 'reading',
          requirement_type: 'continuing_education',
          effective_requirement_type: 'continuing_education',
          is_completed: false,
          is_available: true,
          is_locked: false,
          is_overdue: true,
          training_state: 'overdue',
          assignment_id: 'assignment-1',
        },
      ],
    },
  ],
  units_completed: [],
  current_units: [],
  upcoming_units: [],
  resume_lesson_id: 'lesson-2',
  resume_lesson_title: 'Current Lesson',
  training_status: null,
};

const composedLesson: AcademyLessonDetail = {
  id: 'lesson-2',
  title: 'Composed Lesson',
  description: 'Read, watch and acknowledge.',
  lesson_type: 'text',
  display_order: 0,
  requirement_type: 'qualification',
  requirement_type_label: 'Qualification',
  effective_requirement_type: 'qualification',
  effective_requirement_type_label: 'Qualification',
  qualification_retained: false,
  estimated_minutes: 12,
  completion_requirement: 'acknowledge',
  passing_score: null,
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
  in_progress: true,
  completion: { status: 'in_progress' },
  previous_lesson: {
    id: 'lesson-1',
    title: 'Completed Lesson',
    lesson_type: 'text',
    is_published: true,
    is_draft: false,
  },
  next_lesson: {
    id: 'lesson-3',
    title: 'Locked Lesson',
    lesson_type: 'quiz',
    is_published: true,
    is_draft: false,
  },
  training_status: null,
  content: 'Fallback markdown',
  instructional: {
    markdown: '## Overview\n\nRead the **material** carefully.',
    videos: [
      { title: 'Placeholder video', url: 'https://media.example.com/sample.mp4' },
      { title: 'Embedded video', url: 'https://player.example.com/embed/abc' },
    ],
    documents: [
      {
        title: 'Development Placeholder Reading',
        url: 'https://example.com/reading',
        instruction: 'Focus on the first section.',
      },
    ],
  },
};

function lessonProps(overrides: Partial<Parameters<typeof TrainingLessonPresenter>[0]> = {}) {
  return {
    detail: composedLesson,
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

const adminLessonBase = {
  program_id: 'program-1',
  unit_id: 'unit-1',
  description: '',
  display_order: 0,
  content: {},
  completion_requirement: 'acknowledge',
  passing_score: null,
  prerequisite_lesson_id: null,
  requirement_type: 'qualification' as const,
  deadline_mode: 'none' as const,
  deadline_date: null,
  deadline_days: null,
  assign_to_future_enrollees: false,
  is_archived: false,
  estimated_minutes: null,
};

const adminProgram: AcademyAdminProgram = {
  id: 'program-1',
  title: 'Company Fundamentals',
  description: 'Core company knowledge.',
  display_order: 0,
  is_published: true,
  is_archived: false,
  is_ready_for_qualification: false,
  units: [
    {
      id: 'unit-1',
      program_id: 'program-1',
      title: 'Unit One',
      description: 'Unit description',
      display_order: 0,
      completion_requirement: 'all_lessons',
      is_published: true,
      is_archived: false,
      lessons: [
        {
          ...adminLessonBase,
          id: 'lesson-1',
          title: 'Completed Lesson',
          lesson_type: 'text',
          is_published: true,
          estimated_minutes: 10,
          requirement_type: 'qualification',
          instructional: {
            markdown: '## Content\n\nExisting text.',
            videos: [],
            documents: [],
          },
          content: { markdown: '## Content\n\nExisting text.', videos: [], documents: [] },
        },
        {
          ...adminLessonBase,
          id: 'lesson-2',
          title: 'Quiz Lesson',
          lesson_type: 'quiz',
          completion_requirement: 'pass_quiz',
          passing_score: 80,
          is_published: false,
          content: { instructions: 'Answer all.', markdown: 'Read this first.' },
          instructional: {
            markdown: 'Read this first.',
            videos: [],
            documents: [],
          },
          quiz_questions: [
            {
              id: 'q1',
              question_type: 'multiple_choice',
              prompt: 'What is correct?',
              explanation: '',
              points: 1,
              options: [
                { id: 'o1', label: 'Correct', is_correct: true },
                { id: 'o2', label: 'Wrong', is_correct: false },
              ],
            },
          ],
        },
      ],
    },
  ],
};

function adminProps(overrides: Partial<UseAcademyAdminResult> = {}): UseAcademyAdminResult {
  return {
    programs: [adminProgram],
    employees: [],
    catalog: null,
    isLoading: false,
    error: null,
    actionError: null,
    actionSuccess: null,
    clearActionError: vi.fn(),
    clearActionSuccess: vi.fn(),
    isSaving: false,
    refetch: vi.fn(async () => {}),
    createProgram: vi.fn(async () => true),
    updateProgram: vi.fn(async () => true),
    reorderPrograms: vi.fn(async () => true),
    createUnit: vi.fn(async () => true),
    updateUnit: vi.fn(async () => true),
    reorderUnits: vi.fn(async () => true),
    createLesson: vi.fn(async () => true),
    updateLesson: vi.fn(async () => true),
    reorderLessons: vi.fn(async () => true),
    selectedEmployee: null,
    isEmployeeLoading: false,
    employeeError: null,
    employeeSaveError: null,
    employeeSaveSuccess: null,
    clearEmployeeSaveFeedback: vi.fn(),
    selectEmployee: vi.fn(async () => {}),
    clearSelectedEmployee: vi.fn(),
    setEmployeePrograms: vi.fn(async () => true),
    requireRequalification: vi.fn(async () => true),
    assignCELesson: vi.fn(async () => true),
    updateAssignmentDeadline: vi.fn(async () => true),
    getLessonPublishImpact: vi.fn(async () => null),
    ...overrides,
  };
}

beforeEach(() => {
  localStorage.clear();
});

describe('TrainingClassroomPresenter / sidebar', () => {
  it('auto-expands the current unit and marks completed, current and locked lessons', () => {
    render(
      <TrainingClassroomPresenter
        program={programDetail}
        currentLessonId="lesson-2"
        preview={false}
      >
        <div>Lesson body</div>
      </TrainingClassroomPresenter>,
    );

    expect(screen.getByTestId('classroom-sidebar')).toBeInTheDocument();
    expect(screen.getByTestId('classroom-sidebar-toggle').textContent).toMatch(/Hide curriculum/i);

    // Current unit auto-expanded; second unit collapsed.
    expect(screen.getByTestId('sidebar-lesson-lesson-2')).toBeInTheDocument();
    expect(screen.getByTestId('sidebar-lesson-lesson-2')).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByTestId('sidebar-lesson-lesson-1')).toHaveAttribute(
      'data-state',
      'Completed',
    );
    // Completed lesson remains navigable.
    expect(screen.getByTestId('sidebar-lesson-lesson-1').getAttribute('href')).toBe(
      '/training/lessons/lesson-1',
    );
    // Locked lesson is visible with a concise explanation and is not a link.
    const locked = screen.getByTestId('sidebar-lesson-lesson-3');
    expect(locked.getAttribute('href')).toBeNull();
    expect(screen.getByTestId('sidebar-lock-reason-lesson-3')).toHaveTextContent(
      'Complete the prerequisite lesson first.',
    );
    expect(screen.queryByTestId('sidebar-lesson-lesson-4')).toBeNull();

    // Expanding the other unit reveals the overdue CE lesson.
    fireEvent.click(screen.getByTestId('sidebar-unit-toggle-unit-2'));
    expect(screen.getByTestId('sidebar-lesson-lesson-4')).toBeInTheDocument();
    expect(screen.getByTestId('sidebar-overdue-lesson-4')).toBeInTheDocument();

    // Collapsing the current unit hides its lessons.
    fireEvent.click(screen.getByTestId('sidebar-unit-toggle-unit-1'));
    expect(screen.queryByTestId('sidebar-lesson-lesson-2')).toBeNull();
  });

  it('supports collapsing the desktop sidebar and preview mode shows draft content with Exit Preview', () => {
    render(
      <TrainingClassroomPresenter
        program={{
          ...programDetail,
          is_published: false,
          units: [
            {
              ...programDetail.units[0],
              is_draft: true,
              lessons: [
                {
                  ...programDetail.units[0].lessons[0],
                  is_draft: true,
                },
              ],
            },
          ],
        }}
        currentLessonId="lesson-1"
        preview
      >
        <div>Preview body</div>
      </TrainingClassroomPresenter>,
    );

    expect(screen.getByTestId('preview-mode-banner')).toHaveTextContent(/Preview Mode/i);
    expect(screen.getByTestId('exit-preview-btn').closest('a')?.getAttribute('href')).toBe(
      '/training/admin',
    );
    expect(screen.getAllByText(/Draft/i).length).toBeGreaterThan(0);
    expect(screen.getByTestId('sidebar-lesson-lesson-1').getAttribute('href')).toBe(
      '/training/admin/preview/lessons/lesson-1',
    );

    fireEvent.click(screen.getByTestId('classroom-sidebar-toggle'));
    expect(screen.queryByTestId('classroom-sidebar')).toBeNull();
    fireEvent.click(screen.getByTestId('classroom-sidebar-toggle'));
    expect(screen.getByTestId('classroom-sidebar')).toBeInTheDocument();
  });
});

describe('TrainingLessonPresenter flexible content and completion', () => {
  it('renders Markdown, videos and documentation references with safe external links', () => {
    render(<TrainingLessonPresenter {...lessonProps()} />);

    expect(screen.getByText('Overview')).toBeInTheDocument();
    expect(screen.getByText('material')).toBeInTheDocument();
    expect(screen.getByTestId('instructional-videos').querySelectorAll('video').length).toBe(1);
    expect(
      screen.getByTestId('instructional-videos').querySelectorAll('iframe').length,
    ).toBe(1);
    const docLink = screen.getByTestId('documentation-reference-link-0');
    expect(docLink.getAttribute('target')).toBe('_blank');
    expect(docLink.getAttribute('rel')).toContain('noopener');
    expect(docLink.getAttribute('rel')).toContain('noreferrer');
    expect(screen.getByText('Focus on the first section.')).toBeInTheDocument();
    expect(screen.getByText('12 min')).toBeInTheDocument();
  });

  it('records completion through the Complete & Continue action for manual lessons', async () => {
    const onCompleteAndContinue = vi.fn();
    render(
      <TrainingLessonPresenter
        {...lessonProps({ onCompleteAndContinue })}
      />,
    );
    const button = screen.getByTestId('acknowledge-lesson-btn');
    expect(button.textContent).toBe('Complete & Continue');
    fireEvent.click(button);
    expect(onCompleteAndContinue).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('next-lesson-btn').closest('a')?.getAttribute('href')).toBe(
      '/training/lessons/lesson-3',
    );
    expect(screen.getByTestId('previous-lesson-btn').closest('a')?.getAttribute('href')).toBe(
      '/training/lessons/lesson-1',
    );
  });

  it('does not allow manual completion to bypass quiz requirements', () => {
    render(
      <TrainingLessonPresenter
        {...lessonProps({
          detail: {
            ...composedLesson,
            lesson_type: 'quiz',
            completion_requirement: 'pass_quiz',
            content: {
              instructions: 'Answer all questions.',
              passing_score: 80,
              questions: [],
              attempts: [],
              attempts_count: 0,
              best_score: null,
              passed_before: false,
            },
          },
        })}
      />,
    );
    expect(screen.queryByTestId('acknowledge-lesson-btn')).toBeNull();
    expect(screen.getByTestId('lesson-activity-requirement-note')).toHaveTextContent(
      /passing the quiz/i,
    );
    expect(screen.getByTestId('quiz-runner')).toBeInTheDocument();
  });
});

describe('TrainingAdminPresenter program directory, program editor and lesson editor', () => {
  it('shows the program directory and opens the dedicated program editor', () => {
    render(<TrainingAdminPresenter {...adminProps()} />);

    expect(screen.getByTestId('program-directory')).toBeInTheDocument();
    expect(screen.getAllByText('Company Fundamentals').length).toBeGreaterThan(0);
    expect(screen.getByTestId('program-readiness-badge-program-1')).toHaveTextContent(
      /Not Ready for Qualification/i,
    );
    expect(screen.getByText(/1 unit/)).toBeInTheDocument();
    expect(screen.getByText(/2 lessons/)).toBeInTheDocument();
    expect(screen.getByTestId('preview-program-program-1')).toBeInTheDocument();
    expect(screen.getByTestId('new-program-btn')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('manage-program-program-1'));
    expect(screen.getByTestId('program-editor-program-1')).toBeInTheDocument();
    expect(screen.getByTestId('back-to-programs-btn')).toBeInTheDocument();

    // Units are collapsed by default; expanding reveals lessons.
    expect(screen.queryByTestId('admin-lesson-lesson-1')).toBeNull();
    fireEvent.click(screen.getByTestId('unit-toggle-unit-1'));
    expect(screen.getByTestId('admin-lesson-lesson-1')).toBeInTheDocument();
    expect(screen.getByTestId('admin-lesson-lesson-2')).toBeInTheDocument();
    expect(screen.getByTestId('lesson-requirement-badge-lesson-1')).toHaveTextContent(
      /Qualification/i,
    );
    expect(screen.getByTestId('preview-lesson-lesson-1')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('back-to-programs-btn'));
    expect(screen.getByTestId('program-directory')).toBeInTheDocument();
  });

  it('groups lesson authoring fields, shows only relevant activity config and warns before discarding', () => {
    render(<TrainingAdminPresenter {...adminProps()} />);
    fireEvent.click(screen.getByTestId('manage-program-program-1'));
    fireEvent.click(screen.getByTestId('unit-toggle-unit-1'));
    fireEvent.click(screen.getByTestId('edit-lesson-lesson-1'));

    expect(screen.getByTestId('lesson-modal')).toBeInTheDocument();
    expect(screen.getByTestId('lesson-section-general')).toBeInTheDocument();
    expect(screen.getByTestId('lesson-section-instructional')).toBeInTheDocument();
    expect(screen.getByTestId('lesson-section-completion')).toBeInTheDocument();
    expect(screen.getByTestId('lesson-requirement-section')).toBeInTheDocument();
    expect(screen.queryByTestId('lesson-quiz-config')).toBeNull();

    // Markdown preview renders without saving.
    fireEvent.click(screen.getByTestId('lesson-content-preview-toggle'));
    expect(screen.getByTestId('lesson-content-preview')).toHaveTextContent('Content');

    // Switching to quiz reveals quiz configuration and hides the manual note.
    fireEvent.change(screen.getByTestId('lesson-activity-select'), {
      target: { value: 'quiz' },
    });
    expect(screen.getByTestId('lesson-quiz-config')).toBeInTheDocument();
    expect(screen.getByTestId('lesson-passing-score')).toBeInTheDocument();

    // Editing then cancelling warns before discarding unsaved changes.
    fireEvent.input(screen.getByTestId('lesson-title-input'), {
      target: { value: 'Changed Title' },
    });
    fireEvent.click(screen.getByText('Cancel'));
    expect(screen.getByTestId('discard-changes-warning')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('keep-editing-btn'));
    expect(screen.getByTestId('lesson-modal')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Cancel'));
    fireEvent.click(screen.getByTestId('discard-changes-btn'));
    expect(screen.queryByTestId('lesson-modal')).toBeNull();
  });

  it('saves instructional composition and activity through the existing admin callbacks', async () => {
    const updateLesson = vi.fn(async () => true);
    render(<TrainingAdminPresenter {...adminProps({ updateLesson })} />);
    fireEvent.click(screen.getByTestId('manage-program-program-1'));
    fireEvent.click(screen.getByTestId('unit-toggle-unit-1'));
    fireEvent.click(screen.getByTestId('edit-lesson-lesson-1'));

    fireEvent.click(screen.getByTestId('add-video-btn'));
    const videoInputs = screen
      .getByTestId('lesson-video-row-0')
      .querySelectorAll('input');
    fireEvent.input(videoInputs[0], { target: { value: 'Intro video' } });
    fireEvent.input(videoInputs[1], { target: { value: 'https://example.com/intro.mp4' } });

    fireEvent.click(screen.getByTestId('add-document-btn'));
    const docRow = screen.getByTestId('lesson-document-row-0');
    const docInputs = docRow.querySelectorAll('input');
    fireEvent.input(docInputs[0], { target: { value: 'Placeholder reading' } });
    fireEvent.input(docInputs[1], { target: { value: 'https://example.com/reading' } });
    fireEvent.input(docRow.querySelector('textarea')!, {
      target: { value: 'Read section 1.' },
    });
    fireEvent.input(screen.getByTestId('lesson-text-content'), {
      target: { value: '## Updated\n\nInstructional text.' },
    });

    fireEvent.click(screen.getByTestId('save-lesson-btn'));
    await waitFor(() => expect(updateLesson).toHaveBeenCalled());

    const [lessonId, payload] = updateLesson.mock.calls[0] as unknown as [string, Record<string, unknown>];
    expect(lessonId).toBe('lesson-1');
    expect(payload.lesson_type).toBe('text');
    expect(payload.completion_requirement).toBe('acknowledge');
    expect(payload.content).toEqual({
      markdown: '## Updated\n\nInstructional text.',
      videos: [{ title: 'Intro video', url: 'https://example.com/intro.mp4' }],
      documents: [
        {
          title: 'Placeholder reading',
          url: 'https://example.com/reading',
          instruction: 'Read section 1.',
        },
      ],
    });
  });
});
