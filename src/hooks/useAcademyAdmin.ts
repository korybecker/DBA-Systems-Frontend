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
  apiAssignAcademyCELesson,
  apiCreateAcademyLesson,
  apiCreateAcademyProgram,
  apiCreateAcademyUnit,
  apiGetAcademyAdminActions,
  apiGetAcademyAdminEmployee,
  apiGetAcademyAdminEmployees,
  apiGetAcademyAdminPrograms,
  apiGetAcademyLessonPublishImpact,
  apiReorderAcademyLessons,
  apiReorderAcademyPrograms,
  apiReorderAcademyUnits,
  apiRequireAcademyRequalification,
  apiSetAcademyEmployeePrograms,
  apiSetAcademyQuiz,
  apiUpdateAcademyAssignmentDeadline,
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
  AcademyDeadlinePayload,
  AcademyEmployeeDetail,
  AcademyEmployeeTrainingRow,
  AcademyPublishImpact,
} from '../lib/academy';
import { useApiData } from './useApiData';

export interface UseAcademyAdminResult {
  programs: AcademyAdminProgram[];
  employees: AcademyEmployeeTrainingRow[];
  catalog: AcademyActionCatalog | null;
  isLoading: boolean;
  error: string | null;
  actionError: string | null;
  actionSuccess: string | null;
  clearActionError: () => void;
  clearActionSuccess: () => void;
  isSaving: boolean;
  refetch: () => Promise<void>;
  createProgram: (payload: { title: string; description?: string }) => Promise<boolean>;
  updateProgram: (
    programId: string,
    payload: {
      title?: string;
      description?: string;
      is_published?: boolean;
      is_archived?: boolean;
      is_ready_for_qualification?: boolean;
    },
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
  employeeSaveError: string | null;
  employeeSaveSuccess: string | null;
  clearEmployeeSaveFeedback: () => void;
  selectEmployee: (employeeId: string) => Promise<void>;
  clearSelectedEmployee: () => void;
  setEmployeePrograms: (
    employeeId: string,
    programIds: string[],
    trainingRequired: boolean,
  ) => Promise<boolean>;
  requireRequalification: (employeeId: string, confirm: boolean, note?: string) => Promise<boolean>;
  assignCELesson: (
    employeeId: string,
    lessonId: string,
    deadline: AcademyDeadlinePayload,
  ) => Promise<boolean>;
  updateAssignmentDeadline: (
    employeeId: string,
    assignmentId: string,
    deadline: AcademyDeadlinePayload,
  ) => Promise<boolean>;
  getLessonPublishImpact: (lessonId: string) => Promise<AcademyPublishImpact | null>;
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
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [selectedEmployee, setSelectedEmployee] = useState<AcademyEmployeeDetail | null>(null);
  const [isEmployeeLoading, setIsEmployeeLoading] = useState(false);
  const [employeeError, setEmployeeError] = useState<string | null>(null);
  const [employeeSaveError, setEmployeeSaveError] = useState<string | null>(null);
  const [employeeSaveSuccess, setEmployeeSaveSuccess] = useState<string | null>(null);

  const clearActionError = useCallback(() => setActionError(null), []);
  const clearActionSuccess = useCallback(() => setActionSuccess(null), []);
  const clearEmployeeSaveFeedback = useCallback(() => {
    setEmployeeSaveError(null);
    setEmployeeSaveSuccess(null);
  }, []);

  const refetch = useCallback(async () => {
    await Promise.all([programsQ.refetch(), employeesQ.refetch()]);
  }, [programsQ.refetch, employeesQ.refetch]);

  const run = useCallback(
    async (fn: () => Promise<void>, fallback: string, successMessage?: string): Promise<boolean> => {
      setIsSaving(true);
      setActionError(null);
      setActionSuccess(null);
      try {
        await fn();
        await refetch();
        if (successMessage) setActionSuccess(successMessage);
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
      }, 'Failed to create program.', 'Program created.'),
    [run],
  );

  const updateProgram = useCallback(
    (
      programId: string,
      payload: {
        title?: string;
        description?: string;
        is_published?: boolean;
        is_archived?: boolean;
        is_ready_for_qualification?: boolean;
      },
    ) =>
      run(async () => {
        await apiUpdateAcademyProgram(programId, payload);
      }, 'Failed to update program.', 'Program saved.'),
    [run],
  );

  const reorderPrograms = useCallback(
    (ids: string[]) =>
      run(async () => {
        await apiReorderAcademyPrograms(ids);
      }, 'Failed to reorder programs.', 'Program order saved.'),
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
      }, 'Failed to create unit.', 'Unit created.'),
    [run],
  );

  const updateUnit = useCallback(
    (
      unitId: string,
      payload: { title?: string; description?: string; is_published?: boolean; is_archived?: boolean },
    ) =>
      run(async () => {
        await apiUpdateAcademyUnit(unitId, payload);
      }, 'Failed to update unit.', 'Unit saved.'),
    [run],
  );

  const reorderUnits = useCallback(
    (ids: string[]) =>
      run(async () => {
        await apiReorderAcademyUnits(ids);
      }, 'Failed to reorder units.', 'Unit order saved.'),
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
      }, 'Failed to create lesson.', 'Lesson created.');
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
      }, 'Failed to update lesson.', 'Lesson saved.'),
    [run],
  );

  const reorderLessons = useCallback(
    (ids: string[]) =>
      run(async () => {
        await apiReorderAcademyLessons(ids);
      }, 'Failed to reorder lessons.', 'Lesson order saved.'),
    [run],
  );

  const selectEmployee = useCallback(async (employeeId: string) => {
    setIsEmployeeLoading(true);
    setEmployeeError(null);
    setEmployeeSaveError(null);
    setEmployeeSaveSuccess(null);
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
    setEmployeeSaveError(null);
    setEmployeeSaveSuccess(null);
  }, []);

  const setEmployeePrograms = useCallback(
    async (employeeId: string, programIds: string[], trainingRequired: boolean) => {
      setIsSaving(true);
      setActionError(null);
      setEmployeeSaveError(null);
      setEmployeeSaveSuccess(null);
      try {
        const detail = await apiSetAcademyEmployeePrograms(employeeId, {
          program_ids: programIds,
          training_required: trainingRequired,
        });
        setSelectedEmployee(detail);
        setEmployeeSaveSuccess('Training assignments saved.');
        await refetch();
        return true;
      } catch (err) {
        const text = message(err, 'Failed to update training assignments.');
        setActionError(text);
        setEmployeeSaveError(text);
        return false;
      } finally {
        setIsSaving(false);
      }
    },
    [refetch],
  );

  const requireRequalification = useCallback(
    async (employeeId: string, confirm: boolean, note?: string) => {
      setIsSaving(true);
      setActionError(null);
      setEmployeeSaveError(null);
      setEmployeeSaveSuccess(null);
      try {
        const detail = await apiRequireAcademyRequalification(employeeId, note, confirm);
        setSelectedEmployee(detail);
        setEmployeeSaveSuccess('Requalification is now required for this employee.');
        await refetch();
        return true;
      } catch (err) {
        const text = message(err, 'Failed to require requalification.');
        setActionError(text);
        setEmployeeSaveError(text);
        return false;
      } finally {
        setIsSaving(false);
      }
    },
    [refetch],
  );

  const assignCELesson = useCallback(
    async (employeeId: string, lessonId: string, deadline: AcademyDeadlinePayload) => {
      setIsSaving(true);
      setActionError(null);
      setEmployeeSaveError(null);
      setEmployeeSaveSuccess(null);
      try {
        const detail = await apiAssignAcademyCELesson(employeeId, {
          lesson_id: lessonId,
          ...deadline,
        });
        setSelectedEmployee(detail);
        setEmployeeSaveSuccess('Continuing education lesson assigned.');
        await refetch();
        return true;
      } catch (err) {
        const text = message(err, 'Failed to assign continuing education lesson.');
        setActionError(text);
        setEmployeeSaveError(text);
        return false;
      } finally {
        setIsSaving(false);
      }
    },
    [refetch],
  );

  const updateAssignmentDeadline = useCallback(
    async (employeeId: string, assignmentId: string, deadline: AcademyDeadlinePayload) => {
      setIsSaving(true);
      setActionError(null);
      setEmployeeSaveError(null);
      setEmployeeSaveSuccess(null);
      try {
        const detail = await apiUpdateAcademyAssignmentDeadline(employeeId, assignmentId, deadline);
        setSelectedEmployee(detail);
        setEmployeeSaveSuccess('Continuing education deadline updated.');
        await refetch();
        return true;
      } catch (err) {
        const text = message(err, 'Failed to update continuing education deadline.');
        setActionError(text);
        setEmployeeSaveError(text);
        return false;
      } finally {
        setIsSaving(false);
      }
    },
    [refetch],
  );

  const getLessonPublishImpact = useCallback(async (lessonId: string) => {
    try {
      return await apiGetAcademyLessonPublishImpact(lessonId);
    } catch {
      return null;
    }
  }, []);

  return {
    programs: programsQ.data ?? [],
    employees: employeesQ.data ?? [],
    catalog: catalogQ.data ?? null,
    isLoading: programsQ.isLoading || employeesQ.isLoading,
    error: programsQ.error || employeesQ.error || null,
    actionError,
    actionSuccess,
    clearActionError,
    clearActionSuccess,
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
    employeeSaveError,
    employeeSaveSuccess,
    clearEmployeeSaveFeedback,
    selectEmployee,
    clearSelectedEmployee,
    setEmployeePrograms,
    requireRequalification,
    assignCELesson,
    updateAssignmentDeadline,
    getLessonPublishImpact,
  };
}
