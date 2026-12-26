/**
 * frontend/src/hooks/useAcademy.ts
 *
 * State, effects, and API calls for DBA Academy employee surfaces:
 * /training home, program view, and lesson view (text/video/reading/quiz/
 * guided practical exercise/independent assessment). Completion handlers
 * refresh the operator profile so the /training restriction lifts immediately
 * once the final required requirement is met.
 */

import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import {
  apiAcknowledgeAcademyLesson,
  apiGetAcademyHome,
  apiGetAcademyLesson,
  apiGetAcademyProgram,
  apiGetAcademyWorkspace,
  apiResetAcademyWorkspace,
  apiStartAcademyLesson,
  apiSubmitAcademyAction,
  apiSubmitAcademyAssessment,
  apiSubmitAcademyQuiz,
  APIError,
} from '../api/client';
import type {
  AcademyAssessmentResult,
  AcademyHome,
  AcademyLessonDetail,
  AcademyPracticalWorkspace,
  AcademyProgramDetail,
  AcademyQuizSubmitResult,
} from '../lib/academy';
import { setTrainingContextActive } from '../lib/academy';
import { fetchMe } from '../lib/auth';
import { useApiData } from './useApiData';

function errorMessage(err: unknown, fallback: string): string {
  if (err instanceof APIError) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

export function useAcademyHome() {
  const { data, error, isLoading, refetch } = useApiData<AcademyHome>(
    () => apiGetAcademyHome(),
    [],
  );
  return {
    home: data ?? null,
    error: error ?? null,
    isLoading,
    refetch,
  };
}

export function useAcademyProgram(programId: string) {
  const { data, error, isLoading, refetch } = useApiData<AcademyProgramDetail>(
    () => apiGetAcademyProgram(programId),
    [programId],
  );
  return {
    program: data ?? null,
    error: error ?? null,
    isLoading,
    refetch,
  };
}

/** Silent sidebar lookup: loads the program curriculum for the classroom when
 * a lesson provides its program id (null while unknown, no request until then). */
export function useAcademyClassroomProgram(programId: string | null | undefined) {
  const { data, error, isLoading, refetch } = useApiData<AcademyProgramDetail | null>(
    () => (programId ? apiGetAcademyProgram(programId) : Promise.resolve(null)),
    [programId],
  );
  return {
    program: data ?? null,
    error: error ?? null,
    isLoading: isLoading && Boolean(programId),
    refetch,
  };
}

export interface UseAcademyLessonResult {
  detail: AcademyLessonDetail | null;
  workspace: AcademyPracticalWorkspace | null;
  isLoading: boolean;
  error: string | null;
  actionError: string | null;
  practicalFeedback: string | null;
  quizResult: AcademyQuizSubmitResult | null;
  assessmentResult: AcademyAssessmentResult | null;
  isBusy: boolean;
  isResetting: boolean;
  reload: () => Promise<void>;
  acknowledge: () => Promise<AcademyLessonDetail | null>;
  submitQuiz: (answers: Array<{ question_id: string; selected_option_ids: string[] }>) => Promise<void>;
  clearQuizResult: () => void;
  submitAction: (actionKey: string, payload: Record<string, unknown>) => Promise<void>;
  resetWorkspace: () => Promise<void>;
  submitAssessment: () => Promise<void>;
  clearAssessmentResult: () => void;
}

export function useAcademyLesson(lessonId: string): UseAcademyLessonResult {
  const [detail, setDetail] = useState<AcademyLessonDetail | null>(null);
  const [workspace, setWorkspace] = useState<AcademyPracticalWorkspace | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [practicalFeedback, setPracticalFeedback] = useState<string | null>(null);
  const [quizResult, setQuizResult] = useState<AcademyQuizSubmitResult | null>(null);
  const [assessmentResult, setAssessmentResult] = useState<AcademyAssessmentResult | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const mounted = useRef(true);

  const load = useCallback(async (silent = false): Promise<AcademyLessonDetail | null> => {
    if (!silent) setIsLoading(true);
    setError(null);
    try {
      const lesson = await apiGetAcademyLesson(lessonId);
      if (!mounted.current) return null;
      if (mounted.current) setDetail(lesson);
      if (lesson.lesson_type === 'exercise' || lesson.lesson_type === 'assessment') {
        setTrainingContextActive(true);
        try {
          const ws = await apiGetAcademyWorkspace(lessonId);
          if (mounted.current) setWorkspace(ws);
        } catch (wsErr) {
          if (mounted.current) {
            setActionError(errorMessage(wsErr, 'Failed to load the training workspace.'));
          }
        }
      } else {
        setTrainingContextActive(false);
        if (mounted.current) setWorkspace(null);
      }
      if (!lesson.preview && !lesson.is_completed) {
        void apiStartAcademyLesson(lessonId).catch(() => {});
      }
      return lesson;
    } catch (err) {
      if (!mounted.current) return null;
      setError(errorMessage(err, 'Failed to load this lesson.'));
      setTrainingContextActive(false);
      return null;
    } finally {
      if (mounted.current) setIsLoading(false);
    }
  }, [lessonId]);

  useEffect(() => {
    mounted.current = true;
    setQuizResult(null);
    setAssessmentResult(null);
    setPracticalFeedback(null);
    setActionError(null);
    void load();
    return () => {
      mounted.current = false;
      setTrainingContextActive(false);
    };
  }, [load]);

  const refreshProfile = useCallback(async () => {
    try {
      await fetchMe();
    } catch {
      // profile refresh is best-effort; lesson state still reloads below
    }
  }, []);

  const acknowledge = useCallback(async (): Promise<AcademyLessonDetail | null> => {
    setIsBusy(true);
    setActionError(null);
    try {
      await apiAcknowledgeAcademyLesson(lessonId, true);
      const fresh = await load(true);
      await refreshProfile();
      return fresh;
    } catch (err) {
      setActionError(errorMessage(err, 'Failed to complete the lesson.'));
      return null;
    } finally {
      setIsBusy(false);
    }
  }, [lessonId, load, refreshProfile]);

  const submitQuiz = useCallback(
    async (answers: Array<{ question_id: string; selected_option_ids: string[] }>) => {
      setIsBusy(true);
      setActionError(null);
      try {
        const result = await apiSubmitAcademyQuiz(lessonId, answers);
        setQuizResult(result);
        if (result.lesson_completed) {
          await refreshProfile();
        }
        await load(true);
      } catch (err) {
        setActionError(errorMessage(err, 'Failed to submit the quiz.'));
      } finally {
        setIsBusy(false);
      }
    },
    [lessonId, load, refreshProfile],
  );

  const clearQuizResult = useCallback(() => setQuizResult(null), []);

  const submitAction = useCallback(
    async (actionKey: string, payload: Record<string, unknown>) => {
      setIsBusy(true);
      setActionError(null);
      try {
        const result = await apiSubmitAcademyAction(lessonId, actionKey, payload);
        if (mounted.current) {
          setWorkspace(result.workspace);
          setPracticalFeedback(result.feedback);
        }
        if (result.completed) {
          await refreshProfile();
        }
        // Refresh lesson metadata (completion state) without clearing feedback.
        try {
          const fresh = await apiGetAcademyLesson(lessonId);
          if (mounted.current) setDetail(fresh);
        } catch {
          // non-fatal metadata refresh failure
        }
      } catch (err) {
        setActionError(errorMessage(err, 'That action could not be completed.'));
      } finally {
        setIsBusy(false);
      }
    },
    [lessonId, refreshProfile],
  );

  const resetWorkspace = useCallback(async () => {
    setIsResetting(true);
    setActionError(null);
    try {
      const result = await apiResetAcademyWorkspace(lessonId);
      if (mounted.current) {
        setWorkspace(result.workspace);
        setPracticalFeedback(result.feedback);
        setAssessmentResult(null);
      }
      try {
        const fresh = await apiGetAcademyLesson(lessonId);
        if (mounted.current) setDetail(fresh);
      } catch {
        // non-fatal
      }
    } catch (err) {
      setActionError(errorMessage(err, 'Failed to reset the training workspace.'));
    } finally {
      setIsResetting(false);
    }
  }, [lessonId]);

  const submitAssessment = useCallback(async () => {
    setIsBusy(true);
    setActionError(null);
    try {
      const result = await apiSubmitAcademyAssessment(lessonId);
      if (mounted.current) {
        setAssessmentResult(result);
        setPracticalFeedback(result.feedback);
      }
      if (result.passed) {
        await refreshProfile();
      }
      try {
        const fresh = await apiGetAcademyLesson(lessonId);
        if (mounted.current) setDetail(fresh);
      } catch {
        // non-fatal
      }
      try {
        const ws = await apiGetAcademyWorkspace(lessonId);
        if (mounted.current) setWorkspace(ws);
      } catch {
        // non-fatal
      }
    } catch (err) {
      setActionError(errorMessage(err, 'Failed to submit the assessment.'));
    } finally {
      setIsBusy(false);
    }
  }, [lessonId, refreshProfile]);

  const clearAssessmentResult = useCallback(() => setAssessmentResult(null), []);

  return {
    detail,
    workspace,
    isLoading,
    error,
    actionError,
    practicalFeedback,
    quizResult,
    assessmentResult,
    isBusy,
    isResetting,
    reload: async () => { await load(); },
    acknowledge,
    submitQuiz,
    clearQuizResult,
    submitAction,
    resetWorkspace,
    submitAssessment,
    clearAssessmentResult,
  };
}
