/**
 * frontend/src/lib/academy.ts
 *
 * DBA Academy shared types, status metadata, and training-mode signal.
 * Mirrors the backend academy/constants.py vocabularies and service payloads.
 */

import { signal } from '@preact/signals';

export type QualificationStatusSlug =
  | 'not_required'
  | 'awaiting_configuration'
  | 'not_started'
  | 'in_progress'
  | 'qualified'
  | 'requalification_required';

export type ComplianceStatusSlug =
  | 'not_applicable'
  | 'up_to_date'
  | 'outstanding'
  | 'overdue';

export type RequirementType = 'qualification' | 'continuing_education' | 'optional';

export type DeadlineMode = 'none' | 'fixed' | 'relative';

export type TrainingWorkflowState = 'not_started' | 'in_progress' | 'completed' | 'overdue';

export type AcademyLessonType =
  | 'text'
  | 'video'
  | 'reading'
  | 'quiz'
  | 'exercise'
  | 'assessment';

export const QUALIFICATION_STATUS_LABELS: Record<QualificationStatusSlug, string> = {
  not_required: 'Not Required',
  awaiting_configuration: 'Awaiting Configuration',
  not_started: 'Not Started',
  in_progress: 'In Progress',
  qualified: 'Qualified',
  requalification_required: 'Requalification Required',
};

export const COMPLIANCE_STATUS_LABELS: Record<ComplianceStatusSlug, string> = {
  not_applicable: 'Not Applicable',
  up_to_date: 'Up to Date',
  outstanding: 'Outstanding Training',
  overdue: 'Overdue',
};

export const REQUIREMENT_TYPE_LABELS: Record<RequirementType, string> = {
  qualification: 'Qualification',
  continuing_education: 'Continuing Education',
  optional: 'Optional',
};

export const REQUIREMENT_TYPE_DESCRIPTIONS: Record<RequirementType, string> = {
  qualification: 'Required before initial production CRM access.',
  continuing_education: 'Mandatory continuing education; never blocks production access.',
  optional: 'Supplementary material; never affects qualification or compliance.',
};

export const DEADLINE_MODE_LABELS: Record<DeadlineMode, string> = {
  none: 'No deadline',
  fixed: 'Fixed completion date',
  relative: 'Days after assignment',
};

export const CE_STATE_LABELS: Record<TrainingWorkflowState, string> = {
  not_started: 'Not Started',
  in_progress: 'In Progress',
  completed: 'Completed',
  overdue: 'Overdue',
};

export const LESSON_TYPE_LABELS: Record<AcademyLessonType, string> = {
  text: 'Text Lesson',
  video: 'Video',
  reading: 'Required Reading',
  quiz: 'Quiz',
  exercise: 'Guided Exercise',
  assessment: 'Practical Assessment',
};

/** Phase 2 completion activities (lesson_type drives backend enforcement). */
export type AcademyCompletionActivity = 'manual' | 'quiz' | 'exercise' | 'assessment';

export const COMPLETION_ACTIVITY_OPTIONS: Array<{
  value: AcademyCompletionActivity;
  label: string;
  description: string;
}> = [
  {
    value: 'manual',
    label: 'Manual completion',
    description: 'The employee reviews the instructional material and acknowledges completion.',
  },
  {
    value: 'quiz',
    label: 'Pass a quiz',
    description: 'The employee must pass the configured quiz; manual completion cannot bypass it.',
  },
  {
    value: 'exercise',
    label: 'Guided practical exercise',
    description: 'The employee completes the guided steps in the isolated training sandbox.',
  },
  {
    value: 'assessment',
    label: 'Practical assessment',
    description: 'The employee must satisfy every required outcome in the training sandbox.',
  },
];

export const ACTIVITY_TO_LESSON_TYPE: Record<AcademyCompletionActivity, AcademyLessonType> = {
  manual: 'text',
  quiz: 'quiz',
  exercise: 'exercise',
  assessment: 'assessment',
};

export function lessonTypeToActivity(type: AcademyLessonType): AcademyCompletionActivity {
  if (type === 'quiz' || type === 'exercise' || type === 'assessment') return type;
  return 'manual';
}

export interface AcademyInstructionalVideo {
  title: string;
  url: string;
}

export interface AcademyDocumentReference {
  title: string;
  url: string;
  instruction: string;
}

export interface AcademyInstructionalContent {
  markdown: string;
  videos: AcademyInstructionalVideo[];
  documents: AcademyDocumentReference[];
}

