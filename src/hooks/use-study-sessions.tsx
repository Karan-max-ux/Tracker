"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { INITIAL_STUDY_SESSIONS } from "@/data/mock/study-sessions";
import { useStorageMode } from "@/hooks/use-storage-mode";
import {
  ApiClientError,
  apiFetch,
  getApiErrorMessage,
} from "@/lib/api-client";
import { getLocalDateString } from "@/lib/date";
import { readFromStorage, writeToStorage } from "@/lib/storage";
import {
  STUDY_SESSIONS_STORAGE_KEY,
  createStudySessionRecord,
  deleteStudySessionFromList,
  isStudySessionRecordArray,
  sortSessionsChronologically,
  updateStudySessionInList,
  validateStudySessionInput,
} from "@/lib/study-session-service";
import type {
  CreateStudySessionInput,
  StudySessionFieldErrors,
  StudySessionMutationResult,
  StudySessionRecord,
  UpdateStudySessionInput,
} from "@/types/study-session";

interface AssociationValidationContext {
  validCourseIds?: Set<string>;
  validTaskIds?: Set<string>;
}

interface StudySessionsContextValue {
  sessions: StudySessionRecord[];
  todayDate: string;
  isHydrated: boolean;
  isLoading: boolean;
  loadError: string | null;
  storageError: string | null;
  getSession: (id: string) => StudySessionRecord | undefined;
  createSession: (
    input: CreateStudySessionInput,
    options?: AssociationValidationContext,
  ) => Promise<StudySessionMutationResult>;
  updateSession: (
    id: string,
    patch: UpdateStudySessionInput,
    options?: AssociationValidationContext,
  ) => Promise<StudySessionMutationResult>;
  deleteSession: (id: string) => Promise<boolean>;
  completeSession: (id: string) => Promise<StudySessionMutationResult>;
  cancelSession: (id: string) => Promise<StudySessionMutationResult>;
  reopenSession: (id: string) => Promise<StudySessionMutationResult>;
  rescheduleSession: (
    id: string,
    date: string,
    startTime: string,
    endTime: string,
  ) => Promise<StudySessionMutationResult>;
  reload: () => Promise<void>;
  clearStorageError: () => void;
}

const StudySessionsContext = createContext<StudySessionsContextValue | null>(
  null,
);
const EMPTY_SESSIONS: StudySessionRecord[] = [];

// Module-level external store used ONLY when STORAGE_MODE=local
let cachedRaw: string | null | undefined = undefined;
let cachedSessions: StudySessionRecord[] = sortSessionsChronologically(
  INITIAL_STUDY_SESSIONS,
);
const listeners = new Set<() => void>();

function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

function getSessionsSnapshot(): StudySessionRecord[] {
  if (typeof window === "undefined") {
    return cachedSessions;
  }

  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(STUDY_SESSIONS_STORAGE_KEY);
  } catch {
    return cachedSessions;
  }

  if (raw === cachedRaw) {
    return cachedSessions;
  }

  cachedRaw = raw;
  const result = readFromStorage<StudySessionRecord[]>(
    STUDY_SESSIONS_STORAGE_KEY,
    INITIAL_STUDY_SESSIONS,
    isStudySessionRecordArray,
  );
  cachedSessions = sortSessionsChronologically(result.value);

  if (!result.fromStorage) {
    writeToStorage(STUDY_SESSIONS_STORAGE_KEY, cachedSessions);
    try {
      cachedRaw = window.localStorage.getItem(STUDY_SESSIONS_STORAGE_KEY);
    } catch {
      // Ignore storage access errors
    }
  }

  return cachedSessions;
}

const SERVER_SESSIONS_SNAPSHOT = sortSessionsChronologically(
  INITIAL_STUDY_SESSIONS,
);

function getServerSessionsSnapshot(): StudySessionRecord[] {
  return SERVER_SESSIONS_SNAPSHOT;
}

function subscribeToSessions(onStoreChange: () => void): () => void {
  listeners.add(onStoreChange);

  const handleStorage = (event: StorageEvent) => {
    if (event.key === STUDY_SESSIONS_STORAGE_KEY || event.key === null) {
      cachedRaw = undefined;
      onStoreChange();
    }
  };

  window.addEventListener("storage", handleStorage);
  return () => {
    listeners.delete(onStoreChange);
    window.removeEventListener("storage", handleStorage);
  };
}

function subscribeNoop() {
  return () => {};
}

