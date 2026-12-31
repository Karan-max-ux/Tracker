import { format, parseISO } from "date-fns";
import { getLocalDateString } from "@/lib/date";
import type {
  CreateTaskInput,
  TaskFilterTab,
  TaskPriority,
  TaskRecord,
  TaskSortOption,
  TaskStatus,
  TaskSummaryStats,
  UpdateTaskInput,
} from "@/types/task";

export const TASKS_STORAGE_KEY = "coursetrack:tasks:v1";

const PRIORITY_RANK: Record<TaskPriority, number> = {
  High: 3,
  Medium: 2,
  Low: 1,
};

function createTaskId(): string {
  const randomPart = Math.random().toString(36).slice(2, 8);
  return `task-${Date.now().toString(36)}-${randomPart}`;
}

export function formatTaskDate(isoDate: string): string {
  try {
    return format(parseISO(isoDate), "MMM d, yyyy");
  } catch {
    return isoDate;
  }
}

export function isTaskOverdue(
  task: TaskRecord,
  referenceDate: string = getLocalDateString(),
): boolean {
  return task.status !== "Completed" && task.dueDate < referenceDate;
}

export function isTaskToday(
  task: TaskRecord,
  referenceDate: string = getLocalDateString(),
): boolean {
  return task.dueDate === referenceDate;
}

export function isTaskUpcoming(
  task: TaskRecord,
  referenceDate: string = getLocalDateString(),
): boolean {
  return task.status !== "Completed" && task.dueDate > referenceDate;
}

export function computeTaskSummary(
  tasks: TaskRecord[],
  referenceDate: string = getLocalDateString(),
): TaskSummaryStats {
  const todayTasks = tasks.filter((t) => isTaskToday(t, referenceDate));

  return {
    total: tasks.length,
    pending: tasks.filter((t) => t.status === "Pending").length,
    inProgress: tasks.filter((t) => t.status === "In Progress").length,
    completed: tasks.filter((t) => t.status === "Completed").length,
    overdue: tasks.filter((t) => isTaskOverdue(t, referenceDate)).length,
    todayTotal: todayTasks.length,
    todayCompleted: todayTasks.filter((t) => t.status === "Completed").length,
    upcomingCount: tasks.filter((t) => isTaskUpcoming(t, referenceDate)).length,
  };
}

export interface TaskFilterOptions {
  tab: TaskFilterTab;
  search: string;
  status: "all" | TaskStatus;
  priority: "all" | TaskPriority;
  courseId: "all" | "none" | string;
  sortBy: TaskSortOption;
  courseTitleLookup?: (courseId: string) => string | undefined;
  referenceDate?: string;
}

export function filterAndSortTasks(
  tasks: TaskRecord[],
  options: TaskFilterOptions,
): TaskRecord[] {
  const referenceDate = options.referenceDate ?? getLocalDateString();
  const query = options.search.trim().toLowerCase();

  const filtered = tasks.filter((task) => {
    if (options.tab === "today" && !isTaskToday(task, referenceDate)) {
      return false;
    }
    if (options.tab === "upcoming" && !isTaskUpcoming(task, referenceDate)) {
      return false;
    }
    if (options.tab === "completed" && task.status !== "Completed") {
      return false;
    }
    if (options.tab === "overdue" && !isTaskOverdue(task, referenceDate)) {
      return false;
    }

    if (options.status !== "all" && task.status !== options.status) {
      return false;
    }
    if (options.priority !== "all" && task.priority !== options.priority) {
      return false;
    }

    if (options.courseId === "none" && task.courseId) {
      return false;
    }
    if (
      options.courseId !== "all" &&
      options.courseId !== "none" &&
      task.courseId !== options.courseId
    ) {
      return false;
    }

    if (query) {
      const courseTitle = task.courseId
        ? (options.courseTitleLookup?.(task.courseId) ?? "")
        : "";
      const matchesTitle = task.title.toLowerCase().includes(query);
      const matchesDesc = task.description.toLowerCase().includes(query);
      const matchesCourse = courseTitle.toLowerCase().includes(query);
      if (!matchesTitle && !matchesDesc && !matchesCourse) {
        return false;
      }
    }

    return true;
  });

  return [...filtered].sort((a, b) => {
    if (options.sortBy === "priority") {
      const diff = PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority];
      if (diff !== 0) return diff;
      return a.dueDate.localeCompare(b.dueDate);
    }
    if (options.sortBy === "createdAt") {
      return b.createdAt.localeCompare(a.createdAt);
    }
    // Default: dueDate ascending, then priority descending
    const dateDiff = a.dueDate.localeCompare(b.dueDate);
    if (dateDiff !== 0) return dateDiff;
    return PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority];
  });
}

