"use client";

import { useEffect, useState } from "react";
import { AlertCircle, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { getLocalDateString } from "@/lib/date";
import type { CourseRecord } from "@/types/course";
import type {
  CreateTaskInput,
  TaskPriority,
  TaskRecord,
  TaskStatus,
  UpdateTaskInput,
} from "@/types/task";

interface TaskDialogProps {
  mode: "create" | "edit";
  task?: TaskRecord;
  courses: CourseRecord[];
  onCreate?: (input: CreateTaskInput) => void;
  onUpdate?: (taskId: string, patch: UpdateTaskInput) => void;
  onClose: () => void;
}

interface TaskFormErrors {
  title?: string;
  dueDate?: string;
  durationMinutes?: string;
}

export function TaskDialog({
  mode,
  task,
  courses,
  onCreate,
  onUpdate,
  onClose,
}: TaskDialogProps) {
  const [title, setTitle] = useState(task?.title ?? "");
  const [description, setDescription] = useState(task?.description ?? "");
  const [priority, setPriority] = useState<TaskPriority>(
    task?.priority ?? "Medium",
  );
  const [status, setStatus] = useState<TaskStatus>(task?.status ?? "Pending");
  const [dueDate, setDueDate] = useState(
    () => task?.dueDate ?? getLocalDateString(),
  );
  const [courseId, setCourseId] = useState(task?.courseId ?? "");
  const [durationMinutes, setDurationMinutes] = useState(
    task?.durationMinutes ? String(task.durationMinutes) : "",
  );
  const [errors, setErrors] = useState<TaskFormErrors>({});

  // Check if the task's previously linked course was deleted
  const hasOrphanedCourse =
    Boolean(task?.courseId) &&
    !courses.some((course) => course.id === task?.courseId);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  function validate(): boolean {
    const nextErrors: TaskFormErrors = {};

    if (!title.trim()) {
      nextErrors.title = "Task title is required.";
    }
    if (!dueDate.trim()) {
      nextErrors.dueDate = "Due date is required.";
    }
    if (durationMinutes.trim()) {
      const parsed = Number(durationMinutes);
      if (Number.isNaN(parsed) || parsed <= 0) {
        nextErrors.durationMinutes = "Duration must be greater than 0.";
      }
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validate()) return;

    const parsedDuration = durationMinutes.trim()
      ? Math.round(Number(durationMinutes))
      : undefined;

    if (mode === "edit" && task && onUpdate) {
      onUpdate(task.id, {
        title,
        description,
        priority,
        status,
        dueDate,
        courseId: courseId === "" ? null : courseId,
        durationMinutes: parsedDuration ?? null,
      });
    } else if (onCreate) {
      onCreate({
        title,
        description,
        priority,
        status,
        dueDate,
        courseId: courseId || undefined,
        durationMinutes: parsedDuration,
      });
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="task-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-primary/25"
      />

      <div className="relative z-10 w-full max-w-lg max-h-[90vh] overflow-y-auto bg-surface border border-border rounded-md p-6 flex flex-col gap-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <h3
              id="task-dialog-title"
              className="font-title text-title-md text-on-surface"
            >
              {mode === "edit" ? "Edit Task" : "Add Task"}
            </h3>
            <p className="text-body-sm text-text-secondary">
              {mode === "edit"
                ? "Update task details, status, or course association."
                : "Create a learning task and optionally link it to a course."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close task dialog"
            className="p-1 rounded text-text-secondary hover:text-on-surface hover:bg-surface-subtle transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
          >
            <X className="w-4 h-4 stroke-[1.75]" aria-hidden="true" />
          </button>
        </div>

        <form
          noValidate
          onSubmit={handleSubmit}
          className="grid grid-cols-1 sm:grid-cols-2 gap-4"
        >
          <label className="sm:col-span-2 flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              Task title <span aria-hidden="true">*</span>
            </span>
            <Input
              type="text"
              value={title}
              onChange={(event) => {
                setTitle(event.target.value);
                if (errors.title) {
                  setErrors((prev) => ({ ...prev, title: undefined }));
                }
              }}
              placeholder="e.g. Practice React Server Actions"
              aria-invalid={Boolean(errors.title)}
              className="bg-surface py-2 text-body-md"
            />
            {errors.title && (
              <span className="inline-flex items-center gap-1 text-label-sm text-on-surface">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                {errors.title}
              </span>
            )}
          </label>

          <label className="sm:col-span-2 flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              Description (optional)
            </span>
            <Textarea
              rows={3}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Notes, goals, or specific exercises..."
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">Priority</span>
            <Select
              value={priority}
              onChange={(event) =>
                setPriority(event.target.value as TaskPriority)
              }
              className="w-full"
            >
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="Low">Low</option>
            </Select>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">Status</span>
            <Select
              value={status}
              onChange={(event) => setStatus(event.target.value as TaskStatus)}
              className="w-full"
            >
              <option value="Pending">Pending</option>
              <option value="In Progress">In Progress</option>
              <option value="Completed">Completed</option>
            </Select>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              Due date <span aria-hidden="true">*</span>
            </span>
            <Input
              type="date"
              value={dueDate}
              onChange={(event) => {
                setDueDate(event.target.value);
                if (errors.dueDate) {
                  setErrors((prev) => ({ ...prev, dueDate: undefined }));
                }
              }}
              aria-invalid={Boolean(errors.dueDate)}
              className="bg-surface py-2 text-body-md tabular-nums"
            />
            {errors.dueDate && (
              <span className="inline-flex items-center gap-1 text-label-sm text-on-surface">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                {errors.dueDate}
              </span>
            )}
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              Est. duration (min)
            </span>
            <Input
              type="number"
              min={1}
              value={durationMinutes}
              onChange={(event) => {
                setDurationMinutes(event.target.value);
                if (errors.durationMinutes) {
                  setErrors((prev) => ({
                    ...prev,
                    durationMinutes: undefined,
                  }));
                }
              }}
              placeholder="45 (optional)"
              aria-invalid={Boolean(errors.durationMinutes)}
              className="bg-surface py-2 text-body-md tabular-nums"
            />
            {errors.durationMinutes && (
              <span className="inline-flex items-center gap-1 text-label-sm text-on-surface">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                {errors.durationMinutes}
              </span>
            )}
          </label>

          <label className="sm:col-span-2 flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              Associated course (optional)
            </span>
            <Select
              value={courseId}
              onChange={(event) => setCourseId(event.target.value)}
              className="w-full"
            >
              <option value="">No course</option>
              {hasOrphanedCourse && task?.courseId && (
                <option value={task.courseId}>
                  Deleted course (currently linked)
                </option>
              )}
              {courses.map((course) => (
                <option key={course.id} value={course.id}>
                  {course.title}
                </option>
              ))}
            </Select>
          </label>

          <div className="sm:col-span-2 flex items-center justify-end gap-2.5 pt-3 border-t border-border">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="default">
              {mode === "edit" ? "Save Changes" : "Create Task"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
