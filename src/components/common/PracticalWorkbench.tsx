/**
 * frontend/src/components/common/PracticalWorkbench.tsx
 *
 * Isolated training-mode workbench for DBA Academy guided practical exercises
 * and independent assessments. Uses semantic actions (not DOM selectors /
 * button text) and displays corrective feedback from server-side state
 * validation. The production components/interfaces remain the source of truth
 * for real CRM workflows; this workbench demonstrates the reusable framework
 * against dummy sandbox data.
 */

import { useEffect, useState } from 'preact/hooks';
import type {
  AcademyAssessmentResult,
  AcademyPracticalWorkspace,
} from '../../lib/academy';
import { Alert, Badge, Button, Card, CardBody, CardTitle, FormField, TextArea, TextInput } from '../ui';

export interface PracticalWorkbenchProps {
  workspace: AcademyPracticalWorkspace;
  feedback: string | null;
  isBusy: boolean;
  isResetting: boolean;
  /** Preview mode: shows the sandbox snapshot but disables every interaction. */
  readOnly?: boolean;
  assessmentResult?: AcademyAssessmentResult | null;
  onAction: (actionKey: string, payload: Record<string, unknown>) => Promise<void>;
  onReset: () => Promise<void>;
  onSubmitAssessment?: () => Promise<void>;
}