export function createTaskRecord(input: CreateTaskInput): TaskRecord {
  const now = new Date().toISOString();
  const status: TaskStatus = input.status ?? "Pending";

  return {
    id: createTaskId(),
    title: input.title.trim(),
    description: input.description?.trim() ?? "",
    status,
    priority: input.priority,
    dueDate: input.dueDate,
    courseId: input.courseId?.trim() || undefined,
    durationMinutes:
      input.durationMinutes && input.durationMinutes > 0
        ? Math.round(input.durationMinutes)
        : undefined,
    createdAt: now,
    updatedAt: now,
    completedAt: status === "Completed" ? now : undefined,
  };
}

export function updateTaskInList(
  tasks: TaskRecord[],
  taskId: string,
  patch: UpdateTaskInput,
): TaskRecord[] {
  const now = new Date().toISOString();

  return tasks.map((task) => {
    if (task.id !== taskId) return task;

    const nextStatus: TaskStatus = patch.status ?? task.status;
    let nextCompletedAt = task.completedAt;
    if (nextStatus === "Completed" && !nextCompletedAt) {
      nextCompletedAt = now;
    } else if (nextStatus !== "Completed") {
      nextCompletedAt = undefined;
    }

    const nextCourseId =
      patch.courseId === null
        ? undefined
        : patch.courseId !== undefined
          ? patch.courseId.trim() || undefined
          : task.courseId;

    const nextDuration =
      patch.durationMinutes === null
        ? undefined
        : patch.durationMinutes !== undefined
          ? patch.durationMinutes > 0
            ? Math.round(patch.durationMinutes)
            : undefined
          : task.durationMinutes;

    return {
      ...task,
      title: patch.title !== undefined ? patch.title.trim() : task.title,
      description:
        patch.description !== undefined
          ? patch.description.trim()
          : task.description,
      status: nextStatus,
      priority: patch.priority ?? task.priority,
      dueDate: patch.dueDate ?? task.dueDate,
      courseId: nextCourseId,
      durationMinutes: nextDuration,
      updatedAt: now,
      completedAt: nextCompletedAt,
    };
  });
}

export function toggleTaskCompletionInList(
  tasks: TaskRecord[],
  taskId: string,
): TaskRecord[] {
  const now = new Date().toISOString();

  return tasks.map((task) => {
    if (task.id !== taskId) return task;
    const markingComplete = task.status !== "Completed";
    return {
      ...task,
      status: markingComplete ? "Completed" : "Pending",
      completedAt: markingComplete ? now : undefined,
      updatedAt: now,
    };
  });
}

export function deleteTaskFromList(
  tasks: TaskRecord[],
  taskId: string,
): TaskRecord[] {
  return tasks.filter((task) => task.id !== taskId);
}

const VALID_STATUSES = new Set<string>(["Pending", "In Progress", "Completed"]);
const VALID_PRIORITIES = new Set<string>(["Low", "Medium", "High"]);

export function isTaskRecordArray(value: unknown): value is TaskRecord[] {
  if (!Array.isArray(value)) return false;

  return value.every((item) => {
    if (!item || typeof item !== "object") return false;
    const candidate = item as Record<string, unknown>;
    return (
      typeof candidate.id === "string" &&
      typeof candidate.title === "string" &&
      typeof candidate.status === "string" &&
      VALID_STATUSES.has(candidate.status) &&
      typeof candidate.priority === "string" &&
      VALID_PRIORITIES.has(candidate.priority) &&
      typeof candidate.dueDate === "string" &&
      typeof candidate.createdAt === "string" &&
      typeof candidate.updatedAt === "string"
    );
  });
}