export function normalizeInstructional(
  input: AcademyInstructionalContent | null | undefined,
): AcademyInstructionalContent {
  return {
    markdown: typeof input?.markdown === 'string' ? input.markdown : '',
    videos: Array.isArray(input?.videos)
      ? input.videos
          .filter((item) => item && typeof item.url === 'string')
          .map((item) => ({
            title: typeof item.title === 'string' ? item.title : '',
            url: item.url,
          }))
      : [],
    documents: Array.isArray(input?.documents)
      ? input.documents
          .filter((item) => item && typeof item.url === 'string')
          .map((item) => ({
            title: typeof item.title === 'string' ? item.title : '',
            url: item.url,
            instruction: typeof item.instruction === 'string' ? item.instruction : '',
          }))
      : [],
  };
}

/**
 * When true, api/client.ts adds `X-Training-Context: 1` so production CRM
 * endpoints route to the employee's isolated training sandbox. Set only while
 * a practical exercise/assessment workspace is active.
 */
export const trainingContextActive = signal(false);

export function setTrainingContextActive(active: boolean): void {
  trainingContextActive.value = active;
}

export interface AcademyLessonProgressSummary {
  lesson_id?: string;
  id?: string;
  title?: string;
  lesson_title?: string;
  description?: string;
  display_order?: number;
  lesson_type?: AcademyLessonType;
  completion_requirement?: string | null;
  passing_score?: number | null;
  requirement_type?: RequirementType | string;
  requirement_type_label?: string;
  effective_requirement_type?: RequirementType | string;
  effective_requirement_type_label?: string;
  qualification_retained?: boolean;
  assignment_id?: string | null;
  deadline_mode?: DeadlineMode | string | null;
  deadline_at?: string | null;
  is_assigned?: boolean;
  is_overdue?: boolean;
  training_state?: TrainingWorkflowState | string;
  is_published?: boolean;
  is_draft?: boolean;
  estimated_minutes?: number | null;
  is_completed?: boolean;
  in_progress?: boolean;
  is_available?: boolean;
  is_locked?: boolean;
  lock_reason?: string | null;
  started_at?: string | null;
  completed_at?: string | null;
  completion_method?: string | null;
  score_percent?: number | null;
  prerequisite_lesson_id?: string | null;
}

export interface AcademyUnitView {
  id: string;
  title: string;
  description: string;
  display_order: number;
  is_published?: boolean;
  is_draft?: boolean;
  lessons: AcademyLessonProgressSummary[];
  is_complete?: boolean;
  progress_percent?: number;
  required_lessons?: number;
  completed_lessons?: number;
  qualification_lessons?: number;
  completed_qualification_lessons?: number;
  continuing_education_lessons?: number;
  completed_continuing_education_lessons?: number;
  optional_lessons?: number;
  completed_optional_lessons?: number;
  status: 'completed' | 'current' | 'upcoming' | string;
}

export interface AcademyCEAssignment {
  assignment_id: string;
  lesson_id: string;
  program_id: string;
  program_title: string;
  unit_id?: string | null;
  unit_title?: string;
  lesson_title: string;
  lesson_type?: AcademyLessonType | string;
  requirement_type?: RequirementType | string;
  requirement_type_label?: string;
  deadline_mode?: DeadlineMode | string;
  deadline_at: string | null;
  assigned_at?: string | null;
  source?: string | null;
  training_state: TrainingWorkflowState | string;
  is_completed: boolean;
  is_overdue: boolean;
  in_progress?: boolean;
  completed_at?: string | null;
  score_percent?: number | null;
}

export interface AcademyProgramSummary {
  id: string;
  title: string;
  description: string;
  display_order: number;
  is_published: boolean;
  is_ready_for_qualification?: boolean;
  enrollment_id?: string | null;
  cycle?: number;
  required_lessons: number;
  completed_lessons: number;
  progress_percent: number;
  qualification_lessons?: number;
  completed_qualification_lessons?: number;
  qualification_progress_percent?: number;
  continuing_education_lessons?: number;
  completed_continuing_education_lessons?: number;
  outstanding_continuing_education?: number;
  overdue_continuing_education?: number;
  optional_lessons?: number;
  completed_optional_lessons?: number;
  status: QualificationStatusSlug | string;
  configured: boolean;
  completed_at?: string | null;
  units?: AcademyUnitView[];
  units_completed?: AcademyUnitView[];
  current_units?: AcademyUnitView[];
  upcoming_units?: AcademyUnitView[];
  units_total?: number;
  resume_lesson_id?: string | null;
  resume_lesson_title?: string | null;
  resume_lesson_type?: string | null;
  resume_requirement_type?: RequirementType | string | null;
  resume_unit_title?: string | null;
}

