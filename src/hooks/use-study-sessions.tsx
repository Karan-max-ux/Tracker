"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { INITIAL_STUDY_SESSIONS } from "@/data/mock/study-sessions";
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
  storageError: string | null;
  getSession: (id: string) => StudySessionRecord | undefined;
  createSession: (
    input: CreateStudySessionInput,
    options?: AssociationValidationContext,
  ) => StudySessionMutationResult;
  updateSession: (
    id: string,
    patch: UpdateStudySessionInput,
    options?: AssociationValidationContext,
  ) => StudySessionMutationResult;
  deleteSession: (id: string) => void;
  completeSession: (id: string) => StudySessionMutationResult;
  cancelSession: (id: string) => StudySessionMutationResult;
  reopenSession: (id: string) => StudySessionMutationResult;
  rescheduleSession: (
    id: string,
    date: string,
    startTime: string,
    endTime: string,
  ) => StudySessionMutationResult;
  clearStorageError: () => void;
}

const StudySessionsContext = createContext<StudySessionsContextValue | null>(
  null,
);

// Module-level external store for localStorage synchronization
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

export function StudySessionsProvider({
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
      return next;
    },
    [],
  );

  const getSession = useCallback(
    (id: string) => sessions.find((session) => session.id === id),
    [sessions],
  );

  const createSession = useCallback(
    (
      input: CreateStudySessionInput,
      options?: AssociationValidationContext,
    ): StudySessionMutationResult => {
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
      commit((prev) => [...prev, created]);
      return { ok: true, session: created };
    },
    [commit],
  );

  const updateSession = useCallback(
    (
      id: string,
      patch: UpdateStudySessionInput,
      options?: AssociationValidationContext,
    ): StudySessionMutationResult => {
      const current = getSessionsSnapshot();
      const existing = current.find((session) => session.id === id);
      if (!existing) {
        return {
          ok: false,
          error: "Study session not found.",
          fieldErrors: {},
        };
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

      const updatedList = commit((prev) =>
        updateStudySessionInList(prev, id, patch),
      );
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
    (id: string) => {
      commit((prev) => deleteStudySessionFromList(prev, id));
    },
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

  const clearStorageError = useCallback(() => setStorageError(null), []);

  const value = useMemo<StudySessionsContextValue>(
    () => ({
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
      clearStorageError,
    ],
  );

  return (
    <StudySessionsContext.Provider value={value}>
      {children}
    </StudySessionsContext.Provider>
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
