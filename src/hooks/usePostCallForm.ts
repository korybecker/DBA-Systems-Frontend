/**
 * frontend/src/hooks/usePostCallForm.ts
 *
 * State, draft persistence, and coordinated API submission for the Phase 2D
 * unified post-call workflow. Shared by Power Dialer (inline), direct and
 * inbound calls (global host), and Call-detail backfill. Presenters receive a
 * pure prop-bag from this hook.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  apiSubmitPostCallOutcome,
  type OrgOperator,
} from '../api/client';
import { authState } from '../lib/auth';
import {
  POST_CALL_MEANINGFUL_CONFIRMABLE,
  POST_CALL_TECHNICAL_OUTCOMES,
  computeMeaningful,
  draftStorageKey,
  isHumanOutcome,
  newSubmissionId,
  outcomeOrderForContact,
  RELATIONSHIP_REASON_OPTIONS,
  type CallbackResolutionChoice,
  type OutcomeOption,
  type PostCallActionPayload,
  type PostCallContext,
  type PostCallOutcome,
  type PostCallOutcomeResponse,
} from '../lib/postCall';

export type PostCallSurface = 'dialer' | 'direct' | 'inbound' | 'backfill';

interface UsePostCallFormOptions {
  context: PostCallContext;
  surface: PostCallSurface;
  operators: OrgOperator[];
  initialNote?: string;
  onNoteChange?: (note: string) => void;
  onSubmitted: (result: PostCallOutcomeResponse, options: { moveToCallAgain: boolean }) => void;
  onCancel?: () => void;
  allowCallAgainQueue?: boolean;
}

function defaultResolution(outcome: PostCallOutcome | null): CallbackResolutionChoice {
  if (outcome === 'productive_conversation' || outcome === 'not_interested') return 'resolve';
  if (outcome === 'requested_callback') return 'schedule_next';
  return 'keep_outstanding';
}

function toIsoOrNull(localValue: string): string | null {
  if (!localValue) return null;
  const parsed = new Date(localValue);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

export function usePostCallForm({
  context,
  surface,
  operators,
  initialNote,
  onNoteChange,
  onSubmitted,
  onCancel,
  allowCallAgainQueue = false,
}: UsePostCallFormOptions) {
  const storageKey = draftStorageKey(context.call_sid, context.call_id);
  const saved = useMemo(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }, [storageKey]);

  const currentUserId = authState.value.profile?.id || '';
  const hasOpenObligation = !!context.open_obligation;
  const contactType = context.contact_type;
  const isUnknown = context.is_unknown || !contactType;
  const canRelationship = contactType === 'agent' || contactType === 'buyer';
  const canLeadAssign = contactType === 'lead';

  const options: OutcomeOption[] = useMemo(
    () => outcomeOrderForContact(contactType, context.allowed_outcomes),
    [contactType, context.allowed_outcomes],
  );

  const [selectedOutcome, setSelectedOutcome] = useState<PostCallOutcome | null>(
    saved?.outcome || null,
  );
  const [meaningfulConfirmed, setMeaningfulConfirmed] = useState<boolean>(
    !!saved?.meaningfulConfirmed,
  );
  const [note, setNote] = useState<string>(
    saved?.note ?? initialNote ?? '',
  );
  const [dncConfirmed, setDncConfirmed] = useState<boolean>(!!saved?.dncConfirmed);
  const [dncReason, setDncReason] = useState<string>(saved?.dncReason || '');

  const [scheduleOpen, setScheduleOpen] = useState<boolean>(!!saved?.scheduleOpen);
  const [schedulePurpose, setSchedulePurpose] = useState<'follow_up' | 'appointment'>(
    saved?.schedulePurpose || 'follow_up',
  );
  const [scheduleTime, setScheduleTime] = useState<string>(saved?.scheduleTime || '');
  const [scheduleAssignee, setScheduleAssignee] = useState<string>(
    saved?.scheduleAssignee ?? currentUserId,
  );
  const [scheduleNotes, setScheduleNotes] = useState<string>(saved?.scheduleNotes || '');

  const [relationshipOpen, setRelationshipOpen] = useState<boolean>(
    !!saved?.relationshipOpen,
  );
  const [relationshipStatus, setRelationshipStatus] = useState<string>(
    saved?.relationshipStatus || 'Nurture',
  );
  const [relationshipReason, setRelationshipReason] = useState<string>(
    saved?.relationshipReason || '',
  );
  const [relationshipNotes, setRelationshipNotes] = useState<string>(
    saved?.relationshipNotes || '',
  );

  const [leadAssignOpen, setLeadAssignOpen] = useState<boolean>(!!saved?.leadAssignOpen);
  const [leadAssignee, setLeadAssignee] = useState<string>(saved?.leadAssignee || '');

  const [callbackResolution, setCallbackResolution] = useState<CallbackResolutionChoice>(
    saved?.callbackResolution || defaultResolution(saved?.outcome || null),
  );
  const [callbackTime, setCallbackTime] = useState<string>(saved?.callbackTime || '');
  const [callbackAssignee, setCallbackAssignee] = useState<string>(
    saved?.callbackAssignee ?? currentUserId,
  );
  const [callbackNotes, setCallbackNotes] = useState<string>(saved?.callbackNotes || '');
  const [callbackDismissReason, setCallbackDismissReason] = useState<string>(
    saved?.callbackDismissReason || 'already_handled',
  );

  const [requestedCallbackTime, setRequestedCallbackTime] = useState<string>(
    saved?.requestedCallbackTime || '',
  );
  const [requestedCallbackAssignee, setRequestedCallbackAssignee] = useState<string>(
    saved?.requestedCallbackAssignee ?? currentUserId,
  );

  const [contactAction, setContactAction] = useState<'none' | 'associate' | 'create'>(
    saved?.contactAction || 'none',
  );
  const [candidateKey, setCandidateKey] = useState<string>(saved?.candidateKey || '');
  const [newContactName, setNewContactName] = useState<string>(saved?.newContactName || '');
  const [newContactAddress, setNewContactAddress] = useState<string>(
    saved?.newContactAddress || '',
  );
  const [classification, setClassification] = useState<string>(
    saved?.classification || '',
  );

  const [callAgain, setCallAgain] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submissionIdRef = useRef<string>(newSubmissionId());

  useEffect(() => {
    const payload = {
      outcome: selectedOutcome,
      meaningfulConfirmed,
      note,
      dncConfirmed,
      dncReason,
      scheduleOpen,
      schedulePurpose,
      scheduleTime,
      scheduleAssignee,
      scheduleNotes,
      relationshipOpen,
      relationshipStatus,
      relationshipReason,
      relationshipNotes,
      leadAssignOpen,
      leadAssignee,
      callbackResolution,
      callbackTime,
      callbackAssignee,
      callbackNotes,
      callbackDismissReason,
      requestedCallbackTime,
      requestedCallbackAssignee,
      contactAction,
      candidateKey,
      newContactName,
      newContactAddress,
      classification,
    };
    try {
      localStorage.setItem(storageKey, JSON.stringify(payload));
    } catch {
      /* storage failures are non-fatal */
    }
  }, [
    storageKey,
    selectedOutcome,
    meaningfulConfirmed,
    note,
    dncConfirmed,
    dncReason,
    scheduleOpen,
    schedulePurpose,
    scheduleTime,
    scheduleAssignee,
    scheduleNotes,
    relationshipOpen,
    relationshipStatus,
    relationshipReason,
    relationshipNotes,
    leadAssignOpen,
    leadAssignee,
    callbackResolution,
    callbackTime,
    callbackAssignee,
    callbackNotes,
    callbackDismissReason,
    requestedCallbackTime,
    requestedCallbackAssignee,
    contactAction,
    candidateKey,
    newContactName,
    newContactAddress,
    classification,
  ]);

  const handleNoteChange = useCallback(
    (value: string) => {
      setNote(value);
      onNoteChange?.(value);
    },
    [onNoteChange],
  );

  const chooseOutcome = useCallback(
    (outcome: PostCallOutcome) => {
      setSelectedOutcome(outcome);
      setError(null);
      if (!POST_CALL_MEANINGFUL_CONFIRMABLE.includes(outcome)) {
        setMeaningfulConfirmed(false);
      }
      setCallbackResolution(defaultResolution(outcome));
      if (outcome !== 'do_not_contact') {
        setDncConfirmed(false);
      }
      if (outcome === 'requested_callback' && hasOpenObligation) {
        setCallbackResolution('schedule_next');
      }
    },
    [hasOpenObligation],
  );

  const outcomeIsTechnical = !!selectedOutcome && POST_CALL_TECHNICAL_OUTCOMES.includes(selectedOutcome);
  const outcomeIsHuman = isHumanOutcome(selectedOutcome);
  const needsMeaningfulConfirmation =
    !!selectedOutcome && POST_CALL_MEANINGFUL_CONFIRMABLE.includes(selectedOutcome);
  const meaningfulWillBeRecorded = selectedOutcome
    ? computeMeaningful(selectedOutcome, meaningfulConfirmed)
    : false;
  const showCallbackResolution =
    hasOpenObligation &&
    !!selectedOutcome &&
    outcomeIsHuman &&
    selectedOutcome !== 'do_not_contact';
  const showRequestedCallbackSchedule =
    selectedOutcome === 'requested_callback' && !hasOpenObligation;
  const showDncConfirmation = selectedOutcome === 'do_not_contact';

  const relationshipReasons = RELATIONSHIP_REASON_OPTIONS[relationshipStatus] || [];
  const relationshipReasonRequired =
    relationshipStatus === 'Nurture' || relationshipStatus === 'Disqualified';

  const scheduleInvalid = scheduleOpen && (!scheduleTime || !schedulePurpose);
  const relationshipInvalid =
    relationshipOpen &&
    (!relationshipStatus || (relationshipReasonRequired && !relationshipReason));
  const callbackScheduleInvalid =
    showCallbackResolution &&
    callbackResolution === 'schedule_next' &&
    !callbackTime;
  const dncSubmitBlocked = showDncConfirmation && !dncConfirmed;
  const contactInvalid =
    isUnknown &&
    contactAction === 'create' &&
    !newContactAddress.trim() &&
    selectedOutcome !== 'do_not_contact';
  const canSubmit =
    !!selectedOutcome &&
    !submitting &&
    !scheduleInvalid &&
    !relationshipInvalid &&
    !callbackScheduleInvalid &&
    !dncSubmitBlocked &&
    !contactInvalid &&
    !(showCallbackResolution && !callbackResolution);

  const buildPayload = useCallback(() => {
    if (!selectedOutcome) return null;
    const actions: PostCallActionPayload[] = [];
    const tz =
      typeof Intl !== 'undefined'
        ? Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
        : 'UTC';

    if (isUnknown && contactAction === 'associate' && candidateKey) {
      const [ctype, cid] = candidateKey.split(':', 2);
      const normalized = ctype === 'prospect' ? 'lead' : ctype;
      if (cid && (normalized === 'lead' || normalized === 'agent' || normalized === 'buyer')) {
        actions.push({
          type: 'associate_contact',
          contact_type: normalized,
          contact_id: cid,
        });
      }
    }
    if (isUnknown && contactAction === 'create' && newContactAddress.trim()) {
      actions.push({
        type: 'create_contact',
        contact_type: 'lead',
        full_name: newContactName.trim() || null,
        address: newContactAddress.trim(),
      });
    }
    if (classification) {
      actions.push({
        type: 'classify_phone',
        classification: classification as any,
        notes: note.trim() || null,
        confirmed: true,
        persist: true,
      });
    }
    if (scheduleOpen && scheduleTime) {
      actions.push({
        type: 'schedule_event',
        purpose: schedulePurpose,
        event_time: toIsoOrNull(scheduleTime) as string,
        assigned_operator_id: scheduleAssignee || null,
        notes: scheduleNotes.trim() || null,
      });
    }
    if (relationshipOpen && canRelationship) {
      actions.push({
        type: 'relationship_update',
        contact_type: contactType === 'agent' ? 'agent' : 'buyer',
        status: relationshipStatus,
        reason: relationshipReason || null,
        notes: relationshipNotes.trim() || null,
      });
    }
    if (leadAssignOpen && canLeadAssign && leadAssignee) {
      actions.push({ type: 'assign_representative', operator_id: leadAssignee });
    }
    if (showDncConfirmation) {
      actions.push({
        type: 'do_not_contact',
        confirmed: true,
        reason: dncReason.trim() || null,
      });
    } else if (showCallbackResolution && callbackResolution) {
      actions.push({
        type: 'callback_resolution',
        obligation_id: context.open_obligation?.id || null,
        resolution: callbackResolution,
        scheduled_for:
          callbackResolution === 'schedule_next' ? toIsoOrNull(callbackTime) : null,
        timezone: callbackResolution === 'schedule_next' ? tz : null,
        assigned_operator_id:
          callbackResolution === 'schedule_next' ? callbackAssignee || null : null,
        notes: callbackNotes.trim() || null,
        dismissal_reason:
          callbackResolution === 'dismiss' ? (callbackDismissReason as any) : undefined,
      });
    }
    return {
      call_id: context.call_id,
      call_sid: context.call_sid,
      business_outcome: selectedOutcome,
      meaningful_confirmed:
        needsMeaningfulConfirmation && meaningfulConfirmed ? true : false,
      note: note.trim() || null,
      requested_callback_scheduled_for:
        showRequestedCallbackSchedule
          ? toIsoOrNull(requestedCallbackTime) || null
          : null,
      requested_callback_timezone:
        showRequestedCallbackSchedule ? tz : null,
      requested_callback_assignee_id:
        showRequestedCallbackSchedule && requestedCallbackAssignee
          ? requestedCallbackAssignee
          : null,
      actions,
    };
  }, [
    selectedOutcome,
    isUnknown,
    contactAction,
    candidateKey,
    newContactAddress,
    newContactName,
    classification,
    note,
    scheduleOpen,
    scheduleTime,
    schedulePurpose,
    scheduleAssignee,
    scheduleNotes,
    relationshipOpen,
    canRelationship,
    contactType,
    relationshipStatus,
    relationshipReason,
    relationshipNotes,
    leadAssignOpen,
    canLeadAssign,
    leadAssignee,
    showDncConfirmation,
    dncReason,
    showCallbackResolution,
    callbackResolution,
    context.open_obligation?.id,
    callbackTime,
    callbackAssignee,
    callbackNotes,
    callbackDismissReason,
    context.call_id,
    context.call_sid,
    needsMeaningfulConfirmation,
    meaningfulConfirmed,
    showRequestedCallbackSchedule,
    requestedCallbackTime,
    requestedCallbackAssignee,
  ]);

  const submit = useCallback(async () => {
    const payload = buildPayload();
    if (!payload || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const result = await apiSubmitPostCallOutcome(payload, submissionIdRef.current);
      try {
        localStorage.removeItem(storageKey);
      } catch {
        /* ignore */
      }
      submissionIdRef.current = newSubmissionId();
      setSubmitting(false);
      onSubmitted(result, { moveToCallAgain: callAgain });
    } catch (err: any) {
      setSubmitting(false);
      // Preserve every field and draft; retry reuses the same idempotency key.
      setError(
        err?.detail?.detail || err?.detail || err?.message || 'Unable to save the outcome',
      );
    }
  }, [buildPayload, submitting, storageKey, onSubmitted, callAgain]);

  return {
    context,
    surface,
    operators,
    options,
    selectedOutcome,
    chooseOutcome,
    outcomeIsTechnical,
    outcomeIsHuman,
    needsMeaningfulConfirmation,
    meaningfulConfirmed,
    setMeaningfulConfirmed,
    meaningfulWillBeRecorded,
    note,
    handleNoteChange,
    dncConfirmed,
    setDncConfirmed,
    dncReason,
    setDncReason,
    showDncConfirmation,
    scheduleOpen,
    setScheduleOpen,
    schedulePurpose,
    setSchedulePurpose,
    scheduleTime,
    setScheduleTime,
    scheduleAssignee,
    setScheduleAssignee,
    scheduleNotes,
    setScheduleNotes,
    relationshipOpen,
    setRelationshipOpen,
    canRelationship,
    relationshipStatus,
    setRelationshipStatus,
    relationshipReason,
    setRelationshipReason,
    relationshipReasons,
    relationshipReasonRequired,
    relationshipNotes,
    setRelationshipNotes,
    canLeadAssign,
    leadAssignOpen,
    setLeadAssignOpen,
    leadAssignee,
    setLeadAssignee,
    showCallbackResolution,
    callbackResolution,
    setCallbackResolution,
    callbackTime,
    setCallbackTime,
    callbackAssignee,
    setCallbackAssignee,
    callbackNotes,
    setCallbackNotes,
    callbackDismissReason,
    setCallbackDismissReason,
    showRequestedCallbackSchedule,
    requestedCallbackTime,
    setRequestedCallbackTime,
    requestedCallbackAssignee,
    setRequestedCallbackAssignee,
    isUnknown,
    contactAction,
    setContactAction,
    candidateKey,
    setCandidateKey,
    newContactName,
    setNewContactName,
    newContactAddress,
    setNewContactAddress,
    classification,
    setClassification,
    allowCallAgainQueue,
    callAgain,
    setCallAgain,
    submitting,
    error,
    canSubmit,
    submit,
    onCancel,
    guidance: context.guidance,
    openObligation: context.open_obligation,
    currentUserId,
  };
}