export interface AcademyHome {
  operator_id?: string;
  display_name?: string;
  // Qualification (initial / renewed access gate)
  training_required: boolean;
  qualification_required: boolean;
  qualification_status: QualificationStatusSlug;
  qualification_status_label: string;
  qualification_progress_percent: number;
  qualification_lessons_total: number;
  qualification_lessons_completed: number;
  qualified: boolean;
  qualified_at: string | null;
  requalification_required: boolean;
  awaiting_configuration: boolean;
  configured: boolean;
  restricted: boolean;
  // Continuing education compliance (never restricts production access)
  compliance_status: ComplianceStatusSlug;
  compliance_status_label: string;
  ce_total_lessons: number;
  ce_completed_lessons: number;
  ce_outstanding_lessons: number;
  ce_overdue_lessons: number;
  ce_progress_percent: number;
  ce_upcoming_deadlines: AcademyCEAssignment[];
  continuing_education: AcademyCEAssignment[];
  training_display_label: string;
  programs: AcademyProgramSummary[];
  programs_active?: number;
  resume_lesson_id: string | null;
  resume_program_id: string | null;
  resume_program_title?: string | null;
  resume_lesson_title?: string | null;
  resume_unit_title?: string | null;
  resume_lesson_type?: string | null;
  resume_requirement_type?: RequirementType | string | null;
}

export interface AcademyProgramDetail {
  id: string;
  title: string;
  description: string;
  display_order: number;
  is_published: boolean;
  is_ready_for_qualification?: boolean;
  preview?: boolean;
  read_only_preview?: boolean;
  enrollment_id?: string | null;
  cycle?: number;
  status?: string | null;
  progress_percent: number;
  required_lessons: number;
  completed_lessons: number;
  qualification_lessons?: number;
  completed_qualification_lessons?: number;
  qualification_progress_percent?: number;
  continuing_education_lessons?: number;
  completed_continuing_education_lessons?: number;
  outstanding_continuing_education?: number;
  overdue_continuing_education?: number;
  optional_lessons?: number;
  completed_optional_lessons?: number;
  configured: boolean;
  awaiting_configuration: boolean;
  units: AcademyUnitView[];
  units_completed: AcademyUnitView[];
  current_units: AcademyUnitView[];
  upcoming_units: AcademyUnitView[];
  resume_lesson_id: string | null;
  resume_lesson_title?: string | null;
  published_lessons?: number;
  draft_lessons?: number;
  total_lessons?: number;
  training_status: AcademyHome | null;
}

export interface AcademyQuizOption {
  id: string;
  label: string;
  display_order?: number;
  is_correct?: boolean;
}

export interface AcademyQuizQuestion {
  id: string;
  question_type: 'multiple_choice' | 'multiple_selection' | 'true_false';
  prompt: string;
  points: number;
  display_order?: number;
  options: AcademyQuizOption[];
  explanation?: string;
}

export interface AcademyQuizAttemptSummary {
  attempt_number: number;
  score_percent: number;
  passed: boolean;
  completed_at: string;
}

export interface AcademyQuizContent {
  instructions: string;
  passing_score: number;
  questions: AcademyQuizQuestion[];
  attempts: AcademyQuizAttemptSummary[];
  attempts_count: number;
  best_score: number | null;
  passed_before: boolean;
}

export interface AcademyVideoContent {
  video_url: string;
  title: string;
  supporting_text: string;
}

export interface AcademyReadingContent {
  document_title: string;
  document_url: string;
  instructions: string;
}

export interface AcademySandboxList {
  id: string;
  key: string;
  name: string;
  list_type: string;
}

export interface AcademySandboxAgent {
  id: string;
  key: string;
  full_name: string;
  phone: string;
  email: string | null;
  email_status: string;
  notes: string;
  connection_status: string;
  list_id: string | null;
  list_key: string | null;
  brokerage?: string | null;
  last_contacted_at?: string | null;
}

export interface AcademySandboxLead {
  id: string;
  key: string;
  address: string;
  owner_name: string | null;
  owner_phone: string | null;
  list_id: string | null;
}

export interface AcademySandboxEvent {
  id: string;
  agent_id: string | null;
  lead_id: string | null;
  event_time: string;
  notes: string;
  status: string;
}

export interface AcademySandboxSnapshot {
  sandbox_organization_id: string;
  lists: AcademySandboxList[];
  agents: AcademySandboxAgent[];
  leads: AcademySandboxLead[];
  events: AcademySandboxEvent[];
  state: Record<string, unknown>;
}

export interface AcademyExerciseStep {
  index: number;
  id?: string;
  instruction: string;
  expected_actions: string[];
  highlight?: string | null;
}

