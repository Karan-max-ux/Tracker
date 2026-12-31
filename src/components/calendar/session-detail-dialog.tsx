"use client";

import { useEffect } from "react";
import Link from "next/link";
import {
  Ban,
  BookOpen,
  Calendar,
  Check,
  CheckSquare,
  Clock,
  Edit2,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { usePreferences } from "@/hooks/use-preferences";
import {
  formatFullDateLabel,
  formatMinutes,
  getDurationMinutes,
} from "@/lib/date";
import type { StudySessionRecord } from "@/types/study-session";

interface SessionDetailDialogProps {
  session: StudySessionRecord;
  courseTitle?: string;
  taskTitle?: string;
  onComplete: (sessionId: string) => void;
  onCancelSession: (sessionId: string) => void;
  onReopen: (sessionId: string) => void;
  onEdit: (session: StudySessionRecord) => void;
  onDelete: (session: StudySessionRecord) => void;
  onClose: () => void;
}

export function SessionDetailDialog({
  session,
  courseTitle,
  taskTitle,
  onComplete,
  onCancelSession,
  onReopen,
  onEdit,
  onDelete,
  onClose,
}: SessionDetailDialogProps) {
  const { preferences } = usePreferences();
  const duration = getDurationMinutes(session.startTime, session.endTime);
  const hasOrphanedCourse = Boolean(session.courseId) && !courseTitle;
  const hasOrphanedTask = Boolean(session.taskId) && !taskTitle;

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="session-detail-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-primary/25"
      />

      <div className="relative z-10 w-full max-w-md bg-surface border border-border rounded-md p-6 flex flex-col gap-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-1.5 min-w-0">
            <div className="flex items-center gap-2">
              {session.status === "Completed" ? (
                <Badge variant="outline" className="text-on-surface">
                  Completed
                </Badge>
              ) : session.status === "Cancelled" ? (
                <Badge variant="subtle" className="border-dashed border-border-strong">
                  Cancelled
                </Badge>
              ) : (
                <Badge variant="default">Scheduled</Badge>
              )}
            </div>
            <h3
              id="session-detail-title"
              className="font-title text-title-md text-on-surface break-words"
            >
              {session.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close session details"
            className="p-1 rounded text-text-secondary hover:text-on-surface hover:bg-surface-subtle transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
          >
            <X className="w-4 h-4 stroke-[1.75]" aria-hidden="true" />
          </button>
        </div>

        <div className="flex flex-col gap-2.5 text-body-sm">
          <div className="flex items-center gap-2.5 text-on-surface">
            <Calendar
              className="w-4 h-4 text-text-secondary shrink-0 stroke-[1.75]"
              aria-hidden="true"
            />
            <span className="tabular-nums">
              {formatFullDateLabel(session.date, preferences.dateFormat)}
            </span>
          </div>

          <div className="flex items-center gap-2.5 text-on-surface">
            <Clock
              className="w-4 h-4 text-text-secondary shrink-0 stroke-[1.75]"
              aria-hidden="true"
            />
            <span className="font-mono text-mono-sm tabular-nums">
              {session.startTime} – {session.endTime}
            </span>
            <span className="text-text-secondary tabular-nums">
              ({formatMinutes(duration)})
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <BookOpen
              className="w-4 h-4 text-text-secondary shrink-0 stroke-[1.75]"
              aria-hidden="true"
            />
            {courseTitle && session.courseId ? (
              <Link
                href={`/courses/${session.courseId}`}
                className="text-on-surface hover:underline truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm"
              >
                {courseTitle}
              </Link>
            ) : hasOrphanedCourse ? (
              <span className="text-text-muted">Course removed</span>
            ) : (
              <span className="text-text-muted">No course</span>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <CheckSquare
              className="w-4 h-4 text-text-secondary shrink-0 stroke-[1.75]"
              aria-hidden="true"
            />
            {taskTitle ? (
              <Link
                href="/tasks"
                className="text-on-surface hover:underline truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm"
              >
                {taskTitle}
              </Link>
            ) : hasOrphanedTask ? (
              <span className="text-text-muted">Task removed</span>
            ) : (
              <span className="text-text-muted">No task</span>
            )}
          </div>
        </div>

        {session.description && (
          <div className="p-3 rounded bg-surface-subtle border border-border text-body-sm text-secondary whitespace-pre-wrap">
            {session.description}
          </div>
        )}

        <div className="flex flex-col gap-2.5 pt-3 border-t border-border">
          <div className="flex flex-wrap items-center gap-2">
            {session.status !== "Completed" ? (
              <Button
                type="button"
                variant="default"
                size="sm"
                onClick={() => onComplete(session.id)}
              >
                <Check className="w-3.5 h-3.5 stroke-[2]" aria-hidden="true" />
                <span>Mark Completed</span>
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onReopen(session.id)}
              >
                <RotateCcw
                  className="w-3.5 h-3.5 stroke-[1.75]"
                  aria-hidden="true"
                />
                <span>Mark Scheduled</span>
              </Button>
            )}

            {session.status !== "Cancelled" ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onCancelSession(session.id)}
              >
                <Ban
                  className="w-3.5 h-3.5 stroke-[1.75]"
                  aria-hidden="true"
                />
                <span>Cancel</span>
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onReopen(session.id)}
              >
                <RotateCcw
                  className="w-3.5 h-3.5 stroke-[1.75]"
                  aria-hidden="true"
                />
                <span>Restore</span>
              </Button>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-border">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onDelete(session)}
            >
              <Trash2
                className="w-3.5 h-3.5 stroke-[1.75]"
                aria-hidden="true"
              />
              <span>Delete</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onEdit(session)}
            >
              <Edit2
                className="w-3.5 h-3.5 stroke-[1.75]"
                aria-hidden="true"
              />
              <span>Edit / Reschedule</span>
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
