/**
 * frontend/src/hooks/useAcademyAdmin.ts
 *
 * State, effects, and API calls for Academy administration inside /training:
 * program/unit/lesson authoring, publishing/archiving/reordering, quiz
 * configuration, practical-exercise configuration, employee program assignment,
 * retraining, and reviewing individual training/quiz/assessment results.
 */

import { useCallback, useState } from 'preact/hooks';
import {
  apiCreateAcademyLesson,
  apiCreateAcademyProgram,
  apiCreateAcademyUnit,
  apiGetAcademyAdminActions,
  apiGetAcademyAdminEmployee,
  apiGetAcademyAdminEmployees,
  apiGetAcademyAdminPrograms,
  apiReorderAcademyLessons,
  apiReorderAcademyPrograms,
  apiReorderAcademyUnits,
  apiRequireAcademyRetraining,
  apiSetAcademyEmployeePrograms,
  apiSetAcademyQuiz,
  apiUpdateAcademyLesson,
  apiUpdateAcademyProgram,
  apiUpdateAcademyUnit,
  APIError,
  type AcademyLessonAdminPayload,
  type AcademyQuizConfigPayload,
} from '../api/client';
import type {
  AcademyActionCatalog,
  AcademyAdminProgram,
  AcademyEmployeeDetail,
  AcademyEmployeeTrainingRow,
} from '../lib/academy';
import { useApiData } from './useApiData';

export interface UseAcademyAdminResult {
  programs: AcademyAdminProgram[];
  employees: AcademyEmployeeTrainingRow[];
  catalog: AcademyActionCatalog | null;
  isLoading: boolean;
  error: string | null;
  actionError: string | null;
  clearActionError: () => void;
  isSaving: boolean;
  refetch: () => Promise<void>;
  createProgram: (payload: { title: string; description?: string }) => Promise<boolean>;
  updateProgram: (
    programId: string,
    payload: { title?: string; description?: string; is_published?: boolean; is_archived?: boolean },
  ) => Promise<boolean>;
  reorderPrograms: (ids: string[]) => Promise<boolean>;
  createUnit: (payload: {
    program_id: string;
    title: string;
    description?: string;
    is_published?: boolean;
  }) => Promise<boolean>;
  updateUnit: (
    unitId: string,
    payload: { title?: string; description?: string; is_published?: boolean; is_archived?: boolean },
  ) => Promise<boolean>;
  reorderUnits: (ids: string[]) => Promise<boolean>;
  createLesson: (payload: AcademyLessonAdminPayload, quiz?: AcademyQuizConfigPayload) => Promise<boolean>;
  updateLesson: (
    lessonId: string,
    payload: AcademyLessonAdminPayload,
    quiz?: AcademyQuizConfigPayload,
  ) => Promise<boolean>;
  reorderLessons: (ids: string[]) => Promise<boolean>;
  selectedEmployee: AcademyEmployeeDetail | null;
  isEmployeeLoading: boolean;
  employeeError: string | null;
  selectEmployee: (employeeId: string) => Promise<void>;
  clearSelectedEmployee: () => void;
  setEmployeePrograms: (
    employeeId: string,
    programIds: string[],
    trainingRequired: boolean,
  ) => Promise<boolean>;
  requireRetraining: (employeeId: string) => Promise<boolean>;
}

