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
import { INITIAL_TASKS } from "@/data/mock/tasks";
import { useStorageMode } from "@/hooks/use-storage-mode";
import { apiFetch, getApiErrorMessage } from "@/lib/api-client";
import { getLocalDateString } from "@/lib/date";
import { readFromStorage, writeToStorage } from "@/lib/storage";
import {
  TASKS_STORAGE_KEY,
  computeTaskSummary,
  createTaskRecord,
  deleteTaskFromList,
  isTaskRecordArray,
  toggleTaskCompletionInList,
  updateTaskInList,
} from "@/lib/task-service";
import type {
  CreateTaskInput,
  TaskRecord,
  TaskSummaryStats,
  UpdateTaskInput,
} from "@/types/task";

interface TasksContextValue {
  tasks: TaskRecord[];
  summary: TaskSummaryStats;
  todayDate: string;
  isHydrated: boolean;
  isLoading: boolean;
  loadError: string | null;
  storageError: string | null;
  getTask: (id: string) => TaskRecord | undefined;
  createTask: (input: CreateTaskInput) => Promise<TaskRecord | null>;
  updateTask: (id: string, patch: UpdateTaskInput) => Promise<boolean>;
  deleteTask: (id: string) => Promise<boolean>;
  toggleTaskCompletion: (id: string) => Promise<boolean>;
  reload: () => Promise<void>;
  clearStorageError: () => void;
}

const TasksContext = createContext<TasksContextValue | null>(null);
const EMPTY_TASKS: TaskRecord[] = [];

// Module-level external store used ONLY when STORAGE_MODE=local
let cachedRaw: string | null | undefined = undefined;
let cachedTasks: TaskRecord[] = INITIAL_TASKS;
const listeners = new Set<() => void>();

function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

function getTasksSnapshot(): TaskRecord[] {
  if (typeof window === "undefined") {
    return INITIAL_TASKS;
  }

  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(TASKS_STORAGE_KEY);
  } catch {
    return cachedTasks;
  }

  if (raw === cachedRaw) {
    return cachedTasks;
  }

  cachedRaw = raw;
  const result = readFromStorage<TaskRecord[]>(
    TASKS_STORAGE_KEY,
    INITIAL_TASKS,
    isTaskRecordArray,
  );
  cachedTasks = result.value;

  if (!result.fromStorage) {
    writeToStorage(TASKS_STORAGE_KEY, INITIAL_TASKS);
    try {
      cachedRaw = window.localStorage.getItem(TASKS_STORAGE_KEY);
    } catch {
      // Ignore storage access errors
    }
  }

  return cachedTasks;
}

function getServerTasksSnapshot(): TaskRecord[] {
  return INITIAL_TASKS;
}

