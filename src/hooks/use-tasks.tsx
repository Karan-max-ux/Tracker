"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { INITIAL_TASKS } from "@/data/mock/tasks";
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
  storageError: string | null;
  getTask: (id: string) => TaskRecord | undefined;
  createTask: (input: CreateTaskInput) => TaskRecord;
  updateTask: (id: string, patch: UpdateTaskInput) => void;
  deleteTask: (id: string) => void;
  toggleTaskCompletion: (id: string) => void;
  clearStorageError: () => void;
}

const TasksContext = createContext<TasksContextValue | null>(null);

// Module-level external store for localStorage synchronization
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

export function TasksProvider({ children }: { children: React.ReactNode }) {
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
    (updater: (prev: TaskRecord[]) => TaskRecord[]) => {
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
    },
    [],
  );

  const getTask = useCallback(
    (id: string) => tasks.find((task) => task.id === id),
    [tasks],
  );

  const createTask = useCallback(
    (input: CreateTaskInput): TaskRecord => {
      const created = createTaskRecord(input);
      commit((prev) => [created, ...prev]);
      return created;
    },
    [commit],
  );

  const updateTask = useCallback(
    (id: string, patch: UpdateTaskInput) => {
      commit((prev) => updateTaskInList(prev, id, patch));
    },
    [commit],
  );

  const deleteTask = useCallback(
    (id: string) => {
      commit((prev) => deleteTaskFromList(prev, id));
    },
    [commit],
  );

  const toggleTaskCompletion = useCallback(
    (id: string) => {
      commit((prev) => toggleTaskCompletionInList(prev, id));
    },
    [commit],
  );

  const clearStorageError = useCallback(() => setStorageError(null), []);

  const summary = useMemo<TaskSummaryStats>(() => {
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
  }, [tasks, todayDate]);

  const value = useMemo<TasksContextValue>(
    () => ({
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
      clearStorageError,
    ],
  );

  return (
    <TasksContext.Provider value={value}>{children}</TasksContext.Provider>
  );
}

export function useTasks(): TasksContextValue {
  const context = useContext(TasksContext);
  if (!context) {
    throw new Error("useTasks must be used within a TasksProvider");
  }
  return context;
}
