import { Check, Lock } from "lucide-react";
import { getCommitmentSegmentsForDate } from "@/lib/availability-service";
import {
  formatCompactDuration,
  formatShortWeekday,
  getDurationMinutes,
  parseLocalDate,
} from "@/lib/date";
import { cn } from "@/lib/utils";
import type { CommitmentRecord } from "@/types/availability";
import type { StudySessionRecord } from "@/types/study-session";

interface CalendarWeekViewProps {
  weekDates: string[];
  selectedDate: string;
  todayDate: string;
  sessions: StudySessionRecord[];
  commitments: CommitmentRecord[];
  resolveCourseTitle: (courseId: string) => string | undefined;
  onSelectDate: (date: string) => void;
  onSelectSession: (session: StudySessionRecord) => void;
  onEmptySlotClick: (date: string, hour: string) => void;
}

const BASELINE_HOURS = ["08", "09", "10", "12", "14", "16", "19"];

function getDisplayedHours(
  sessions: StudySessionRecord[],
  weekDates: string[],
  commitments: CommitmentRecord[],
): string[] {
  const hours = new Set<string>(BASELINE_HOURS);
  for (const session of sessions) {
    hours.add(session.startTime.slice(0, 2));
  }
  for (const date of weekDates) {
    for (const seg of getCommitmentSegmentsForDate(commitments, date)) {
      hours.add(seg.startTime.slice(0, 2));
    }
  }
  return Array.from(hours).sort((a, b) => a.localeCompare(b));
}

function SessionCard({
  session,
  courseLabel,
  onClick,
}: {
  session: StudySessionRecord;
  courseLabel: string;
  onClick: () => void;
}) {
  const isCompleted = session.status === "Completed";
  const isCancelled = session.status === "Cancelled";
  const duration = getDurationMinutes(session.startTime, session.endTime);

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "w-full text-left p-2 rounded border flex flex-col gap-0.5 transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer",
        isCompleted
          ? "bg-surface-subtle border-border hover:border-border-strong"
          : isCancelled
            ? "bg-surface border-dashed border-border-strong hover:bg-surface-subtle/50"
            : "bg-surface border-border-strong hover:bg-surface-subtle/50",
      )}
    >
      <div className="flex items-center justify-between gap-1">
        <span
          className={cn(
            "text-label-sm truncate",
            isCancelled
              ? "text-text-secondary line-through"
              : isCompleted
                ? "text-on-surface-subtle"
                : "text-on-surface",
          )}
        >
          {session.title}
        </span>
        {isCompleted && (
          <Check
            className="w-3 h-3 text-on-surface-subtle shrink-0 stroke-[2]"
            aria-hidden="true"
          />
        )}
      </div>
      <span className="text-label-sm text-secondary truncate">
        {courseLabel}
      </span>
      <span className="text-label-sm text-text-secondary tabular-nums">
        {session.startTime} · {formatCompactDuration(duration)} ·{" "}
        {session.status}
      </span>
    </button>
  );
}

export function CalendarWeekView({
  weekDates,
  selectedDate,
  todayDate,
  sessions,
  commitments,
  resolveCourseTitle,
  onSelectDate,
  onSelectSession,
  onEmptySlotClick,
}: CalendarWeekViewProps) {
  const hours = getDisplayedHours(sessions, weekDates, commitments);

  return (
    <div className="overflow-x-auto">
      <div className="min-w-[700px]">
        {/* Day Headers */}
        <div className="grid grid-cols-8 border-b border-border bg-surface-subtle text-center">
          <div className="p-3 text-label-sm text-secondary border-r border-border flex items-center justify-center">
            Time
          </div>
          {weekDates.map((date, index) => {
            const isToday = Boolean(todayDate) && date === todayDate;
            const isSelected = date === selectedDate;
            const dayNumber = parseLocalDate(date).getDate();

            return (
              <button
                key={date}
                type="button"
                onClick={() => onSelectDate(date)}
                aria-pressed={isSelected}
                aria-label={`Select ${date}`}
                className={cn(
                  "p-3 transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary cursor-pointer",
                  index < weekDates.length - 1 && "border-r border-border",
                  isToday
                    ? "bg-primary text-on-primary"
                    : isSelected
                      ? "bg-surface text-on-surface font-medium"
                      : "hover:bg-surface/70",
                )}
              >
                <span
                  className={cn(
                    "block text-label-sm",
                    isToday ? "text-on-primary" : "text-secondary",
                  )}
                >
                  {formatShortWeekday(date)}
                </span>
                <span
                  className={cn(
                    "text-label-md tabular-nums",
                    isToday ? "text-on-primary" : "text-on-surface-subtle",
                  )}
                >
                  {dayNumber}
                </span>
              </button>
            );
          })}
        </div>

        {/* Time Rows */}
        <div className="divide-y divide-border text-body-sm">
          {hours.map((hour) => (
            <div key={hour} className="grid grid-cols-8 min-h-[84px]">
              <div className="p-2 text-mono-sm font-mono text-text-secondary border-r border-border tabular-nums">
                {hour}:00
              </div>
              {weekDates.map((date, dayIndex) => {
                const isToday = Boolean(todayDate) && date === todayDate;
                const cellSessions = sessions.filter(
                  (item) =>
                    item.date === date && item.startTime.slice(0, 2) === hour,
                );
                const cellCommitmentSegments = getCommitmentSegmentsForDate(
                  commitments,
                  date,
                ).filter((seg) => seg.startTime.slice(0, 2) === hour);

                return (
                  <div
                    key={`${hour}-${date}`}
                    className={cn(
                      "p-1.5 flex flex-col gap-1.5 group",
                      dayIndex < weekDates.length - 1 &&
                        "border-r border-border",
                      isToday && "bg-surface-subtle/50",
                    )}
                  >
                    {cellCommitmentSegments.map((seg) => (
                      <div
                        key={`c-${seg.commitment.id}-${date}-${seg.startTime}`}
                        data-commitment="true"
                        className="w-full p-2 rounded border border-dashed border-border-strong bg-surface-muted/50 flex flex-col gap-0.5"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-label-sm text-secondary truncate">
                            {seg.commitment.title}
                          </span>
                          <Lock
                            className="w-3 h-3 text-text-muted shrink-0 stroke-[1.75]"
                            aria-hidden="true"
                          />
                        </div>
                        <span className="text-label-sm text-text-secondary tabular-nums truncate">
                          {seg.startTime}–{seg.endTime} ·{" "}
                          {seg.commitment.category}
                          {seg.isOvernightStart
                            ? " (cont.)"
                            : seg.isOvernightContinuation
                              ? " (prev)"
                              : ""}
                        </span>
                      </div>
                    ))}

                    {cellSessions.map((session) => {
                      const courseTitle = session.courseId
                        ? resolveCourseTitle(session.courseId)
                        : undefined;
                      const courseLabel = courseTitle
                        ? courseTitle
                        : session.courseId
                          ? "Course removed"
                          : "No course";

                      return (
                        <SessionCard
                          key={session.id}
                          session={session}
                          courseLabel={courseLabel}
                          onClick={() => onSelectSession(session)}
                        />
                      );
                    })}

                    <button
                      type="button"
                      onClick={() => onEmptySlotClick(date, `${hour}:00`)}
                      aria-label={`Schedule session on ${date} at ${hour}:00`}
                      className="flex-1 min-h-[20px] rounded text-label-sm text-text-muted opacity-0 hover:opacity-100 focus-visible:opacity-100 hover:bg-surface-subtle transition-opacity duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
                    >
                      + Add
                    </button>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
