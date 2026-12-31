"use client";

import { useMemo, useState } from "react";
import { AlertCircle, CheckCircle, Plus, Search, X } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useCourses } from "@/hooks/use-courses";
import { usePreferences } from "@/hooks/use-preferences";
import { useTasks } from "@/hooks/use-tasks";
import { filterAndSortTasks } from "@/lib/task-service";
import { cn } from "@/lib/utils";
import type {
  CreateTaskInput,
  TaskFilterTab,
  TaskPriority,
  TaskRecord,
  TaskSortOption,
  TaskStatus,
  UpdateTaskInput,
} from "@/types/task";
import { TaskDialog } from "./task-dialog";
import { TaskRow } from "./task-row";

const FILTER_TABS: Array<{ id: TaskFilterTab; label: string }> = [
  { id: "all", label: "All" },
  { id: "today", label: "Today" },
  { id: "upcoming", label: "Upcoming" },
  { id: "completed", label: "Completed" },
  { id: "overdue", label: "Overdue" },
];

export function TasksView() {
  const { courses, getCourse } = useCourses();
  const { preferences } = usePreferences();
  const {
    tasks,
    summary,
    todayDate,
    storageError,
    clearStorageError,
    createTask,
    updateTask,
    deleteTask,
    toggleTaskCompletion,
  } = useTasks();

  const [tab, setTab] = useState<TaskFilterTab>("all");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | TaskStatus>("all");
  const [priorityFilter, setPriorityFilter] = useState<"all" | TaskPriority>(
    "all",
  );
  const [courseFilter, setCourseFilter] = useState<string>("all");
  const [sortBy, setSortBy] = useState<TaskSortOption>("dueDate");

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [taskToEdit, setTaskToEdit] = useState<TaskRecord | null>(null);
  const [taskToDelete, setTaskToDelete] = useState<TaskRecord | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const visibleTasks = useMemo(() => {
    if (
      !todayDate &&
      (tab === "today" || tab === "upcoming" || tab === "overdue")
    ) {
      return [];
    }
    return filterAndSortTasks(tasks, {
      tab,
      search,
      status: statusFilter,
      priority: priorityFilter,
      courseId: courseFilter,
      sortBy,
      courseTitleLookup: (id) => getCourse(id)?.title,
      referenceDate: todayDate || undefined,
    });
  }, [
    tasks,
    todayDate,
    tab,
    search,
    statusFilter,
    priorityFilter,
    courseFilter,
    sortBy,
    getCourse,
  ]);

  const hasActiveFilters =
    tab !== "all" ||
    search.trim() !== "" ||
    statusFilter !== "all" ||
    priorityFilter !== "all" ||
    courseFilter !== "all";

  function resetFilters() {
    setTab("all");
    setSearch("");
    setStatusFilter("all");
    setPriorityFilter("all");
    setCourseFilter("all");
    setSortBy("dueDate");
  }

  async function handleCreateTask(input: CreateTaskInput) {
    const created = await createTask(input);
    if (!created) return;
    setIsCreateOpen(false);
    setFeedback(`Created task "${created.title}".`);
  }

  async function handleUpdateTask(taskId: string, patch: UpdateTaskInput) {
    const ok = await updateTask(taskId, patch);
    if (!ok) return;
    setTaskToEdit(null);
    setFeedback("Task updated.");
  }

  async function handleConfirmDelete() {
    if (!taskToDelete) return;
    const title = taskToDelete.title;
    const ok = await deleteTask(taskToDelete.id);
    setTaskToDelete(null);
    if (!ok) return;
    setFeedback(`Deleted task "${title}".`);
  }

  return (
    <div className="max-w-[1100px] w-full mx-auto flex flex-col gap-6">
      <PageHeader
        title="Tasks"
        description={`Organize your daily learning activities. · ${summary.total} total · ${summary.pending + summary.inProgress} open · ${summary.completed} completed · ${summary.overdue} overdue`}
        actions={
          <Button
            type="button"
            variant="default"
            onClick={() => {
              setFeedback(null);
              setIsCreateOpen(true);
            }}
          >
            <Plus className="w-4 h-4 stroke-[1.75]" aria-hidden="true" />
            <span>Add Task</span>
          </Button>
        }
      />

      {storageError && (
        <div
          role="alert"
          className="p-3.5 rounded bg-surface border border-primary flex items-center justify-between gap-3 text-body-sm text-on-surface"
        >
          <div className="flex items-center gap-2">
            <AlertCircle
              className="w-4 h-4 shrink-0 stroke-[1.75]"
              aria-hidden="true"
            />
            <span>{storageError}</span>
          </div>
          <button
            type="button"
            onClick={clearStorageError}
            aria-label="Dismiss error"
            className="p-1 rounded hover:bg-surface-subtle cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {feedback && (
        <div
          role="status"
          className="p-3.5 rounded bg-surface border border-border flex items-center justify-between gap-3 text-body-sm text-on-surface"
        >
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss notification"
            className="p-1 rounded hover:bg-surface-subtle cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Filter Tabs & Search */}
      <section className="flex flex-col gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Task filters"
            className="inline-flex flex-wrap self-start items-center p-1 rounded bg-surface-subtle border border-border gap-1"
          >
            {FILTER_TABS.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(item.id)}
                  className={cn(
                    "px-3 py-1 rounded-sm text-label-md transition-colors duration-[120ms] ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer",
                    active
                      ? "bg-surface text-on-surface border border-border"
                      : "text-secondary hover:text-on-surface border border-transparent",
                  )}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-64">
            <span
              className="absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary pointer-events-none"
              aria-hidden="true"
            >
              <Search className="w-3.5 h-3.5 stroke-[1.75]" />
            </span>
            <Input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search tasks or courses..."
              aria-label="Search tasks or courses"
              className="pl-8 pr-3 bg-surface"
            />
          </div>
        </div>

        {/* Status, Priority, Course & Sort Controls */}
        <div className="flex flex-wrap items-center gap-2.5">
          <Select
            value={statusFilter}
            onChange={(event) =>
              setStatusFilter(event.target.value as "all" | TaskStatus)
            }
            aria-label="Filter by task status"
            className="text-label-md py-1.5"
          >
            <option value="all">Status: All</option>
            <option value="Pending">Pending</option>
            <option value="In Progress">In Progress</option>
            <option value="Completed">Completed</option>
          </Select>

          <Select
            value={priorityFilter}
            onChange={(event) =>
              setPriorityFilter(event.target.value as "all" | TaskPriority)
            }
            aria-label="Filter by priority"
            className="text-label-md py-1.5"
          >
            <option value="all">Priority: All</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
          </Select>

          <Select
            value={courseFilter}
            onChange={(event) => setCourseFilter(event.target.value)}
            aria-label="Filter by course"
            className="text-label-md py-1.5 max-w-[220px]"
          >
            <option value="all">Course: All</option>
            <option value="none">No course</option>
            {courses.map((course) => (
              <option key={course.id} value={course.id}>
                {course.shortTitle}
              </option>
            ))}
          </Select>

          <Select
            value={sortBy}
            onChange={(event) => setSortBy(event.target.value as TaskSortOption)}
            aria-label="Sort tasks"
            className="text-label-md py-1.5"
          >
            <option value="dueDate">Sort: Due date</option>
            <option value="priority">Sort: Priority</option>
            <option value="createdAt">Sort: Recently created</option>
          </Select>

          {hasActiveFilters && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={resetFilters}
            >
              Reset
            </Button>
          )}
        </div>
      </section>

      {/* Notion-style Task List */}
      <section className="bg-surface border border-border rounded-md overflow-hidden">
        <div className="hidden md:grid grid-cols-12 gap-4 px-5 py-3 bg-surface-subtle border-b border-border text-label-sm text-secondary">
          <div className="col-span-5">Task</div>
          <div className="col-span-2">Due Date</div>
          <div className="col-span-1">Est.</div>
          <div className="col-span-2">Priority</div>
          <div className="col-span-2 text-right">Status</div>
        </div>

        {visibleTasks.length > 0 ? (
          <div className="divide-y divide-border">
            {visibleTasks.map((task) => (
              <TaskRow
                key={task.id}
                task={task}
                courseTitle={
                  task.courseId ? getCourse(task.courseId)?.title : undefined
                }
                referenceDate={todayDate}
                dateFormat={preferences.dateFormat}
                onToggleComplete={toggleTaskCompletion}
                onEdit={(item) => {
                  setFeedback(null);
                  setTaskToEdit(item);
                }}
                onDelete={(item) => setTaskToDelete(item)}
              />
            ))}
          </div>
        ) : (
          <div className="p-10 text-center flex flex-col items-center gap-2.5">
            <CheckCircle
              className="w-6 h-6 text-text-secondary stroke-[1.75]"
              aria-hidden="true"
            />
            <p className="font-title text-title-md text-on-surface">
              {tasks.length === 0 ? "No tasks yet" : "No tasks in this view"}
            </p>
            <p className="text-body-sm text-text-secondary max-w-sm">
              {tasks.length === 0
                ? "Create your first study task to start organizing your schedule."
                : "You're all caught up for this filter."}
            </p>
            {tasks.length === 0 ? (
              <Button
                type="button"
                variant="default"
                size="sm"
                onClick={() => setIsCreateOpen(true)}
                className="mt-1"
              >
                <Plus className="w-3.5 h-3.5 stroke-[1.75]" aria-hidden="true" />
                <span>Add Task</span>
              </Button>
            ) : (
              hasActiveFilters && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={resetFilters}
                  className="mt-1"
                >
                  Reset Filters
                </Button>
              )
            )}
          </div>
        )}
      </section>

      {isCreateOpen && (
        <TaskDialog
          mode="create"
          courses={courses}
          onCreate={handleCreateTask}
          onClose={() => setIsCreateOpen(false)}
        />
      )}

      {taskToEdit && (
        <TaskDialog
          mode="edit"
          task={taskToEdit}
          courses={courses}
          onUpdate={handleUpdateTask}
          onClose={() => setTaskToEdit(null)}
        />
      )}

      <ConfirmDialog
        open={taskToDelete !== null}
        title="Delete task?"
        description={
          taskToDelete
            ? `This will permanently remove "${taskToDelete.title}" from your browser.`
            : ""
        }
        confirmLabel="Delete Task"
        onConfirm={handleConfirmDelete}
        onCancel={() => setTaskToDelete(null)}
      />
    </div>
  );
}