function getTodayServerSnapshot(): string {
  return "";
}

function subscribeToLocalDate(onStoreChange: () => void): () => void {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;

  const scheduleMidnightRefresh = () => {
    const now = new Date();
    const nextMidnight = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + 1,
      0,
      0,
      1,
    );
    const delayMs = Math.max(nextMidnight.getTime() - now.getTime(), 1000);
    timeoutId = setTimeout(() => {
      onStoreChange();
      scheduleMidnightRefresh();
    }, delayMs);
  };

  const handleVisibilityOrFocus = () => {
    if (document.visibilityState === "visible") {
      onStoreChange();
    }
  };

  scheduleMidnightRefresh();
  window.addEventListener("focus", handleVisibilityOrFocus);
  document.addEventListener("visibilitychange", handleVisibilityOrFocus);

  return () => {
    if (timeoutId !== undefined) clearTimeout(timeoutId);
    window.removeEventListener("focus", handleVisibilityOrFocus);
    document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
  };
}

function firstErrorMessage(fieldErrors: Record<string, string | undefined>): string {
  const first = Object.values(fieldErrors).find((msg) => Boolean(msg));
  return first ?? "Please fix the highlighted session fields.";
}

function toSessionMutationError(
  error: unknown,
  fallback: string,
): StudySessionMutationResult {
  if (error instanceof ApiClientError) {
    return {
      ok: false,
      error: error.message,
      fieldErrors: (error.fieldErrors ?? {}) as StudySessionFieldErrors,
    };
  }
  return {
    ok: false,
    error: getApiErrorMessage(error, fallback),
    fieldErrors: {},
  };
}

function StudySessionsLocalProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const sessions = useSyncExternalStore(
    subscribeToSessions,
    getSessionsSnapshot,
    getServerSessionsSnapshot,
  );
  const todayDate = useSyncExternalStore(
    subscribeToLocalDate,
    getLocalDateString,
    getTodayServerSnapshot,
  );
  const isHydrated = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );
  const [storageError, setStorageError] = useState<string | null>(null);

  const commit = useCallback(
    (updater: (prev: StudySessionRecord[]) => StudySessionRecord[]) => {
      const current = getSessionsSnapshot();
      const next = sortSessionsChronologically(updater(current));
      const error = writeToStorage(STUDY_SESSIONS_STORAGE_KEY, next);
      cachedSessions = next;
      try {
        cachedRaw = window.localStorage.getItem(STUDY_SESSIONS_STORAGE_KEY);
      } catch {
        cachedRaw = undefined;
      }
      setStorageError(error);
      emitChange();
      return { next, ok: error === null };
    },
    [],
  );

  const getSession = useCallback(
    (id: string) => sessions.find((session) => session.id === id),
    [sessions],
  );

  const createSession = useCallback(
    async (
      input: CreateStudySessionInput,
      options?: AssociationValidationContext,
    ): Promise<StudySessionMutationResult> => {
      const current = getSessionsSnapshot();
      const fieldErrors = validateStudySessionInput(
        {
          title: input.title,
          date: input.date,
          startTime: input.startTime,
          endTime: input.endTime,
          status: input.status ?? "Scheduled",
          courseId: input.courseId,
          taskId: input.taskId,
        },
        current,
        {
          validCourseIds: options?.validCourseIds,
          validTaskIds: options?.validTaskIds,
        },
      );

      if (Object.keys(fieldErrors).length > 0) {
        return {
          ok: false,
          error: firstErrorMessage(fieldErrors as Record<string, string | undefined>),
          fieldErrors,
        };
      }

      const created = createStudySessionRecord(input);
      const { ok } = commit((prev) => [...prev, created]);
      return ok
        ? { ok: true, session: created }
        : { ok: false, error: "Unable to save study session.", fieldErrors: {} };
    },
    [commit],
  );

  const updateSession = useCallback(
    async (
      id: string,
      patch: UpdateStudySessionInput,
      options?: AssociationValidationContext,
    ): Promise<StudySessionMutationResult> => {
      const current = getSessionsSnapshot();
      const existing = current.find((session) => session.id === id);
      if (!existing) {
        return { ok: false, error: "Study session not found.", fieldErrors: {} };
      }

      const nextTitle = patch.title !== undefined ? patch.title : existing.title;
      const nextDate = patch.date ?? existing.date;
      const nextStartTime = patch.startTime ?? existing.startTime;
      const nextEndTime = patch.endTime ?? existing.endTime;
      const nextStatus = patch.status ?? existing.status;
      const nextCourseId =
        patch.courseId === null
          ? undefined
          : patch.courseId !== undefined
            ? patch.courseId.trim() || undefined
            : existing.courseId;
      const nextTaskId =
        patch.taskId === null
          ? undefined
          : patch.taskId !== undefined
            ? patch.taskId.trim() || undefined
            : existing.taskId;

      const fieldErrors = validateStudySessionInput(
        {
          title: nextTitle,
          date: nextDate,
          startTime: nextStartTime,
          endTime: nextEndTime,
          status: nextStatus,
          courseId: nextCourseId,
          taskId: nextTaskId,
        },
        current,
        {
          excludeSessionId: id,
          validCourseIds: options?.validCourseIds,
          validTaskIds: options?.validTaskIds,
          allowedOrphanCourseId: existing.courseId,
          allowedOrphanTaskId: existing.taskId,
        },
      );

      if (Object.keys(fieldErrors).length > 0) {
        return {
          ok: false,
          error: firstErrorMessage(fieldErrors as Record<string, string | undefined>),
          fieldErrors,
        };
      }

      const { next: updatedList, ok } = commit((prev) =>
        updateStudySessionInList(prev, id, patch),
      );
      if (!ok) {
        return { ok: false, error: "Unable to save study session.", fieldErrors: {} };
      }
      const updated = updatedList.find((session) => session.id === id);
      if (!updated) {
        return {
          ok: false,
          error: "Unable to locate updated study session.",
          fieldErrors: {},
        };
      }
      return { ok: true, session: updated };
    },
    [commit],
  );

  const deleteSession = useCallback(
    async (id: string) =>
      commit((prev) => deleteStudySessionFromList(prev, id)).ok,
    [commit],
  );

  const completeSession = useCallback(
    (id: string) => updateSession(id, { status: "Completed" }),
    [updateSession],
  );
  const cancelSession = useCallback(
    (id: string) => updateSession(id, { status: "Cancelled" }),
    [updateSession],
  );
  const reopenSession = useCallback(
    (id: string) => updateSession(id, { status: "Scheduled" }),
    [updateSession],
  );
  const rescheduleSession = useCallback(
    (id: string, date: string, startTime: string, endTime: string) =>
      updateSession(id, { date, startTime, endTime, status: "Scheduled" }),
    [updateSession],
  );
  const reload = useCallback(async () => {
    cachedRaw = undefined;
    emitChange();
  }, []);
  const clearStorageError = useCallback(() => setStorageError(null), []);

  const value = useMemo<StudySessionsContextValue>(
    () => ({
      sessions,
      todayDate,
      isHydrated,
      isLoading: false,
      loadError: null,
      storageError,
      getSession,
      createSession,
      updateSession,
      deleteSession,
      completeSession,
      cancelSession,
      reopenSession,
      rescheduleSession,
      reload,
      clearStorageError,
    }),
    [
      sessions,
      todayDate,
      isHydrated,
      storageError,
      getSession,
      createSession,
      updateSession,
      deleteSession,
      completeSession,
      cancelSession,
      reopenSession,
      rescheduleSession,
      reload,
      clearStorageError,
    ],
  );

  return (
    <StudySessionsContext.Provider value={value}>
      {children}
    </StudySessionsContext.Provider>
  );
}

function StudySessionsDatabaseProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [sessions, setSessions] = useState<StudySessionRecord[]>(EMPTY_SESSIONS);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [storageError, setStorageError] = useState<string | null>(null);

  const todayDate = useSyncExternalStore(
    subscribeToLocalDate,
    getLocalDateString,
    getTodayServerSnapshot,
  );

  const reload = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const data = await apiFetch<{ ok: true; sessions: StudySessionRecord[] }>(
        "/api/study-sessions",
      );
      setSessions(sortSessionsChronologically(data.sessions));
    } catch (error) {
      setLoadError(
        getApiErrorMessage(error, "Failed to load study sessions."),
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void apiFetch<{ ok: true; sessions: StudySessionRecord[] }>(
      "/api/study-sessions",
    )
      .then((data) => {
        if (cancelled) return;
        setSessions(sortSessionsChronologically(data.sessions));
        setLoadError(null);
      })
      .catch((error) => {
        if (cancelled) return;
        setLoadError(
          getApiErrorMessage(error, "Failed to load study sessions."),
        );
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const getSession = useCallback(
    (id: string) => sessions.find((session) => session.id === id),
    [sessions],
  );

  const createSession = useCallback(
    async (
      input: CreateStudySessionInput,
    ): Promise<StudySessionMutationResult> => {
      setStorageError(null);
      try {
        const data = await apiFetch<{ ok: true; session: StudySessionRecord }>(
          "/api/study-sessions",
          {
            method: "POST",
            body: JSON.stringify({
              title: input.title,
              ...(input.description !== undefined
                ? { description: input.description }
                : {}),
              ...(input.courseId ? { courseId: input.courseId } : {}),
              ...(input.taskId ? { taskId: input.taskId } : {}),
              date: input.date,
              startTime: input.startTime,
              endTime: input.endTime,
              ...(input.status !== undefined ? { status: input.status } : {}),
            }),
          },
        );
        setSessions((prev) =>
          sortSessionsChronologically([...prev, data.session]),
        );
        return { ok: true, session: data.session };
      } catch (error) {
        const result = toSessionMutationError(
          error,
          "Failed to create study session.",
        );
        if (!result.ok) setStorageError(result.error);
        return result;
      }
    },
    [],
  );

  const updateSession = useCallback(
    async (
      id: string,
      patch: UpdateStudySessionInput,
    ): Promise<StudySessionMutationResult> => {
      setStorageError(null);
      try {
        const data = await apiFetch<{ ok: true; session: StudySessionRecord }>(
          `/api/study-sessions/${encodeURIComponent(id)}`,
          {
            method: "PATCH",
            body: JSON.stringify(patch),
          },
        );
        setSessions((prev) =>
          sortSessionsChronologically(
            prev.map((s) => (s.id === id ? data.session : s)),
          ),
        );
        return { ok: true, session: data.session };
      } catch (error) {
        const result = toSessionMutationError(
          error,
          "Failed to update study session.",
        );
        if (!result.ok) setStorageError(result.error);
        return result;
      }
    },
    [],
  );

  const deleteSession = useCallback(async (id: string): Promise<boolean> => {
    setStorageError(null);
    try {
      await apiFetch<{ ok: true }>(
        `/api/study-sessions/${encodeURIComponent(id)}`,
        { method: "DELETE" },
      );
      setSessions((prev) => prev.filter((s) => s.id !== id));
      return true;
    } catch (error) {
      setStorageError(
        getApiErrorMessage(error, "Failed to delete study session."),
      );
      return false;
    }
  }, []);

  const completeSession = useCallback(
    (id: string) => updateSession(id, { status: "Completed" }),
    [updateSession],
  );
  const cancelSession = useCallback(
    (id: string) => updateSession(id, { status: "Cancelled" }),
    [updateSession],
  );
  const reopenSession = useCallback(
    (id: string) => updateSession(id, { status: "Scheduled" }),
    [updateSession],
  );
  const rescheduleSession = useCallback(
    (id: string, date: string, startTime: string, endTime: string) =>
      updateSession(id, { date, startTime, endTime, status: "Scheduled" }),
    [updateSession],
  );
  const clearStorageError = useCallback(() => setStorageError(null), []);

  const value = useMemo<StudySessionsContextValue>(
    () => ({
      sessions,
      todayDate,
      isHydrated: !isLoading,
      isLoading,
      loadError,
      storageError,
      getSession,
      createSession,
      updateSession,
      deleteSession,
      completeSession,
      cancelSession,
      reopenSession,
      rescheduleSession,
      reload,
      clearStorageError,
    }),
    [
      sessions,
      todayDate,
      isLoading,
      loadError,
      storageError,
      getSession,
      createSession,
      updateSession,
      deleteSession,
      completeSession,
      cancelSession,
      reopenSession,
      rescheduleSession,
      reload,
      clearStorageError,
    ],
  );

  return (
    <StudySessionsContext.Provider value={value}>
      {children}
    </StudySessionsContext.Provider>
  );
}

export function StudySessionsProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const mode = useStorageMode();
  return mode === "database" ? (
    <StudySessionsDatabaseProvider>{children}</StudySessionsDatabaseProvider>
  ) : (
    <StudySessionsLocalProvider>{children}</StudySessionsLocalProvider>
  );
}

export function useStudySessions(): StudySessionsContextValue {
  const context = useContext(StudySessionsContext);
  if (!context) {
    throw new Error(
      "useStudySessions must be used within a StudySessionsProvider",
    );
  }
  return context;
}
