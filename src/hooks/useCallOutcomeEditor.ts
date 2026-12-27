/**
 * frontend/src/hooks/useCallOutcomeEditor.ts
 *
 * Calls-workspace backfill/correction UI state for Phase 2D: loads post-call
 * context for a selected call, submits a backfilled outcome via the shared
 * unified form, and submits audited corrections with a required reason.
 */

import { useCallback, useRef, useState } from 'preact/hooks';
import {
  apiCorrectPostCallOutcome,
  apiGetPostCallContext,
  type OrgOperator,
} from '../api/client';
import type { CallItem } from '../lib/calls';
import type {
  PostCallContext,
  PostCallOutcome,
} from '../lib/postCall';
import {
  POST_CALL_MEANINGFUL_CONFIRMABLE,
  POST_CALL_OUTCOME_LABELS,
  newSubmissionId,
} from '../lib/postCall';
import { notifyPostCallChanged } from '../lib/postCallQueue';
import { useOrgOperators } from './useOrgOperators';

export interface UseCallOutcomeEditorResult {
  operators: OrgOperator[];
  mode: 'record' | 'correct' | null;
  call: CallItem | null;
  context: PostCallContext | null;
  loading: boolean;
  error: string | null;
  openRecord: (call: CallItem) => void;
  openCorrect: (call: CallItem) => void;
  close: () => void;
  handleRecorded: () => void;
  correctionOutcome: PostCallOutcome | '';
  setCorrectionOutcome: (v: PostCallOutcome | '') => void;
  correctionReason: string;
  setCorrectionReason: (v: string) => void;
  correctionMeaningful: boolean;
  setCorrectionMeaningful: (v: boolean) => void;
  correctionSubmitting: boolean;
  correctionError: string | null;
  canSubmitCorrection: boolean;
  submitCorrection: () => Promise<void>;
  correctionNeedsMeaningfulConfirm: boolean;
  outcomeLabels: typeof POST_CALL_OUTCOME_LABELS;
  outcomeOptions: Array<{ value: PostCallOutcome; label: string }>;
}

export function useCallOutcomeEditor(onChanged: () => void): UseCallOutcomeEditorResult {
  const { operators } = useOrgOperators();
  const [mode, setMode] = useState<'record' | 'correct' | null>(null);
  const [call, setCall] = useState<CallItem | null>(null);
  const [context, setContext] = useState<PostCallContext | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [correctionOutcome, setCorrectionOutcome] = useState<PostCallOutcome | ''>('');
  const [correctionReason, setCorrectionReason] = useState('');
  const [correctionMeaningful, setCorrectionMeaningful] = useState(false);
  const [correctionSubmitting, setCorrectionSubmitting] = useState(false);
  const [correctionError, setCorrectionError] = useState<string | null>(null);
  const submissionIdRef = useRef(newSubmissionId());

  const loadContext = useCallback(async (target: CallItem) => {
    setLoading(true);
    setError(null);
    setContext(null);
    try {
      const ctx = await apiGetPostCallContext({ callId: target.id });
      setContext(ctx);
    } catch (err: any) {
      setError(
        err?.detail?.detail || err?.detail || err?.message || 'Unable to load post-call context',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const openRecord = useCallback(
    (target: CallItem) => {
      setMode('record');
      setCall(target);
      submissionIdRef.current = newSubmissionId();
      void loadContext(target);
    },
    [loadContext],
  );

  const openCorrect = useCallback(
    (target: CallItem) => {
      setMode('correct');
      setCall(target);
      setCorrectionOutcome((target.business_outcome as PostCallOutcome) || '');
      setCorrectionReason('');
      setCorrectionMeaningful(false);
      setCorrectionError(null);
      submissionIdRef.current = newSubmissionId();
      void loadContext(target);
    },
    [loadContext],
  );

  const close = useCallback(() => {
    setMode(null);
    setCall(null);
    setContext(null);
    setError(null);
    setCorrectionError(null);
    setLoading(false);
  }, []);

  const handleRecorded = useCallback(() => {
    close();
    onChanged();
    notifyPostCallChanged();
  }, [close, onChanged]);

  const correctionNeedsMeaningfulConfirm =
    correctionOutcome !== '' &&
    POST_CALL_MEANINGFUL_CONFIRMABLE.includes(correctionOutcome as PostCallOutcome);
  const canSubmitCorrection =
    mode === 'correct' &&
    !!call &&
    correctionOutcome !== '' &&
    correctionReason.trim().length > 0 &&
    !correctionSubmitting;

  const submitCorrection = useCallback(async () => {
    if (!call || !correctionOutcome || !correctionReason.trim() || correctionSubmitting) return;
    setCorrectionSubmitting(true);
    setCorrectionError(null);
    try {
      await apiCorrectPostCallOutcome(
        call.id,
        {
          business_outcome: correctionOutcome,
          reason: correctionReason.trim(),
          ...(correctionNeedsMeaningfulConfirm ? { meaningful_confirmed: correctionMeaningful } : {}),
        },
        submissionIdRef.current,
      );
      submissionIdRef.current = newSubmissionId();
      setCorrectionSubmitting(false);
      close();
      onChanged();
      notifyPostCallChanged();
    } catch (err: any) {
      setCorrectionSubmitting(false);
      setCorrectionError(
        err?.detail?.detail || err?.detail || err?.message || 'Unable to correct the outcome',
      );
    }
  }, [
    call,
    correctionOutcome,
    correctionReason,
    correctionSubmitting,
    correctionNeedsMeaningfulConfirm,
    correctionMeaningful,
    close,
    onChanged,
  ]);

  return {
    operators,
    mode,
    call,
    context,
    loading,
    error,
    openRecord,
    openCorrect,
    close,
    handleRecorded,
    correctionOutcome,
    setCorrectionOutcome,
    correctionReason,
    setCorrectionReason,
    correctionMeaningful,
    setCorrectionMeaningful,
    correctionSubmitting,
    correctionError,
    canSubmitCorrection,
    submitCorrection,
    correctionNeedsMeaningfulConfirm,
    outcomeLabels: POST_CALL_OUTCOME_LABELS,
    outcomeOptions: (Object.keys(POST_CALL_OUTCOME_LABELS) as PostCallOutcome[]).map((value) => ({
      value,
      label: POST_CALL_OUTCOME_LABELS[value],
    })),
  };
}
