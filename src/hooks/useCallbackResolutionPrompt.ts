/**
 * frontend/src/hooks/useCallbackResolutionPrompt.ts
 *
 * State/actions for the global Phase 2C lightweight post-call callback
 * resolution prompt. The presenter consumes this prop-bag; all API calls and
 * navigation side effects live here.
 */

import { useEffect, useState } from 'preact/hooks';
import { useLocation } from 'wouter-preact';
import { useVoice } from './useVoice';
import { pendingCallbackScheduleContext } from './callbackPromptContext';
import {
  apiDismissCallback,
  apiKeepCallbackOutstanding,
  apiResolveCallback,
} from '../api/client';

export function useCallbackResolutionPrompt() {
  const voice = useVoice();
  const prompt = voice.callbackPrompt;
  const [, navigate] = useLocation();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dismissOpen, setDismissOpen] = useState(false);
  const [dismissReason, setDismissReason] = useState('already_handled');
  const [dismissNotes, setDismissNotes] = useState('');
  const [spokeWithContact, setSpokeWithContact] = useState(false);

  const promptKey = prompt?.obligationId || null;
  useEffect(() => {
    // Never infer human contact from browser call acceptance; require explicit
    // employee confirmation for each prompt occurrence.
    setSpokeWithContact(false);
  }, [promptKey]);

  const reset = () => {
    setNote('');
    setError(null);
    setBusy(false);
    setDismissOpen(false);
    setDismissNotes('');
    setSpokeWithContact(false);
  };

  const close = () => {
    reset();
    voice.clearCallbackPrompt();
  };

  const finish = () => {
    reset();
    voice.clearCallbackPrompt();
    window.dispatchEvent(new CustomEvent('callbacks-changed'));
    window.dispatchEvent(new CustomEvent('calls-refresh'));
  };

  const handleResolve = async () => {
    if (!prompt) return;
    setBusy(true);
    setError(null);
    try {
      await apiResolveCallback(prompt.obligationId, {
        channel: prompt.connected ? 'call' : 'manual',
        source_type: prompt.callSid ? 'call_log' : null,
        source_id: prompt.callSid || null,
        successful_contact: spokeWithContact,
        reason: 'Resolved after callback call',
        note: note.trim() || null,
      });
      finish();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not resolve this callback.');
      setBusy(false);
    }
  };

  const handleKeep = async () => {
    if (!prompt) return;
    setBusy(true);
    setError(null);
    try {
      await apiKeepCallbackOutstanding(prompt.obligationId, {
        call_sid: prompt.callSid,
        successful_contact: spokeWithContact,
        note: note.trim() || null,
      });
      finish();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update this callback.');
      setBusy(false);
    }
  };

  const handleScheduleNext = () => {
    if (!prompt) return;
    // Preserve the employee's internal note and supporting call context in
    // memory, never in URL parameters.
    pendingCallbackScheduleContext.value = {
      obligationId: prompt.obligationId,
      note: note.trim(),
      callSid: prompt.callSid,
      successfulContact: spokeWithContact,
    };
    const params = new URLSearchParams();
    params.set('obligation', prompt.obligationId);
    params.set('schedule', '1');
    reset();
    voice.clearCallbackPrompt();
    navigate(`/calls?${params.toString()}`);
  };

  const handleDismiss = async () => {
    if (!prompt) return;
    if (dismissReason === 'other' && !dismissNotes.trim()) {
      setError('Notes are required when dismissing with reason Other.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await apiDismissCallback(prompt.obligationId, {
        reason: dismissReason,
        notes: dismissNotes.trim() || note.trim() || null,
      });
      finish();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not dismiss this callback.');
      setBusy(false);
    }
  };

  return {
    prompt,
    note,
    setNote,
    busy,
    error,
    dismissOpen,
    setDismissOpen,
    dismissReason,
    setDismissReason,
    dismissNotes,
    setDismissNotes,
    spokeWithContact,
    setSpokeWithContact,
    close,
    handleResolve,
    handleKeep,
    handleScheduleNext,
    handleDismiss,
  };
}
