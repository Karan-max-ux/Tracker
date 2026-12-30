import { Check, Edit2, Lock, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatCompactDuration, getDurationMinutes } from "@/lib/date";
import { cn } from "@/lib/utils";
import type { CommitmentDateSegment } from "@/types/availability";
import type { StudySessionRecord } from "@/types/study-session";

interface CalendarDayViewProps {
  title: string;
  sessions: StudySessionRecord[];
  commitmentSegments: CommitmentDateSegment[];
  resolveCourseTitle: (courseId: string) => string | undefined;
  resolveTaskTitle: (taskId: string) => string | undefined;
  onSelectSession: (session: StudySessionRecord) => void;
  onCompleteSession: (sessionId: string) => void;
  onEditSession: (session: StudySessionRecord) => void;
  onDeleteSession: (session: StudySessionRecord) => void;
  onAddSession: () => void;
}

export function CalendarDayView({
  title,
  sessions,
  commitmentSegments,
  resolveCourseTitle,
  resolveTaskTitle,
  onSelectSession,
  onCompleteSession,
  onEditSession,
  onDeleteSession,
  onAddSession,
}: CalendarDayViewProps) {
  return (
    <div className="p-5 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-title text-title-md text-on-surface">{title}</h3>
        <span className="text-label-sm text-text-secondary tabular-nums">
          {sessions.length} {sessions.length === 1 ? "session" : "sessions"}
        </span>
      </div>

      {sessions.length > 0 ? (
        <div className="divide-y divide-border border border-border rounded overflow-hidden">
          {sessions.map((session) => {
            const isCompleted = session.status === "Completed";
            const isCancelled = session.status === "Cancelled";
            const courseTitle = session.courseId
              ? resolveCourseTitle(session.courseId)
              : undefined;
            const taskTitle = session.taskId
              ? resolveTaskTitle(session.taskId)
              : undefined;
            const duration = getDurationMinutes(
              session.startTime,
              session.endTime,
            );

            const courseLabel = courseTitle
              ? courseTitle
              : session.courseId
                ? "Course removed"
                : null;
            const taskLabel = taskTitle
              ? `Task: ${taskTitle}`
              : session.taskId
                ? "Task removed"
                : null;

            return (
              <div
                key={session.id}
                className={cn(
                  "p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors duration-[120ms]",
                  isCompleted
                    ? "bg-surface-subtle"
                    : "hover:bg-surface-subtle/50",
                )}
              >
                <button
                  type="button"
                  onClick={() => onSelectSession(session)}
                  className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-3 min-w-0 flex-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm cursor-pointer"
                >
                  <span
                    className={cn(
                      "text-mono-sm font-mono tabular-nums shrink-0",
                      isCancelled
                        ? "text-text-muted line-through"
                        : isCompleted
                          ? "text-secondary"
                          : "text-text-secondary",
                    )}
                  >
                    {session.startTime} – {session.endTime}
                  </span>
                  <div className="flex flex-col min-w-0">
                    <span
                      className={cn(
                        "text-label-md truncate",
                        isCancelled
                          ? "text-text-secondary line-through"
                          : isCompleted
                            ? "text-on-surface-subtle"
                            : "text-on-surface",
                      )}
                    >
                      {session.title}
                    </span>
                    <span className="text-body-sm text-text-secondary truncate">
                      {[
                        courseLabel ?? "No course",
                        formatCompactDuration(duration),
                        taskLabel,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </div>
                </button>

                <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
                  {isCompleted ? (
                    <Badge variant="outline" className="text-on-surface">
                      Completed
                    </Badge>
                  ) : isCancelled ? (
                    <Badge
                      variant="subtle"
                      className="border-dashed border-border-strong"
                    >
                      Cancelled
                    </Badge>
                  ) : (
                    <Badge variant="default">Scheduled</Badge>
                  )}

                  {!isCompleted && !isCancelled && (
                    <button
                      type="button"
                      onClick={() => onCompleteSession(session.id)}
                      aria-label={`Mark ${session.title} as completed`}
                      title="Mark completed"
                      className="p-1 rounded text-text-secondary hover:text-on-surface hover:bg-surface-subtle transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
                    >
                      <Check
                        className="w-3.5 h-3.5 stroke-[2]"
                        aria-hidden="true"
                      />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onEditSession(session)}
                    aria-label={`Edit ${session.title}`}
                    title="Edit session"
                    className="p-1 rounded text-text-secondary hover:text-on-surface hover:bg-surface-subtle transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
                  >
                    <Edit2
                      className="w-3.5 h-3.5 stroke-[1.75]"
                      aria-hidden="true"
                    />
                  </button>

                  <button
                    type="button"
                    onClick={() => onDeleteSession(session)}
                    aria-label={`Delete ${session.title}`}
                    title="Delete session"
                    className="p-1 rounded text-text-secondary hover:text-on-surface hover:bg-surface-subtle transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
                  >
                    <Trash2
                      className="w-3.5 h-3.5 stroke-[1.75]"
                      aria-hidden="true"
                    />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="p-8 rounded border border-border bg-surface-subtle text-center flex flex-col items-center gap-3">
          <p className="text-body-sm text-text-secondary">
            No study sessions scheduled for this day.
          </p>
          <Button type="button" variant="outline" size="sm" onClick={onAddSession}>
            <Plus className="w-3.5 h-3.5 stroke-[1.75]" aria-hidden="true" />
            <span>Add Session</span>
          </Button>
        </div>
      )}

      {commitmentSegments.length > 0 && (
        <div className="pt-3 border-t border-border flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-label-sm text-text-secondary">
              Blocked Commitments (not counted as study time)
            </span>
            <span className="text-label-sm text-text-secondary tabular-nums">
              {commitmentSegments.length}
            </span>
          </div>
          <div className="flex flex-col gap-2">
            {commitmentSegments.map((seg) => (
              <div
                key={`${seg.commitment.id}-${seg.startTime}`}
                data-commitment="true"
                className="p-3 rounded border border-dashed border-border-strong bg-surface-muted/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Lock
                    className="w-3.5 h-3.5 text-text-secondary shrink-0 stroke-[1.75]"
                    aria-hidden="true"
                  />
                  <span className="font-mono text-mono-sm text-secondary tabular-nums shrink-0">
                    {seg.startTime} – {seg.endTime}
                  </span>
                  <span className="text-label-md text-secondary truncate">
                    {seg.commitment.title}
                    {seg.isOvernightStart
                      ? " (continues next day)"
                      : seg.isOvernightContinuation
                        ? " (from previous day)"
                        : ""}
                  </span>
                </div>
                <Badge variant="subtle" className="self-start sm:self-center shrink-0">
                  {seg.commitment.category}
                </Badge>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
