export type TaskStatus = "Pending" | "In Progress" | "Completed";

export type TaskPriority = "Low" | "Medium" | "High";

export type TaskFilterTab =
  | "all"
  | "today"
  | "upcoming"
  | "completed"
  | "overdue";

export type TaskSortOption = "dueDate" | "priority" | "createdAt";

export interface TaskRecord {
  id: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate: string; // ISO YYYY-MM-DD
  courseId?: string;
  durationMinutes?: number;
  createdAt: string; // ISO timestamp
  updatedAt: string; // ISO timestamp
  completedAt?: string; // ISO timestamp
}

export interface CreateTaskInput {
  title: string;
  description?: string;
  status?: TaskStatus;
  priority: TaskPriority;
  dueDate: string; // ISO YYYY-MM-DD
  courseId?: string;
  durationMinutes?: number;
}

export interface UpdateTaskInput {
  title?: string;
  description?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  dueDate?: string; // ISO YYYY-MM-DD
  courseId?: string | null; // null clears association
  durationMinutes?: number | null;
}

export interface TaskSummaryStats {
  total: number;
  pending: number;
  inProgress: number;
  completed: number;
  overdue: number;
  todayTotal: number;
  todayCompleted: number;
  upcomingCount: number;
}
