/**
 * frontend/src/hooks/useAcademyPreview.ts
 *
 * Read-only administrator preview-mode data hooks for /training/admin/preview.
 * Loads the admin preview program and lesson endpoints (published + draft
 * content) and the isolated preview workspace. Never marks lessons started,
 * never sets the training CRM context header, and exposes no mutation
 * handlers — preview activity cannot alter employee progress, assessments,
 * qualification records or production CRM data.
 */

import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import {
  apiGetAcademyPreviewLesson,
  apiGetAcademyPreviewProgram,
  apiGetAcademyPreviewWorkspace,
  APIError,
} from '../api/client';
import type {
  AcademyLessonDetail,
  AcademyPracticalWorkspace,
  AcademyProgramDetail,
} from '../lib/academy';
import { useApiData } from './useApiData';

function errorMessage(err: unknown, fallback: string): string {
  if (err instanceof APIError) return err.message;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

export function useAcademyPreviewProgram(programId: string) {
  const { data, error, isLoading, refetch } = useApiData<AcademyProgramDetail>(
    () => apiGetAcademyPreviewProgram(programId),
    [programId],
  );
  return {
    program: data ?? null,
    error: error ?? null,
    isLoading,
    refetch,
  };
}

export function useAcademyPreviewClassroomProgram(programId: string | null | undefined) {
  const { data, error, isLoading } = useApiData<AcademyProgramDetail | null>(
    () => (programId ? apiGetAcademyPreviewProgram(programId) : Promise.resolve(null)),
    [programId],
  );
  return {
    program: data ?? null,
    error: error ?? null,
    isLoading: isLoading && Boolean(programId),
  };
}

export interface UseAcademyPreviewLessonResult {
  detail: AcademyLessonDetail | null;
  workspace: AcademyPracticalWorkspace | null;
  isLoading: boolean;
  error: string | null;
}

export function useAcademyPreviewLesson(lessonId: string): UseAcademyPreviewLessonResult {
  const [detail, setDetail] = useState<AcademyLessonDetail | null>(null);
  const [workspace, setWorkspace] = useState<AcademyPracticalWorkspace | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const mounted = useRef(true);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const lesson = await apiGetAcademyPreviewLesson(lessonId);
      if (!mounted.current) return;
      setDetail(lesson);
      if (lesson.lesson_type === 'exercise' || lesson.lesson_type === 'assessment') {
        try {
          const ws = await apiGetAcademyPreviewWorkspace(lessonId);
          if (mounted.current) setWorkspace(ws);
        } catch (wsErr) {
          if (mounted.current) {
            setError(errorMessage(wsErr, 'Failed to load the preview workspace.'));
          }
        }
      } else {
        setWorkspace(null);
      }
    } catch (err) {
      if (!mounted.current) return;
      setError(errorMessage(err, 'Failed to load this lesson preview.'));
      setDetail(null);
      setWorkspace(null);
    } finally {
      if (mounted.current) setIsLoading(false);
    }
  }, [lessonId]);

  useEffect(() => {
    mounted.current = true;
    setDetail(null);
    setWorkspace(null);
    void load();
    return () => {
      mounted.current = false;
    };
  }, [load]);

  return { detail, workspace, isLoading, error };
}