function message(err: unknown, fallback: string): string {
  if (err instanceof APIError) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

export function useAcademyAdmin(): UseAcademyAdminResult {
  const programsQ = useApiData<AcademyAdminProgram[]>(
    () => apiGetAcademyAdminPrograms(true),
    [],
  );
  const employeesQ = useApiData<AcademyEmployeeTrainingRow[]>(
    () => apiGetAcademyAdminEmployees(),
    [],
  );
  const catalogQ = useApiData<AcademyActionCatalog>(
    () => apiGetAcademyAdminActions(),
    [],
  );

  const [actionError, setActionError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [selectedEmployee, setSelectedEmployee] = useState<AcademyEmployeeDetail | null>(null);
  const [isEmployeeLoading, setIsEmployeeLoading] = useState(false);
  const [employeeError, setEmployeeError] = useState<string | null>(null);

  const clearActionError = useCallback(() => setActionError(null), []);

  const refetch = useCallback(async () => {
    await Promise.all([programsQ.refetch(), employeesQ.refetch()]);
  }, [programsQ.refetch, employeesQ.refetch]);

  const run = useCallback(
    async (fn: () => Promise<void>, fallback: string): Promise<boolean> => {
      setIsSaving(true);
      setActionError(null);
      try {
        await fn();
        await refetch();
        return true;
      } catch (err) {
        setActionError(message(err, fallback));
        return false;
      } finally {
        setIsSaving(false);
      }
    },
    [refetch],
  );

  const createProgram = useCallback(
    (payload: { title: string; description?: string }) =>
      run(async () => {
        await apiCreateAcademyProgram(payload);
      }, 'Failed to create program.'),
    [run],
  );

  const updateProgram = useCallback(
    (
      programId: string,
      payload: { title?: string; description?: string; is_published?: boolean; is_archived?: boolean },
    ) =>
      run(async () => {
        await apiUpdateAcademyProgram(programId, payload);
      }, 'Failed to update program.'),
    [run],
  );

  const reorderPrograms = useCallback(
    (ids: string[]) =>
      run(async () => {
        await apiReorderAcademyPrograms(ids);
      }, 'Failed to reorder programs.'),
    [run],
  );

  const createUnit = useCallback(
    (payload: {
      program_id: string;
      title: string;
      description?: string;
      is_published?: boolean;
    }) =>
      run(async () => {
        await apiCreateAcademyUnit(payload);
      }, 'Failed to create unit.'),
    [run],
  );

  const updateUnit = useCallback(
    (
      unitId: string,
      payload: { title?: string; description?: string; is_published?: boolean; is_archived?: boolean },
    ) =>
      run(async () => {
        await apiUpdateAcademyUnit(unitId, payload);
      }, 'Failed to update unit.'),
    [run],
  );

  const reorderUnits = useCallback(
    (ids: string[]) =>
      run(async () => {
        await apiReorderAcademyUnits(ids);
      }, 'Failed to reorder units.'),
    [run],
  );

  const createLesson = useCallback(
    async (payload: AcademyLessonAdminPayload, quiz?: AcademyQuizConfigPayload) => {
      let createdLessonId: string | null = null;
      const ok = await run(async () => {
        const created = await apiCreateAcademyLesson(
          payload as AcademyLessonAdminPayload & { unit_id: string; title: string },
        );
        createdLessonId = created.id;
        if (quiz && created.lesson_type === 'quiz') {
          await apiSetAcademyQuiz(created.id, quiz);
        }
      }, 'Failed to create lesson.');
      return ok && Boolean(createdLessonId);
    },
    [run],
  );

  const updateLesson = useCallback(
    async (lessonId: string, payload: AcademyLessonAdminPayload, quiz?: AcademyQuizConfigPayload) =>
      run(async () => {
        const updated = await apiUpdateAcademyLesson(lessonId, payload);
        if (quiz && updated.lesson_type === 'quiz') {
          await apiSetAcademyQuiz(lessonId, quiz);
        }
      }, 'Failed to update lesson.'),
    [run],
  );

  const reorderLessons = useCallback(
    (ids: string[]) =>
      run(async () => {
        await apiReorderAcademyLessons(ids);
      }, 'Failed to reorder lessons.'),
    [run],
  );

  const selectEmployee = useCallback(async (employeeId: string) => {
    setIsEmployeeLoading(true);
    setEmployeeError(null);
    try {
      const detail = await apiGetAcademyAdminEmployee(employeeId);
      setSelectedEmployee(detail);
    } catch (err) {
      setEmployeeError(message(err, 'Failed to load employee training details.'));
    } finally {
      setIsEmployeeLoading(false);
    }
  }, []);

  const clearSelectedEmployee = useCallback(() => {
    setSelectedEmployee(null);
    setEmployeeError(null);
  }, []);

  const setEmployeePrograms = useCallback(
    async (employeeId: string, programIds: string[], trainingRequired: boolean) => {
      setIsSaving(true);
      setActionError(null);
      try {
        const detail = await apiSetAcademyEmployeePrograms(employeeId, {
          program_ids: programIds,
          training_required: trainingRequired,
        });
        setSelectedEmployee(detail);
        await refetch();
        return true;
      } catch (err) {
        setActionError(message(err, 'Failed to update training assignments.'));
        return false;
      } finally {
        setIsSaving(false);
      }
    },
    [refetch],
  );

  const requireRetraining = useCallback(
    async (employeeId: string) => {
      setIsSaving(true);
      setActionError(null);
      try {
        const detail = await apiRequireAcademyRetraining(employeeId);
        setSelectedEmployee(detail);
        await refetch();
        return true;
      } catch (err) {
        setActionError(message(err, 'Failed to require retraining.'));
        return false;
      } finally {
        setIsSaving(false);
      }
    },
    [refetch],
  );

  return {
    programs: programsQ.data ?? [],
    employees: employeesQ.data ?? [],
    catalog: catalogQ.data ?? null,
    isLoading: programsQ.isLoading || employeesQ.isLoading,
    error: programsQ.error || employeesQ.error || null,
    actionError,
    clearActionError,
    isSaving,
    refetch,
    createProgram,
    updateProgram,
    reorderPrograms,
    createUnit,
    updateUnit,
    reorderUnits,
    createLesson,
    updateLesson,
    reorderLessons,
    selectedEmployee,
    isEmployeeLoading,
    employeeError,
    selectEmployee,
    clearSelectedEmployee,
    setEmployeePrograms,
    requireRetraining,
  };
}
