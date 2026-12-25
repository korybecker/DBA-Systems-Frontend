/**
 * frontend/src/lib/academy.ts
 *
 * DBA Academy shared types, status metadata, and training-mode signal.
 * Mirrors the backend academy/constants.py vocabularies and service payloads.
 */

import { signal } from '@preact/signals';

export type TrainingStatusSlug =
  | 'not_required'
  | 'awaiting_configuration'
  | 'not_started'
  | 'in_progress'
  | 'completed'
  | 'retraining_required';

export type AcademyLessonType =
  | 'text'
  | 'video'
  | 'reading'
  | 'quiz'
  | 'exercise'
  | 'assessment';

export const TRAINING_STATUS_LABELS: Record<TrainingStatusSlug, string> = {
  not_required: 'Not Required',
  awaiting_configuration: 'Awaiting Configuration',
  not_started: 'Not Started',
  in_progress: 'In Progress',
  completed: 'Completed',
  retraining_required: 'Retraining Required',
};

export const LESSON_TYPE_LABELS: Record<AcademyLessonType, string> = {
  text: 'Text Lesson',
  video: 'Video',
  reading: 'Required Reading',
  quiz: 'Quiz',
  exercise: 'Guided Exercise',
  assessment: 'Practical Assessment',
};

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
  is_required?: boolean;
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
  lessons: AcademyLessonProgressSummary[];
  is_complete?: boolean;
  progress_percent?: number;
  required_lessons?: number;
  completed_lessons?: number;
  status: 'completed' | 'current' | 'upcoming' | string;
}

export interface AcademyProgramSummary {
  id: string;
  title: string;
  description: string;
  display_order: number;
  is_published: boolean;
  enrollment_id?: string | null;
  cycle?: number;
  required_lessons: number;
  completed_lessons: number;
  progress_percent: number;
  status: TrainingStatusSlug | string;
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
}

export interface AcademyHome {
  operator_id?: string;
  training_required: boolean;
  status: TrainingStatusSlug;
  status_label: string;
  completion_percent: number;
  awaiting_configuration: boolean;
  restricted: boolean;
  qualified: boolean;
  qualified_at: string | null;
  retraining_required: boolean;
  required_lessons: number;
  completed_lessons: number;
  configured: boolean;
  programs: AcademyProgramSummary[];
  resume_lesson_id: string | null;
  resume_program_id: string | null;
}

export interface AcademyProgramDetail {
  id: string;
  title: string;
  description: string;
  display_order: number;
  is_published: boolean;
  enrollment_id?: string | null;
  cycle?: number;
  status?: string | null;
  progress_percent: number;
  required_lessons: number;
  completed_lessons: number;
  configured: boolean;
  awaiting_configuration: boolean;
  units: AcademyUnitView[];
  units_completed: AcademyUnitView[];
  current_units: AcademyUnitView[];
  upcoming_units: AcademyUnitView[];
  resume_lesson_id: string | null;
  resume_lesson_title?: string | null;
  training_status: AcademyHome;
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
  training_status: AcademyHome;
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
  is_required: boolean;
  estimated_minutes: number | null;
  completion_requirement: string | null;
  passing_score: number | null;
  prerequisite_lesson_id: string | null;
  unit: { id: string; title: string; description: string; display_order: number };
  program: { id: string; title: string; description: string };
  is_published: boolean;
  preview: boolean;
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
  previous_lesson: { id: string; title: string; lesson_type?: string } | null;
  next_lesson: { id: string; title: string; lesson_type?: string } | null;
  training_status: AcademyHome;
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
  is_required: boolean;
  is_published: boolean;
  is_archived: boolean;
  estimated_minutes: number | null;
  created_at?: string;
  updated_at?: string;
  quiz_questions?: AcademyAdminQuizQuestion[];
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
  lessons: AcademyAdminLesson[];
}

export interface AcademyAdminProgram {
  id: string;
  title: string;
  description: string;
  display_order: number;
  is_published: boolean;
  is_archived: boolean;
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
  training_status: TrainingStatusSlug;
  training_status_label: string;
  training_completion_percent: number;
  training_qualified_at: string | null;
  training_retraining_required: boolean;
  training_awaiting_configuration: boolean;
  training_restricted: boolean;
  assigned_programs: AcademyProgramSummary[];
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
    training_retraining_required: boolean;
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
  }>;
  completed_lessons: Array<Record<string, unknown>>;
  outstanding_lessons: Array<Record<string, unknown>>;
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
  training_statuses: string[];
}