export interface AcademyPracticalWorkspace {
  lesson_id: string;
  lesson_type: 'exercise' | 'assessment';
  title: string;
  program: { id: string; title: string; description?: string };
  unit: { id: string; title: string; description?: string };
  is_completed: boolean;
  completion: {
    status: string;
    completed_at?: string | null;
    score_percent?: number | null;
  };
  sandbox: AcademySandboxSnapshot;
  training_status: AcademyHome | null;
  preview?: boolean;
  read_only_preview?: boolean;
  scenario?: string;
  steps?: AcademyExerciseStep[];
  total_steps?: number;
  current_step_index?: number;
  current_step?: AcademyExerciseStep | null;
  steps_completed?: number;
  completed?: boolean;
  configured?: boolean;
  started_at?: string | null;
  completed_at?: string | null;
  outcomes?: Array<{ id: string; description: string }>;
  required_outcomes?: number;
  attempts_count?: number;
}

export interface AcademyLessonDetail {
  id: string;
  title: string;
  description: string;
  lesson_type: AcademyLessonType;
  display_order: number;
  requirement_type: RequirementType | string;
  requirement_type_label?: string;
  effective_requirement_type?: RequirementType | string;
  effective_requirement_type_label?: string;
  qualification_retained?: boolean;
  assignment_id?: string | null;
  deadline_mode?: DeadlineMode | string | null;
  deadline_at?: string | null;
  is_overdue?: boolean;
  training_state?: TrainingWorkflowState | string;
  estimated_minutes: number | null;
  completion_requirement: string | null;
  passing_score: number | null;
  prerequisite_lesson_id: string | null;
  unit: { id: string; title: string; description: string; display_order: number };
  program: { id: string; title: string; description: string };
  is_published: boolean;
  is_draft?: boolean;
  preview: boolean;
  read_only_preview?: boolean;
  is_locked: boolean;
  lock_reason: string | null;
  is_available: boolean;
  is_completed: boolean;
  in_progress: boolean;
  completion: {
    status: string;
    completed_at?: string | null;
    completion_method?: string | null;
    score_percent?: number | null;
  };
  previous_lesson: { id: string; title: string; lesson_type?: string; is_published?: boolean; is_draft?: boolean } | null;
  next_lesson: { id: string; title: string; lesson_type?: string; is_published?: boolean; is_draft?: boolean } | null;
  training_status: AcademyHome | null;
  /** Phase 2 instructional material: Markdown, videos and documentation references. */
  instructional?: AcademyInstructionalContent | null;
  // Polymorphic content by lesson type
  content?: string | AcademyVideoContent | AcademyReadingContent | AcademyQuizContent | Record<string, unknown>;
}

export interface AcademyQuizFeedback {
  question_id: string;
  correct: boolean;
  selected_option_ids: string[];
  correct_option_ids: string[];
  explanation: string;
}

export interface AcademyQuizSubmitResult {
  attempt: {
    id: string;
    attempt_number: number;
    score_percent: number;
    passed: boolean;
    passing_score: number;
    feedback: AcademyQuizFeedback[];
    completed_at: string;
  };
  lesson_completed: boolean;
  training_status: AcademyHome;
}

export interface AcademyPracticalActionResult {
  workspace: AcademyPracticalWorkspace;
  step_completed: boolean;
  completed: boolean;
  feedback: string;
}

export interface AcademyAssessmentResult {
  attempt_id: string;
  passed: boolean;
  outcomes: Array<{ id: string; description: string; passed: boolean }>;
  feedback: string;
  completed_at: string;
  training_status: AcademyHome;
}

// ── Administration ────────────────────────────────────────────────────────

export interface AcademyAdminQuizOption {
  id?: string;
  label: string;
  is_correct: boolean;
  display_order?: number;
}

export interface AcademyAdminQuizQuestion {
  id?: string;
  question_type: 'multiple_choice' | 'multiple_selection' | 'true_false';
  prompt: string;
  explanation: string;
  display_order?: number;
  points: number;
  options: AcademyAdminQuizOption[];
}

export interface AcademyAdminLesson {
  id: string;
  program_id: string;
  unit_id: string;
  title: string;
  description: string;
  display_order: number;
  lesson_type: AcademyLessonType;
  content: unknown;
  completion_requirement: string | null;
  passing_score: number | null;
  prerequisite_lesson_id: string | null;
  requirement_type: RequirementType;
  requirement_type_label?: string;
  deadline_mode: DeadlineMode;
  deadline_date: string | null;
  deadline_days: number | null;
  assign_to_future_enrollees: boolean;
  is_published: boolean;
  is_archived: boolean;
  estimated_minutes: number | null;
  created_at?: string;
  updated_at?: string;
  quiz_questions?: AcademyAdminQuizQuestion[];
  instructional?: AcademyInstructionalContent | null;
}

