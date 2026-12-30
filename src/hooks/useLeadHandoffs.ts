/**
 * frontend/src/hooks/useLeadHandoffs.ts
 *
 * Phase 5C: authoritative opportunity responsibility and handoff lifecycle
 * for a single property lead. All API calls live here; presenters render
 * status and invoke the returned action methods.
 */

import { useCallback, useEffect, useState } from 'preact/hooks';
import {
  apiAcceptHandoff,
  apiCreateHandoff,
  apiDeclineHandoff,
  apiGetEligibleHandoffRecipients,
  apiGetHandoffs,
  apiGetLeadEvents,
  apiManagerAssignOpportunity,
  apiReassignHandoff,
  apiReturnHandoff,
  apiSelfAssignOpportunity,
  apiWithdrawHandoff,
  type EventRecord,
} from '../api/client';
import type {
  EligibleHandoffRecipient,
  HandoffCreatePayload,
  OpportunityHandoff,
} from '../lib/types';

export function useLeadHandoffs(leadId: string, onLeadChanged?: () => void | Promise<void>) {
  const [handoffs, setHandoffs] = useState<OpportunityHandoff[]>([]);
  const [historyHandoffs, setHistoryHandoffs] = useState<OpportunityHandoff[]>([]);
  const [recipients, setRecipients] = useState<EligibleHandoffRecipient[]>([]);
  const [appointments, setAppointments] = useState<EventRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [isLoadingRecipients, setIsLoadingRecipients] = useState(false);

  const refresh = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await apiGetHandoffs({ lead_id: leadId, per_page: 100 });
      const items = res.items || [];
      setHistoryHandoffs(items);
      setHandoffs(items.filter((h) => h.status === 'pending' || h.status === 'accepted'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load opportunity handoffs');
    } finally {
      setIsLoading(false);
    }
  }, [leadId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const loadRecipients = useCallback(async (q?: string) => {
    setIsLoadingRecipients(true);
    try {
      const res = await apiGetEligibleHandoffRecipients(q);
      setRecipients(res.items || []);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to load eligible recipients');
    } finally {
      setIsLoadingRecipients(false);
    }
  }, []);

  const loadAppointments = useCallback(async () => {
    try {
      const events = await apiGetLeadEvents(leadId);
      setAppointments(
        (events || []).filter(
          (e) => (e.event_purpose || 'follow_up') === 'appointment' && e.status !== 'Canceled',
        ),
      );
    } catch {
      setAppointments([]);
    }
  }, [leadId]);

  const afterMutation = useCallback(async () => {
    await refresh();
    await Promise.resolve(onLeadChanged?.());
  }, [refresh, onLeadChanged]);

  const runAction = useCallback(
    async (key: string, fn: () => Promise<unknown>, successMessage: string) => {
      setBusyAction(key);
      setActionError(null);
      setNotice(null);
      try {
        await fn();
        setNotice(successMessage);
        await afterMutation();
        return true;
      } catch (err) {
        setActionError(err instanceof Error ? err.message : 'Action failed');
        return false;
      } finally {
        setBusyAction(null);
      }
    },
    [afterMutation],
  );

  const createHandoff = useCallback(
    async (payload: HandoffCreatePayload, idempotencyKey: string) => {
      return runAction(
        'create',
        () => apiCreateHandoff(payload, idempotencyKey),
        'Handoff request sent. Responsibility remains with you until the recipient accepts.',
      );
    },
    [runAction],
  );

  const accept = useCallback(
    (id: string) =>
      runAction('accept:' + id, () => apiAcceptHandoff(id), 'Handoff accepted. Opportunity responsibility transferred.'),
    [runAction],
  );
  const decline = useCallback(
    (id: string, reason: string) =>
      runAction('decline:' + id, () => apiDeclineHandoff(id, reason), 'Handoff declined. Appointment remains with its current responsible employee.'),
    [runAction],
  );
  const withdraw = useCallback(
    (id: string, reason: string) =>
      runAction('withdraw:' + id, () => apiWithdrawHandoff(id, reason), 'Handoff withdrawn. The scheduled appointment was not cancelled.'),
    [runAction],
  );
  const returnHandoff = useCallback(
    (id: string, reason: string) =>
      runAction('return:' + id, () => apiReturnHandoff(id, reason), 'Handoff returned. Business progress was preserved.'),
    [runAction],
  );
  const reassign = useCallback(
    (id: string, toOperatorId: string, reason: string) =>
      runAction('reassign:' + id, () => apiReassignHandoff(id, toOperatorId, reason), 'Handoff reassigned.'),
    [runAction],
  );
  const selfAssign = useCallback(
    (note?: string) =>
      runAction(
        'self-assign',
        () => apiSelfAssignOpportunity(leadId, note),
        'You are now responsible for this opportunity.',
      ),
    [leadId, runAction],
  );
  const managerAssign = useCallback(
    (toOperatorId: string, reason: string, transferRelationship: boolean) =>
      runAction(
        'manager-assign',
        () => apiManagerAssignOpportunity(leadId, {
          to_operator_id: toOperatorId,
          reason,
          transfer_relationship: transferRelationship,
        }),
        'Opportunity responsibility assigned by management.',
      ),
    [leadId, runAction],
  );

  return {
    handoffs,
    historyHandoffs,
    recipients,
    appointments,
    isLoading,
    error,
    actionError,
    notice,
    busyAction,
    isLoadingRecipients,
    refresh,
    loadRecipients,
    loadAppointments,
    createHandoff,
    accept,
    decline,
    withdraw,
    returnHandoff,
    reassign,
    selfAssign,
    managerAssign,
    clearActionError: () => setActionError(null),
    clearNotice: () => setNotice(null),
  };
}