function subscribeToTasks(onStoreChange: () => void): () => void {
  listeners.add(onStoreChange);

  const handleStorage = (event: StorageEvent) => {
    if (event.key === TASKS_STORAGE_KEY || event.key === null) {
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

function buildTaskSummary(tasks: TaskRecord[], todayDate: string): TaskSummaryStats {
  if (!todayDate) {
    return {
      total: tasks.length,
      pending: tasks.filter((t) => t.status === "Pending").length,
      inProgress: tasks.filter((t) => t.status === "In Progress").length,
      completed: tasks.filter((t) => t.status === "Completed").length,
      overdue: 0,
      todayTotal: 0,
      todayCompleted: 0,
      upcomingCount: 0,
    };
  }
  return computeTaskSummary(tasks, todayDate);
}

function TasksLocalProvider({ children }: { children: React.ReactNode }) {
  const tasks = useSyncExternalStore(
    subscribeToTasks,
    getTasksSnapshot,
    getServerTasksSnapshot,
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
    (updater: (prev: TaskRecord[]) => TaskRecord[]): boolean => {
      const current = getTasksSnapshot();
      const next = updater(current);
      const error = writeToStorage(TASKS_STORAGE_KEY, next);
      cachedTasks = next;
      try {
        cachedRaw = window.localStorage.getItem(TASKS_STORAGE_KEY);
      } catch {
        cachedRaw = undefined;
      }
      setStorageError(error);
      emitChange();
      return error === null;
    },
    [],
  );

  const getTask = useCallback(
    (id: string) => tasks.find((task) => task.id === id),
    [tasks],
  );

  const createTask = useCallback(
    async (input: CreateTaskInput): Promise<TaskRecord | null> => {
      const created = createTaskRecord(input);
      const ok = commit((prev) => [created, ...prev]);
      return ok ? created : null;
    },
    [commit],
  );

  const updateTask = useCallback(
    async (id: string, patch: UpdateTaskInput) =>
      commit((prev) => updateTaskInList(prev, id, patch)),
    [commit],
  );

  const deleteTask = useCallback(
    async (id: string) => commit((prev) => deleteTaskFromList(prev, id)),
    [commit],
  );

  const toggleTaskCompletion = useCallback(
    async (id: string) =>
      commit((prev) => toggleTaskCompletionInList(prev, id)),
    [commit],
  );

  const reload = useCallback(async () => {
    cachedRaw = undefined;
    emitChange();
  }, []);

  const clearStorageError = useCallback(() => setStorageError(null), []);
  const summary = useMemo(
    () => buildTaskSummary(tasks, todayDate),
    [tasks, todayDate],
  );

  const value = useMemo<TasksContextValue>(
    () => ({
      tasks,
      summary,
      todayDate,
      isHydrated,
      isLoading: false,
      loadError: null,
      storageError,
      getTask,
      createTask,
      updateTask,
      deleteTask,
      toggleTaskCompletion,
      reload,
      clearStorageError,
    }),
    [
      tasks,
      summary,
      todayDate,
      isHydrated,
      storageError,
      getTask,
      createTask,
      updateTask,
      deleteTask,
      toggleTaskCompletion,
      reload,
      clearStorageError,
    ],
  );

  return (
    <TasksContext.Provider value={value}>{children}</TasksContext.Provider>
  );
}

function TasksDatabaseProvider({ children }: { children: React.ReactNode }) {
  const [tasks, setTasks] = useState<TaskRecord[]>(EMPTY_TASKS);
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
      const data = await apiFetch<{ ok: true; tasks: TaskRecord[] }>(
        "/api/tasks",
      );
      setTasks(data.tasks);
    } catch (error) {
      setLoadError(getApiErrorMessage(error, "Failed to load tasks."));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void apiFetch<{ ok: true; tasks: TaskRecord[] }>("/api/tasks")
      .then((data) => {
        if (cancelled) return;
        setTasks(data.tasks);
        setLoadError(null);
      })
      .catch((error) => {
        if (cancelled) return;
        setLoadError(getApiErrorMessage(error, "Failed to load tasks."));
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const getTask = useCallback(
    (id: string) => tasks.find((task) => task.id === id),
    [tasks],
  );

  const createTask = useCallback(
    async (input: CreateTaskInput): Promise<TaskRecord | null> => {
      setStorageError(null);
      try {
        const data = await apiFetch<{ ok: true; task: TaskRecord }>(
          "/api/tasks",
          {
            method: "POST",
            body: JSON.stringify({
              title: input.title,
              ...(input.description !== undefined
                ? { description: input.description }
                : {}),
              ...(input.status !== undefined ? { status: input.status } : {}),
              priority: input.priority,
              dueDate: input.dueDate,
              ...(input.courseId ? { courseId: input.courseId } : {}),
              ...(input.durationMinutes !== undefined
                ? { durationMinutes: input.durationMinutes }
                : {}),
            }),
          },
        );
        setTasks((prev) => [data.task, ...prev]);
        return data.task;
      } catch (error) {
        setStorageError(getApiErrorMessage(error, "Failed to create task."));
        return null;
      }
    },
    [],
  );

  const updateTask = useCallback(
    async (id: string, patch: UpdateTaskInput): Promise<boolean> => {
      setStorageError(null);
      try {
        const data = await apiFetch<{ ok: true; task: TaskRecord }>(
          `/api/tasks/${encodeURIComponent(id)}`,
          {
            method: "PATCH",
            body: JSON.stringify(patch),
          },
        );
        setTasks((prev) => prev.map((t) => (t.id === id ? data.task : t)));
        return true;
      } catch (error) {
        setStorageError(getApiErrorMessage(error, "Failed to update task."));
        return false;
      }
    },
    [],
  );

  const deleteTask = useCallback(async (id: string): Promise<boolean> => {
    setStorageError(null);
    try {
      await apiFetch<{ ok: true }>(`/api/tasks/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      setTasks((prev) => prev.filter((t) => t.id !== id));
      return true;
    } catch (error) {
      setStorageError(getApiErrorMessage(error, "Failed to delete task."));
      return false;
    }
  }, []);

  const toggleTaskCompletion = useCallback(
    async (id: string): Promise<boolean> => {
      const target = tasks.find((t) => t.id === id);
      if (!target) return false;
      const nextStatus = target.status === "Completed" ? "Pending" : "Completed";
      return updateTask(id, { status: nextStatus });
    },
    [tasks, updateTask],
  );

  const clearStorageError = useCallback(() => setStorageError(null), []);
  const summary = useMemo(
    () => buildTaskSummary(tasks, todayDate),
    [tasks, todayDate],
  );

  const value = useMemo<TasksContextValue>(
    () => ({
      tasks,
      summary,
      todayDate,
      isHydrated: !isLoading,
      isLoading,
      loadError,
      storageError,
      getTask,
      createTask,
      updateTask,
      deleteTask,
      toggleTaskCompletion,
      reload,
      clearStorageError,
    }),
    [
      tasks,
      summary,
      todayDate,
      isLoading,
      loadError,
      storageError,
      getTask,
      createTask,
      updateTask,
      deleteTask,
      toggleTaskCompletion,
      reload,
      clearStorageError,
    ],
  );

  return (
    <TasksContext.Provider value={value}>{children}</TasksContext.Provider>
  );
}

export function TasksProvider({ children }: { children: React.ReactNode }) {
  const mode = useStorageMode();
  return mode === "database" ? (
    <TasksDatabaseProvider>{children}</TasksDatabaseProvider>
  ) : (
    <TasksLocalProvider>{children}</TasksLocalProvider>
  );
}

export function useTasks(): TasksContextValue {
  const context = useContext(TasksContext);
  if (!context) {
    throw new Error("useTasks must be used within a TasksProvider");
  }
  return context;
}