export interface AcademyAdminUnit {
  id: string;
  program_id: string;
  title: string;
  description: string;
  display_order: number;
  completion_requirement: string;
  is_published: boolean;
  is_archived: boolean;
  created_at?: string;
  lessons: AcademyAdminLesson[];
}

export interface AcademyAdminProgram {
  id: string;
  title: string;
  description: string;
  display_order: number;
  is_published: boolean;
  is_archived: boolean;
  is_ready_for_qualification: boolean;
  created_at?: string;
  units: AcademyAdminUnit[];
}

export interface AcademyEmployeeTrainingRow {
  id: string;
  username: string;
  display_name: string;
  email: string | null;
  role: string;
  is_active: boolean;
  training_required: boolean;
  qualification_status: QualificationStatusSlug;
  qualification_status_label: string;
  qualification_progress_percent: number;
  qualification_lessons_total: number;
  qualification_lessons_completed: number;
  training_qualified_at: string | null;
  requalification_required: boolean;
  awaiting_configuration: boolean;
  restricted: boolean;
  compliance_status: ComplianceStatusSlug;
  compliance_status_label: string;
  ce_outstanding_lessons: number;
  ce_overdue_lessons: number;
  training_display_label: string;
  assigned_programs: AcademyProgramSummary[];
}

export interface AcademyEligibleCELesson {
  lesson_id: string;
  title: string;
  program_id: string;
  program_title: string;
  unit_id?: string;
  unit_title?: string;
  requirement_type: RequirementType | string;
}

export interface AcademyEmployeeDetail {
  employee: {
    id: string;
    username: string;
    display_name: string;
    email: string | null;
    first_name: string | null;
    last_name: string | null;
    role: string;
    is_active: boolean;
    training_required: boolean;
    training_qualified_at: string | null;
    requalification_required: boolean;
  };
  training_status: AcademyHome;
  assigned_programs: AcademyProgramSummary[];
  available_programs: Array<{
    id: string;
    title: string;
    description: string;
    display_order: number;
    is_published: boolean;
    is_archived: boolean;
    is_ready_for_qualification?: boolean;
  }>;
  completed_lessons: Array<Record<string, unknown>>;
  outstanding_lessons: Array<Record<string, unknown>>;
  outstanding_qualification_lessons?: Array<Record<string, unknown>>;
  continuing_education: AcademyCEAssignment[];
  eligible_ce_lessons: AcademyEligibleCELesson[];
  overdue_lessons: AcademyCEAssignment[];
  lesson_progress_history: Array<Record<string, unknown>>;
  quiz_attempts: Array<{
    id: string;
    lesson_id: string;
    lesson_title: string | null;
    cycle: number;
    attempt_number: number;
    score_percent: number;
    passed: boolean;
    completed_at: string;
    feedback?: unknown[];
  }>;
  assessment_attempts: Array<{
    id: string;
    lesson_id: string;
    lesson_title: string | null;
    cycle: number;
    passed: boolean;
    outcomes: Array<{ id: string; description: string; passed: boolean }>;
    completed_at: string;
  }>;
  exercise_progress: Array<{
    lesson_id: string;
    lesson_title: string | null;
    cycle: number;
    current_step_index: number;
    completed: boolean;
    completed_at: string | null;
  }>;
  qualification_history: Array<{
    id: string;
    qualified_at: string;
    qualification_type: string;
    cycle: number;
    note: string | null;
  }>;
}

export interface AcademyActionCatalog {
  actions: Array<{ key: string; label: string; description: string; payload_fields: string[] }>;
  outcome_validators: Array<{ type: string; label: string; description: string; params: string[] }>;
  lesson_types: string[];
  completion_requirements: string[];
  requirement_types?: string[];
  deadline_modes?: string[];
  qualification_statuses?: string[];
  compliance_statuses?: string[];
  training_statuses?: string[];
}

export interface AcademyPublishImpact {
  lesson_id: string;
  lesson_title: string;
  requirement_type: RequirementType | string;
  is_published: boolean;
  assign_to_future_enrollees: boolean;
  program_id: string;
  program_title: string;
  program_is_published: boolean;
  program_is_ready_for_qualification: boolean;
  qualified_enrollees: number;
  unqualified_enrollees: number;
  total_enrollees: number;
  effect_message: string;
}

export interface AcademyDeadlinePayload {
  deadline_mode: DeadlineMode;
  deadline_date?: string | null;
  deadline_days?: number | null;
}
