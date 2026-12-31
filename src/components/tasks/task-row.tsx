import Link from "next/link";
import { Edit2, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { formatDateWithPreference } from "@/lib/date";
import { isTaskOverdue } from "@/lib/task-service";
import { cn } from "@/lib/utils";
import type { DateFormatPreference } from "@/types/preferences";
import type { TaskRecord } from "@/types/task";

interface TaskRowProps {
  task: TaskRecord;
  courseTitle?: string;
  referenceDate?: string;
  dateFormat?: DateFormatPreference;
  onToggleComplete: (taskId: string) => void;
  onEdit: (task: TaskRecord) => void;
  onDelete: (task: TaskRecord) => void;
}

export function TaskRow({
  task,
  courseTitle,
  referenceDate,
  dateFormat = "mmm",
  onToggleComplete,
  onEdit,
  onDelete,
}: TaskRowProps) {
  const isCompleted = task.status === "Completed";
  const overdue =
    referenceDate === "" ? false : isTaskOverdue(task, referenceDate);
  const hasOrphanedCourse = Boolean(task.courseId) && !courseTitle;

  return (
    <div className="px-5 py-3.5 grid grid-cols-1 md:grid-cols-12 gap-2 md:gap-4 items-center hover:bg-surface-subtle/50 transition-colors duration-[120ms]">
      {/* Task + Course */}
      <div className="md:col-span-5 flex items-start gap-3 min-w-0">
        <Checkbox
          checked={isCompleted}
          onCheckedChange={() => onToggleComplete(task.id)}
          className="mt-0.5"
          aria-label={`Mark ${task.title} as ${
            isCompleted ? "pending" : "complete"
          }`}
        />
        <div className="flex flex-col min-w-0">
          <span
            className={cn(
              "text-body-md truncate transition-colors duration-[120ms]",
              isCompleted
                ? "text-text-secondary line-through"
                : "text-on-surface",
            )}
          >
            {task.title}
          </span>
          {courseTitle && task.courseId ? (
            <Link
              href={`/courses/${task.courseId}`}
              className="text-body-sm text-text-secondary hover:text-on-surface hover:underline truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm"
            >
              {courseTitle}
            </Link>
          ) : hasOrphanedCourse ? (
            <span className="text-body-sm text-text-muted truncate">
              Course removed
            </span>
          ) : (
            <span className="text-body-sm text-text-muted truncate">
              No course
            </span>
          )}
        </div>
      </div>

      {/* Scheduled due date */}
      <div
        className={cn(
          "md:col-span-2 text-body-sm tabular-nums pl-7 md:pl-0",
          overdue
            ? "text-on-surface font-medium"
            : isCompleted
              ? "text-text-secondary"
              : "text-on-surface",
        )}
      >
        {formatDateWithPreference(task.dueDate, dateFormat)}
      </div>

      {/* Duration */}
      <div className="md:col-span-1 text-body-sm text-text-secondary tabular-nums pl-7 md:pl-0">
        {task.durationMinutes ? `${task.durationMinutes} min` : "—"}
      </div>

      {/* Priority badge */}
      <div className="md:col-span-2 pl-7 md:pl-0">
        {task.priority === "High" ? (
          <Badge variant="default">High</Badge>
        ) : task.priority === "Low" ? (
          <Badge variant="outline">Low</Badge>
        ) : (
          <Badge variant="subtle">Medium</Badge>
        )}
      </div>

      {/* Status & actions */}
      <div className="md:col-span-2 flex items-center md:justify-end justify-between gap-2 pl-7 md:pl-0">
        {overdue ? (
          <Badge
            variant="subtle"
            className="border-border-strong text-on-surface"
          >
            Overdue
          </Badge>
        ) : task.status === "In Progress" ? (
          <Badge variant="outline" className="text-on-surface">
            In Progress
          </Badge>
        ) : (
          <span
            className={cn(
              "text-label-sm",
              isCompleted ? "text-text-secondary" : "text-on-surface",
            )}
          >
            {task.status}
          </span>
        )}

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => onEdit(task)}
            aria-label={`Edit ${task.title}`}
            title={`Edit ${task.title}`}
            className="p-1 rounded text-text-secondary hover:text-on-surface hover:bg-surface-subtle transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
          >
            <Edit2 className="w-3.5 h-3.5 stroke-[1.75]" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onDelete(task)}
            aria-label={`Delete ${task.title}`}
            title={`Delete ${task.title}`}
            className="p-1 rounded text-text-secondary hover:text-on-surface hover:bg-surface-subtle transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5 stroke-[1.75]" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
