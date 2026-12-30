import Link from "next/link";
import { MoreHorizontal } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import type { TaskListItem } from "@/types";

interface TaskRowProps {
  task: TaskListItem;
}

export function TaskRow({ task }: TaskRowProps) {
  const isOverdue = task.status === "Overdue";
  const isCompleted = task.completed;
  const isScheduled = task.status === "Scheduled";

  return (
    <div className="px-5 py-3.5 grid grid-cols-1 md:grid-cols-12 gap-2 md:gap-4 items-center hover:bg-surface-subtle/50 transition-colors duration-[120ms]">
      {/* Task + Course */}
      <div className="md:col-span-5 flex items-start gap-3 min-w-0">
        <Checkbox
          checked={isCompleted}
          readOnly
          className="mt-0.5"
          aria-label={`${task.title} (${isCompleted ? "completed" : "incomplete"})`}
        />
        <div className="flex flex-col min-w-0">
          <span
            className={cn(
              "text-body-md truncate",
              isCompleted ? "text-text-secondary line-through" : "text-on-surface",
            )}
          >
            {task.title}
          </span>
          <Link
            href={`/courses/${task.courseId}`}
            className="text-body-sm text-text-secondary hover:text-on-surface hover:underline truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm"
          >
            {task.courseTitle}
          </Link>
        </div>
      </div>

      {/* Scheduled date */}
      <div
        className={cn(
          "md:col-span-2 text-body-sm tabular-nums pl-7 md:pl-0",
          isOverdue
            ? "text-on-surface font-medium"
            : isCompleted || task.status === "Upcoming"
              ? "text-text-secondary"
              : "text-on-surface",
        )}
      >
        {task.scheduledDateLabel}
      </div>

      {/* Duration */}
      <div className="md:col-span-1 text-body-sm text-text-secondary tabular-nums pl-7 md:pl-0">
        {task.durationLabel}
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
        {isOverdue ? (
          <Badge
            variant="subtle"
            className="border-border-strong text-on-surface"
          >
            Overdue
          </Badge>
        ) : (
          <span
            className={cn(
              "text-label-sm",
              isScheduled ? "text-on-surface" : "text-text-secondary",
            )}
          >
            {task.status}
          </span>
        )}
        <button
          type="button"
          aria-label={`Actions for ${task.title}`}
          className="p-1 rounded text-text-secondary hover:text-on-surface hover:bg-surface-subtle transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
        >
          <MoreHorizontal className="w-4 h-4 stroke-[1.75]" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
