/**
 * frontend/src/hooks/useDealTransactionTasks.ts
 *
 * Phase 5D.5/5E.6/5E.7: structured transaction task list/actions and closing
 * readiness for one canonical deal. All API access lives here; presenters only
 * reflect server permission flags and lifecycle state. Responses and action UI
 * are isolated by deal/scope/revalidation epoch.
 */

import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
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
import { useWorkspaceRevalidationTick } from './useWorkspaceRevalidation';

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

  const { scopeKey, tick: workspaceRevalidationTick } = useWorkspaceRevalidationTick();
  const scopeRef = useRef(scopeKey);
  scopeRef.current = scopeKey;
  const dealIdRef = useRef(dealId);
  dealIdRef.current = dealId;
  const onChangedRef = useRef(onChanged);
  onChangedRef.current = onChanged;
  const mountedRef = useRef(true);
  const refreshSeqRef = useRef(0);
  const actionSeqRef = useRef(0);
  const taskDetailSeqRef = useRef(0);
  const viewEpochRef = useRef(0);

  const refresh = useCallback(async (background = false) => {
    const seq = ++refreshSeqRef.current;
    const requestDealId = dealId;
    const requestScope = scopeRef.current;
    const requestEpoch = viewEpochRef.current;
    const isCurrent = () => (
      mountedRef.current
      && seq === refreshSeqRef.current
      && requestDealId === dealIdRef.current
      && requestScope === scopeRef.current
      && requestEpoch === viewEpochRef.current
    );
    if (!dealId) {
      setIsLoading(false);
      setTasksResponse(null);
      setReadiness(null);
      return;
    }
    if (!background) {
      setIsLoading(true);
      setError(null);
    }
    try {
      const [tasks, closing] = await Promise.all([
        apiGetDealTasks(dealId),
        apiGetDealClosingReadiness(dealId),
      ]);
      if (!isCurrent()) return;
      setTasksResponse(tasks);
      setReadiness(closing);
      setDisabled(false);
      setError(null);
    } catch (err) {
      if (!isCurrent()) return;
      if (err instanceof APIError && err.status === 404) {
        if (background) {
          viewEpochRef.current += 1;
          actionSeqRef.current += 1;
          taskDetailSeqRef.current += 1;
          setBusyAction(null);
          setIsLoading(false);
        }
        setDisabled(true);
        setTasksResponse(null);
        setReadiness(null);
      } else if (err instanceof APIError && (err.status === 401 || err.status === 403)) {
        if (background) {
          viewEpochRef.current += 1;
          actionSeqRef.current += 1;
          taskDetailSeqRef.current += 1;
          setBusyAction(null);
          setIsLoading(false);
        }
        setTasksResponse(null);
        setReadiness(null);
        setTaskDetail(null);
        setError(err.message || 'You no longer have access to transaction tasks.');
      } else if (!background) {
        setError(err instanceof Error ? err.message : 'Failed to load transaction tasks and closing readiness.');
      }
    } finally {
      if (isCurrent()) setIsLoading(false);
    }
  }, [dealId]);

  const previousDealRef = useRef<string | null>(dealId);
  const previousScopeRef = useRef<string | null>(scopeKey);
  const initializedRef = useRef(false);
  useEffect(() => {
    const dealChanged = previousDealRef.current !== dealId;
    const scopeChanged = previousScopeRef.current !== scopeKey;
    previousDealRef.current = dealId;
    previousScopeRef.current = scopeKey;
    const first = !initializedRef.current;
    initializedRef.current = true;
    const background = !first && !dealChanged && !scopeChanged;
    if (!background) {
      viewEpochRef.current += 1;
      actionSeqRef.current += 1;
      taskDetailSeqRef.current += 1;
      setBusyAction(null);
      setActionError(null);
      setNotice(null);
      setTaskDetail(null);
      setTasksResponse(null);
      setReadiness(null);
      setDisabled(false);
      setError(null);
    }
    void refresh(background);
  }, [dealId, scopeKey, workspaceRevalidationTick, refresh]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      refreshSeqRef.current += 1;
      actionSeqRef.current += 1;
      taskDetailSeqRef.current += 1;
      viewEpochRef.current += 1;
    };
  }, []);

  const runAction = useCallback(
    async (key: string, fn: () => Promise<unknown>, successMessage: string) => {
      const actionSeq = ++actionSeqRef.current;
      const requestDealId = dealIdRef.current;
      const requestScope = scopeRef.current;
      const requestEpoch = viewEpochRef.current;
      const isCurrent = () => (
        mountedRef.current
        && actionSeq === actionSeqRef.current
        && requestEpoch === viewEpochRef.current
        && requestDealId === dealIdRef.current
        && requestScope === scopeRef.current
      );
      setBusyAction(key);
      setActionError(null);
      setNotice(null);
      try {
        const result = await fn();
        if (!isCurrent()) {
          if (
            mountedRef.current
            && requestDealId
            && requestDealId === dealIdRef.current
            && requestScope === scopeRef.current
          ) {
            void refresh();
            void Promise.resolve(onChangedRef.current?.()).catch(() => undefined);
          }
          return null;
        }
        setNotice(successMessage);
        await refresh();
        if (isCurrent()) await Promise.resolve(onChangedRef.current?.());
        return result;
      } catch (err) {
        if (!isCurrent()) return null;
        setActionError(err instanceof Error ? err.message : 'Action failed.');
        await refresh();
        return null;
      } finally {
        if (isCurrent()) setBusyAction(null);
      }
    },
    [refresh],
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
      const seq = ++taskDetailSeqRef.current;
      const requestDealId = dealId;
      const requestScope = scopeRef.current;
      const requestEpoch = viewEpochRef.current;
      const isCurrent = () => (
        mountedRef.current
        && seq === taskDetailSeqRef.current
        && requestDealId === dealIdRef.current
        && requestScope === scopeRef.current
        && requestEpoch === viewEpochRef.current
      );
      try {
        const detail = await apiGetDealTask(dealId, taskId);
        if (!isCurrent()) return null;
        setTaskDetail(detail);
        return detail;
      } catch (err) {
        if (isCurrent()) {
          setActionError(err instanceof Error ? err.message : 'Failed to load task history.');
        }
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