function nextTuesdayLocalInput(): string {
  const now = new Date();
  const day = now.getDay(); // 0 Sun .. 6 Sat
  let delta = (2 - day + 7) % 7;
  if (delta === 0 && now.getHours() >= 10) delta = 7;
  const target = new Date(now);
  target.setDate(now.getDate() + delta);
  target.setHours(10, 0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${target.getFullYear()}-${pad(target.getMonth() + 1)}-${pad(target.getDate())}T${pad(target.getHours())}:${pad(target.getMinutes())}`;
}

export function PracticalWorkbench({
  workspace,
  feedback,
  isBusy,
  isResetting,
  readOnly = false,
  assessmentResult,
  onAction,
  onReset,
  onSubmitAssessment,
}: PracticalWorkbenchProps) {
  const isExercise = workspace.lesson_type === 'exercise';
  const isCompleted = isExercise ? Boolean(workspace.completed) : Boolean(workspace.is_completed);
  const sandbox = workspace.sandbox;
  const sessionState = (sandbox.state ?? {}) as Record<string, unknown>;
  const selectedListKey = typeof sessionState.selected_list_key === 'string'
    ? sessionState.selected_list_key
    : null;
  const selectedAgentKey = String(
    sessionState.selected_agent_key || sessionState.current_agent_key || '',
  );
  const selectedAgent = sandbox.agents.find((agent) => agent.key === selectedAgentKey) || null;

  const [emailDraft, setEmailDraft] = useState('');
  const [notesDraft, setNotesDraft] = useState('');
  const [followUpAt, setFollowUpAt] = useState('');

  useEffect(() => {
    setEmailDraft(selectedAgent?.email ?? '');
    setNotesDraft(selectedAgent?.notes ?? '');
  }, [selectedAgentKey]);

  useEffect(() => {
    if (selectedAgent && !followUpAt) {
      setFollowUpAt(nextTuesdayLocalInput());
    }
  }, [selectedAgentKey, followUpAt, selectedAgent]);

  useEffect(() => {
    if (!selectedAgent) {
      setFollowUpAt('');
    }
  }, [selectedAgentKey]);

  const lists = sandbox.lists ?? [];
  const agents = sandbox.agents ?? [];
  const events = sandbox.events ?? [];
  const agentNameById = new Map(agents.map((agent) => [agent.id, agent.full_name]));
  const listNameById = new Map(lists.map((list) => [list.id, list.name]));

  const disabled = isBusy || isResetting || readOnly;
  const exerciseLockedForActions = isExercise && isCompleted;

  const currentStepIndex = workspace.current_step_index ?? 0;
  const totalSteps = workspace.total_steps ?? 0;
  const completedSteps = workspace.steps_completed ?? 0;

  const submitFollowUp = () => {
    if (!selectedAgent) return;
    let iso = '';
    if (followUpAt) {
      const d = new Date(followUpAt);
      iso = Number.isNaN(d.getTime()) ? followUpAt : d.toISOString();
    }
    void onAction('schedule_agent_followup', {
      agent_key: selectedAgent.key,
      follow_up_at: iso,
      notes: notesDraft || 'Follow-up scheduled during training exercise',
    });
  };

  return (
    <div class="space-y-4" data-testid="practical-workbench">
      <Alert variant="info" testId="workbench-training-mode">
        {readOnly ? (
          <>
            <strong>Preview Mode</strong> — read-only isolated sandbox snapshot. Practical
            actions are disabled; no progress, assessment history, qualification records,
            or production CRM data can be modified.
          </>
        ) : (
          <>
            <strong>Training Mode</strong> — isolated practice workspace. All data here is dummy
            sandbox data; no real calls, texts, emails, or production records are affected.
          </>
        )}
      </Alert>

      {isExercise ? (
        <Card>
          <CardBody>
            <div class="flex flex-wrap items-center justify-between gap-2">
              <CardTitle size="base">
                Guided Exercise
                {isCompleted && <Badge variant="success" size="sm" className="ml-2">Completed</Badge>}
              </CardTitle>
              <span class="text-sm font-semibold" data-testid="exercise-progress-label">
                Step {Math.min(currentStepIndex + 1, Math.max(totalSteps, 1))} of {totalSteps}
              </span>
            </div>
            {workspace.scenario && (
              <p class="text-sm text-base-content/70 mt-1">{workspace.scenario}</p>
            )}
            <div class="mt-2">
              <progress
                class="progress progress-primary w-full"
                value={completedSteps}
                max={Math.max(totalSteps, 1)}
              />
            </div>
            {!isCompleted && workspace.current_step && (
              <div
                class="mt-4 p-3 rounded-box border-2 border-info bg-info/10"
                data-testid="exercise-instruction"
                data-highlight={workspace.current_step.highlight || ''}
              >
                <div class="text-xs uppercase tracking-wide text-base-content/60 font-semibold">
                  Current Instruction
                </div>
                <p class="mt-1 font-medium">{workspace.current_step.instruction}</p>
              </div>
            )}
            {isCompleted && (
              <Alert variant="success" className="mt-4" testId="exercise-completed">
                Exercise complete. You can reset the exercise to practice again.
              </Alert>
            )}
          </CardBody>
        </Card>
      ) : (
        <Card>
          <CardBody>
            <div class="flex flex-wrap items-center justify-between gap-2">
              <CardTitle size="base">
                Independent Practical Assessment
                {workspace.is_completed && (
                  <Badge variant="success" size="sm" className="ml-2">Passed</Badge>
                )}
              </CardTitle>
              <Badge variant="ghost" size="sm">
                Attempts: {workspace.attempts_count ?? 0}
              </Badge>
            </div>
            {workspace.configured ? (
              <div class="mt-2" data-testid="assessment-scenario">
                <div class="text-xs uppercase tracking-wide text-base-content/60 font-semibold">
                  Business Situation
                </div>
                <p class="font-medium mt-1">{workspace.scenario}</p>
                <p class="text-sm text-base-content/60 mt-2">
                  Determine the necessary actions yourself, perform them in the training
                  workspace below, then submit your assessment. Outcomes are validated from the
                  resulting training state.
                </p>
              </div>
            ) : (
              <Alert variant="warning" className="mt-3">
                This assessment is not configured yet. Contact your administrator.
              </Alert>
            )}
          </CardBody>
        </Card>
      )}

      {feedback && (
        <Alert
          variant={assessmentResult ? (assessmentResult.passed ? 'success' : 'warning') : 'info'}
          role="status"
          testId="practical-feedback"
        >
          {feedback}
        </Alert>
      )}

      {assessmentResult && (
        <Card testId="assessment-result">
          <CardBody>
            <CardTitle size="base">
              Assessment Result:{' '}
              <Badge variant={assessmentResult.passed ? 'success' : 'error'} size="sm">
                {assessmentResult.passed ? 'Passed' : 'Not Passed'}
              </Badge>
            </CardTitle>
            <div class="mt-2 space-y-1">
              {assessmentResult.outcomes.map((outcome) => (
                <div key={outcome.id} class="flex items-center gap-2 text-sm">
                  <Badge variant={outcome.passed ? 'success' : 'error'} size="xs">
                    {outcome.passed ? 'Met' : 'Missing'}
                  </Badge>
                  <span>{outcome.description || outcome.id}</span>
                </div>
              ))}
            </div>
          </CardBody>
        </Card>
      )}

      {/* Lists */}
      <Card>
        <CardBody>
          <CardTitle size="sm">Campaign Lists</CardTitle>
          <div class="flex flex-wrap gap-2 mt-2" data-highlight="list-picker">
            {lists.map((list) => (
              <Button
                key={list.id}
                size="sm"
                variant={selectedListKey === list.key ? 'primary' : 'ghost'}
                outline={selectedListKey !== list.key}
                disabled={disabled || exerciseLockedForActions}
                loading={disabled}
                onClick={() => void onAction('select_agent_list', { list_key: list.key })}
                testId={`training-list-${list.key}`}
              >
                {list.name}
              </Button>
            ))}
          </div>
        </CardBody>
      </Card>

      {/* Agents + detail */}
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card>
          <CardBody>
            <CardTitle size="sm">Agents</CardTitle>
            <div class="space-y-2 mt-2">
              {agents.length === 0 ? (
                <p class="text-sm text-base-content/50">No training agents available.</p>
              ) : (
                agents.map((agent) => {
                  const active = agent.key === selectedAgentKey;
                  return (
                    <button
                      key={agent.id}
                      type="button"
                      class={`w-full text-left p-3 rounded-box border transition ${
                        active
                          ? 'border-primary bg-primary/10'
                          : 'border-base-300 hover:bg-base-200'
                      }`}
                      disabled={disabled || exerciseLockedForActions}
                      onClick={() => void onAction('select_agent', { agent_key: agent.key })}
                      data-testid={`training-agent-${agent.key}`}
                    >
                      <div class="font-medium">{agent.full_name}</div>
                      <div class="text-xs text-base-content/60">{agent.phone}</div>
                      <div class="text-xs text-base-content/60 mt-1">
                        {agent.list_id ? listNameById.get(agent.list_id) || 'Unlisted' : 'Unlisted'}
                      </div>
                      {agent.email && (
                        <div class="text-xs text-base-content/60 mt-1 truncate">{agent.email}</div>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </CardBody>
        </Card>

        <Card className="lg:col-span-2">
          <CardBody>
            <CardTitle size="sm">
              {selectedAgent ? `Agent Record — ${selectedAgent.full_name}` : 'Agent Record'}
            </CardTitle>
            {!selectedAgent ? (
              <p class="text-sm text-base-content/50 mt-2">
                Select a campaign list and open an agent record to begin.
              </p>
            ) : (
              <div class="mt-2 space-y-4">
                <div class="flex flex-wrap gap-2 text-xs text-base-content/70">
                  <Badge variant="ghost" size="sm">{selectedAgent.phone}</Badge>
                  <Badge variant="ghost" size="sm">
                    List: {selectedAgent.list_id ? listNameById.get(selectedAgent.list_id) || 'Unlisted' : 'Unlisted'}
                  </Badge>
                  <Badge variant="ghost" size="sm">Status: {selectedAgent.connection_status}</Badge>
                  {selectedAgent.brokerage && (
                    <Badge variant="ghost" size="sm">{selectedAgent.brokerage}</Badge>
                  )}
                </div>

                <div data-highlight="agent-email">
                  <FormField label="Agent Email">
                    <div class="flex gap-2">
                      <TextInput
                        type="email"
                        placeholder="agent@example.com"
                        value={emailDraft}
                        onInput={(e) => setEmailDraft((e.target as HTMLInputElement).value)}
                        disabled={disabled || exerciseLockedForActions}
                        data-testid="agent-email-input"
                      />
                      <Button
                        size="sm"
                        disabled={disabled || exerciseLockedForActions}
                        onClick={() =>
                          void onAction('save_agent_email', {
                            agent_key: selectedAgent.key,
                            email: emailDraft,
                          })
                        }
                        testId="save-agent-email-btn"
                      >
                        Save
                      </Button>
                    </div>
                  </FormField>
                </div>

                <div data-highlight="agent-notes">
                  <FormField label="Call Notes">
                    <TextArea
                      rows={3}
                      placeholder="Record call notes..."
                      value={notesDraft}
                      onInput={(e) => setNotesDraft((e.target as HTMLTextAreaElement).value)}
                      disabled={disabled || exerciseLockedForActions}
                      data-testid="agent-notes-input"
                    />
                    <div class="mt-2">
                      <Button
                        size="sm"
                        variant="ghost"
                        outline
                        disabled={disabled || exerciseLockedForActions}
                        onClick={() =>
                          void onAction('save_agent_notes', {
                            agent_key: selectedAgent.key,
                            notes: notesDraft,
                          })
                        }
                        testId="save-agent-notes-btn"
                      >
                        Save Notes
                      </Button>
                    </div>
                  </FormField>
                </div>

                <div data-highlight="agent-followup">
                  <FormField
                    label="Schedule Follow-Up"
                    hint="Follow-up creates a calendar event and moves the agent to the Nurture list."
                  >
                    <div class="flex flex-wrap gap-2 items-center">
                      <TextInput
                        type="datetime-local"
                        value={followUpAt}
                        onInput={(e) => setFollowUpAt((e.target as HTMLInputElement).value)}
                        disabled={disabled || exerciseLockedForActions}
                        className="max-w-xs"
                        data-testid="agent-followup-input"
                      />
                      <Button
                        size="sm"
                        disabled={disabled || exerciseLockedForActions}
                        onClick={submitFollowUp}
                        testId="schedule-agent-followup-btn"
                      >
                        Schedule Follow-Up
                      </Button>
                    </div>
                  </FormField>
                </div>

                <div data-highlight="advance-next">
                  <Button
                    variant="ghost"
                    outline
                    size="sm"
                    disabled={disabled || exerciseLockedForActions}
                    onClick={() =>
                      void onAction('advance_to_next_agent', {
                        agent_key: selectedAgent.key,
                      })
                    }
                    testId="advance-next-agent-btn"
                  >
                    Advance to Next Agent
                  </Button>
                </div>
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      {/* Scheduled events */}
      <Card>
        <CardBody>
          <CardTitle size="sm">Training Calendar Events</CardTitle>
          {events.length === 0 ? (
            <p class="text-sm text-base-content/50 mt-2">No events scheduled yet.</p>
          ) : (
            <div class="space-y-2 mt-2">
              {events.map((event) => (
                <div
                  key={event.id}
                  class="flex flex-wrap items-center gap-2 text-sm p-2 rounded-box bg-base-200"
                >
                  <Badge variant="info" size="xs">{event.status}</Badge>
                  <span class="font-medium">
                    {event.agent_id ? agentNameById.get(event.agent_id) || 'Agent' : 'Lead'}
                  </span>
                  <span class="text-base-content/60">
                    {event.event_time ? new Date(event.event_time).toLocaleString() : ''}
                  </span>
                  {event.notes && <span class="text-base-content/60">— {event.notes}</span>}
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>

      {!readOnly && (
        <div class="flex flex-wrap gap-2">
          {!isExercise && onSubmitAssessment && (
            <Button
              onClick={() => void onSubmitAssessment()}
              loading={disabled}
              disabled={disabled || !workspace.configured}
              testId="submit-assessment-btn"
            >
              Submit Assessment
            </Button>
          )}
          <Button
            variant="ghost"
            outline
            onClick={() => void onReset()}
            loading={isResetting}
            disabled={disabled}
            testId="reset-workbench-btn"
          >
            Reset Training Workspace
          </Button>
        </div>
      )}
    </div>
  );
}
