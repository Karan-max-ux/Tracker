"use client";

import { useState } from "react";
import { AlertCircle, X } from "lucide-react";
import { useFocusTrap } from "@/hooks/use-focus-trap";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { getLocalDateString } from "@/lib/date";
import type { CourseRecord } from "@/types/course";
import type {
  CreateStudySessionInput,
  StudySessionFieldErrors,
  StudySessionMutationResult,
  StudySessionRecord,
  StudySessionStatus,
  UpdateStudySessionInput,
} from "@/types/study-session";
import type { TaskRecord } from "@/types/task";

interface SessionDialogProps {
  mode: "create" | "edit";
  session?: StudySessionRecord;
  defaultDate?: string;
  defaultStartTime?: string;
  defaultEndTime?: string;
  courses: CourseRecord[];
  tasks: TaskRecord[];
  onCreate?: (
    input: CreateStudySessionInput,
  ) => StudySessionMutationResult | Promise<StudySessionMutationResult>;
  onUpdate?: (
    sessionId: string,
    patch: UpdateStudySessionInput,
  ) => StudySessionMutationResult | Promise<StudySessionMutationResult>;
  onClose: () => void;
}

export function SessionDialog({
  mode,
  session,
  defaultDate,
  defaultStartTime = "09:00",
  defaultEndTime = "10:00",
  courses,
  tasks,
  onCreate,
  onUpdate,
  onClose,
}: SessionDialogProps) {
  const [title, setTitle] = useState(session?.title ?? "");
  const [description, setDescription] = useState(session?.description ?? "");
  const [date, setDate] = useState(
    () => session?.date ?? defaultDate ?? getLocalDateString(),
  );
  const [startTime, setStartTime] = useState(
    session?.startTime ?? defaultStartTime,
  );
  const [endTime, setEndTime] = useState(session?.endTime ?? defaultEndTime);
  const [status, setStatus] = useState<StudySessionStatus>(
    session?.status ?? "Scheduled",
  );
  const [courseId, setCourseId] = useState(session?.courseId ?? "");
  const [taskId, setTaskId] = useState(session?.taskId ?? "");
  const [errors, setErrors] = useState<StudySessionFieldErrors>({});
  const dialogRef = useFocusTrap<HTMLDivElement>(true, onClose);

  const hasOrphanedCourse =
    Boolean(session?.courseId) &&
    !courses.some((course) => course.id === session?.courseId);
  const hasOrphanedTask =
    Boolean(session?.taskId) &&
    !tasks.some((task) => task.id === session?.taskId);

  function clearError(field: keyof StudySessionFieldErrors) {
    setErrors((prev) => {
      if (!prev[field] && !prev.conflict) return prev;
      return { ...prev, [field]: undefined, conflict: undefined };
    });
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    let result: StudySessionMutationResult | undefined;
    if (mode === "edit" && session && onUpdate) {
      result = await onUpdate(session.id, {
        title,
        description: description.trim() ? description : null,
        date,
        startTime,
        endTime,
        status,
        courseId: courseId === "" ? null : courseId,
        taskId: taskId === "" ? null : taskId,
      });
    } else if (onCreate) {
      result = await onCreate({
        title,
        description: description.trim() || undefined,
        date,
        startTime,
        endTime,
        status,
        courseId: courseId || undefined,
        taskId: taskId || undefined,
      });
    }

    if (result && !result.ok) {
      setErrors(result.fieldErrors);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="session-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-primary/25"
      />

      <div
        ref={dialogRef}
        tabIndex={-1}
        className="relative z-10 w-full max-w-lg max-h-[90vh] overflow-y-auto bg-surface border border-border rounded-md p-6 flex flex-col gap-5 focus:outline-none"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <h3
              id="session-dialog-title"
              className="font-title text-title-md text-on-surface"
            >
              {mode === "edit" ? "Edit Study Session" : "Add Study Session"}
            </h3>
            <p className="text-body-sm text-text-secondary">
              {mode === "edit"
                ? "Update time, status, or linked course and task."
                : "Schedule a focused study block on your calendar."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close session dialog"
            className="p-1 rounded text-text-secondary hover:text-on-surface hover:bg-surface-subtle transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
          >
            <X className="w-4 h-4 stroke-[1.75]" aria-hidden="true" />
          </button>
        </div>

        {errors.conflict && (
          <div
            role="alert"
            className="p-3 rounded bg-surface-subtle border border-primary flex items-start gap-2 text-body-sm text-on-surface"
          >
            <AlertCircle
              className="w-4 h-4 shrink-0 mt-0.5 stroke-[1.75]"
              aria-hidden="true"
            />
            <span>{errors.conflict}</span>
          </div>
        )}

        <form
          noValidate
          onSubmit={handleSubmit}
          className="grid grid-cols-1 sm:grid-cols-2 gap-4"
        >
          <label className="sm:col-span-2 flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              Session title <span aria-hidden="true">*</span>
            </span>
            <Input
              type="text"
              value={title}
              onChange={(event) => {
                setTitle(event.target.value);
                clearError("title");
              }}
              placeholder="e.g. Dynamic Programming Practice"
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
              rows={2}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Topics to cover, exercises, or session goal..."
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              Date <span aria-hidden="true">*</span>
            </span>
            <Input
              type="date"
              value={date}
              onChange={(event) => {
                setDate(event.target.value);
                clearError("date");
              }}
              aria-invalid={Boolean(errors.date)}
              className="bg-surface py-2 text-body-md tabular-nums"
            />
            {errors.date && (
              <span className="inline-flex items-center gap-1 text-label-sm text-on-surface">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                {errors.date}
              </span>
            )}
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">Status</span>
            <Select
              value={status}
              onChange={(event) => {
                setStatus(event.target.value as StudySessionStatus);
                clearError("conflict");
              }}
              className="w-full"
            >
              <option value="Scheduled">Scheduled</option>
              <option value="Completed">Completed</option>
              <option value="Cancelled">Cancelled</option>
            </Select>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              Start time <span aria-hidden="true">*</span>
            </span>
            <Input
              type="time"
              value={startTime}
              onChange={(event) => {
                setStartTime(event.target.value);
                clearError("startTime");
                clearError("endTime");
              }}
              aria-invalid={Boolean(errors.startTime)}
              className="bg-surface py-2 text-body-md tabular-nums"
            />
            {errors.startTime && (
              <span className="inline-flex items-center gap-1 text-label-sm text-on-surface">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                {errors.startTime}
              </span>
            )}
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              End time <span aria-hidden="true">*</span>
            </span>
            <Input
              type="time"
              value={endTime}
              onChange={(event) => {
                setEndTime(event.target.value);
                clearError("endTime");
              }}
              aria-invalid={Boolean(errors.endTime)}
              className="bg-surface py-2 text-body-md tabular-nums"
            />
            {errors.endTime && (
              <span className="inline-flex items-center gap-1 text-label-sm text-on-surface">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                {errors.endTime}
              </span>
            )}
          </label>

          <label className="sm:col-span-2 flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              Associated course (optional)
            </span>
            <Select
              value={courseId}
              onChange={(event) => {
                setCourseId(event.target.value);
                clearError("courseId");
              }}
              className="w-full"
            >
              <option value="">No course</option>
              {hasOrphanedCourse && session?.courseId && (
                <option value={session.courseId}>
                  Deleted course (currently linked)
                </option>
              )}
              {courses.map((course) => (
                <option key={course.id} value={course.id}>
                  {course.title}
                </option>
              ))}
            </Select>
            {errors.courseId && (
              <span className="inline-flex items-center gap-1 text-label-sm text-on-surface">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                {errors.courseId}
              </span>
            )}
          </label>

          <label className="sm:col-span-2 flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              Associated task (optional)
            </span>
            <Select
              value={taskId}
              onChange={(event) => {
                setTaskId(event.target.value);
                clearError("taskId");
              }}
              className="w-full"
            >
              <option value="">No task</option>
              {hasOrphanedTask && session?.taskId && (
                <option value={session.taskId}>
                  Deleted task (currently linked)
                </option>
              )}
              {tasks.map((task) => (
                <option key={task.id} value={task.id}>
                  {task.title} ({task.status})
                </option>
              ))}
            </Select>
            {errors.taskId && (
              <span className="inline-flex items-center gap-1 text-label-sm text-on-surface">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                {errors.taskId}
              </span>
            )}
          </label>

          <div className="sm:col-span-2 flex items-center justify-end gap-2.5 pt-3 border-t border-border">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="default">
              {mode === "edit" ? "Save Changes" : "Create Session"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
