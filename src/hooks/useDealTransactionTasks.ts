/**
 * frontend/src/hooks/useDealTransactionTasks.ts
 *
 * Phase 5D.5: structured transaction task list/actions and closing readiness
 * for one canonical deal. All API access lives here; presenters only reflect
 * server permission flags and lifecycle state.
 */

import { useCallback, useEffect, useState } from 'preact/hooks';
import {
  APIError,
  apiCreateDealTask,
  apiGetDealClosingReadiness,
  apiGetDealTask,
  apiGetDealTasks,
  apiRecordDealClosingException,
  apiUpdateDealTask,
  type DealClosingReadinessResponse,
  type DealTaskCreatePayload,
  type DealTaskDetailResponse,
  type DealTaskListResponse,
  type DealTaskUpdatePayload,
} from '../api/client';

export function useDealTransactionTasks(dealId: string | null, onChanged?: () => void | Promise<void>) {
  const [tasksResponse, setTasksResponse] = useState<DealTaskListResponse | null>(null);
  const [readiness, setReadiness] = useState<DealClosingReadinessResponse | null>(null);
  const [taskDetail, setTaskDetail] = useState<DealTaskDetailResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [disabled, setDisabled] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!dealId) {
      setIsLoading(false);
      setTasksResponse(null);
      setReadiness(null);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const [tasks, closing] = await Promise.all([
        apiGetDealTasks(dealId),
        apiGetDealClosingReadiness(dealId),
      ]);
      setTasksResponse(tasks);
      setReadiness(closing);
      setDisabled(false);
    } catch (err) {
      if (err instanceof APIError && err.status === 404) {
        setDisabled(true);
        setTasksResponse(null);
        setReadiness(null);
      } else {
        setError(err instanceof Error ? err.message : 'Failed to load transaction tasks and closing readiness.');
      }
    } finally {
      setIsLoading(false);
    }
  }, [dealId]);

  useEffect(() => {
    setTaskDetail(null);
    void refresh();
  }, [refresh]);

  const runAction = useCallback(
    async (key: string, fn: () => Promise<unknown>, successMessage: string) => {
      setBusyAction(key);
      setActionError(null);
      setNotice(null);
      try {
        const result = await fn();
        setNotice(successMessage);
        await refresh();
        await Promise.resolve(onChanged?.());
        return result;
      } catch (err) {
        setActionError(err instanceof Error ? err.message : 'Action failed.');
        await refresh();
        return null;
      } finally {
        setBusyAction(null);
      }
    },
    [refresh, onChanged],
  );

  const createTask = useCallback(
    (payload: DealTaskCreatePayload) =>
      runAction('create', () => apiCreateDealTask(dealId!, payload), 'Transaction task created.'),
    [dealId, runAction],
  );

  const updateTask = useCallback(
    (taskId: string, payload: DealTaskUpdatePayload, successMessage = 'Transaction task updated.') =>
      runAction(taskId, () => apiUpdateDealTask(dealId!, taskId, payload), successMessage),
    [dealId, runAction],
  );

  const recordException = useCallback(
    (reason: string) =>
      runAction(
        'exception',
        () => apiRecordDealClosingException(dealId!, { reason }),
        'Audited closing responsibility exception recorded.',
      ),
    [dealId, runAction],
  );

  const loadTaskDetail = useCallback(
    async (taskId: string) => {
      if (!dealId) return null;
      try {
        const detail = await apiGetDealTask(dealId, taskId);
        setTaskDetail(detail);
        return detail;
      } catch (err) {
        setActionError(err instanceof Error ? err.message : 'Failed to load task history.');
        return null;
      }
    },
    [dealId],
  );

  return {
    tasksResponse,
    readiness,
    taskDetail,
    isLoading,
    disabled,
    error,
    actionError,
    notice,
    busyAction,
    refresh,
    createTask,
    updateTask,
    recordException,
    loadTaskDetail,
    clearMessages: () => { setActionError(null); setNotice(null); },
  };
}
