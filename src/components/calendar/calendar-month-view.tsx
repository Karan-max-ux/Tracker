import { Lock, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getCommitmentSegmentsForDate } from "@/lib/availability-service";
import {
  formatFullDateLabel,
  isSameLocalMonth,
  parseLocalDate,
} from "@/lib/date";
import { cn } from "@/lib/utils";
import type { CommitmentRecord } from "@/types/availability";
import type { DateFormatPreference, WeekStartDay } from "@/types/preferences";
import type { StudySessionRecord } from "@/types/study-session";

interface CalendarMonthViewProps {
  gridDates: string[];
  anchorDate: string;
  selectedDate: string;
  todayDate: string;
  weekStartDay?: WeekStartDay;
  dateFormat?: DateFormatPreference;
  sessions: StudySessionRecord[];
  commitments: CommitmentRecord[];
  resolveCourseTitle: (courseId: string) => string | undefined;
  onSelectDate: (date: string) => void;
  onSelectSession: (session: StudySessionRecord) => void;
  onAddSessionForDate: (date: string) => void;
}

const WEEKDAY_LABELS_MON = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const WEEKDAY_LABELS_SUN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function CalendarMonthView({
  gridDates,
  anchorDate,
  selectedDate,
  todayDate,
  weekStartDay = "mon",
  dateFormat = "mmm",
  sessions,
  commitments,
  resolveCourseTitle,
  onSelectDate,
  onSelectSession,
  onAddSessionForDate,
}: CalendarMonthViewProps) {
  const weekdayLabels =
    weekStartDay === "sun" ? WEEKDAY_LABELS_SUN : WEEKDAY_LABELS_MON;
  const selectedDaySessions = sessions.filter(
    (session) => session.date === selectedDate,
  );
  const selectedDayCommitmentSegments = getCommitmentSegmentsForDate(
    commitments,
    selectedDate,
  );

  return (
    <div className="p-5 flex flex-col gap-5">
      <div className="overflow-x-auto">
        <div className="min-w-[560px] flex flex-col gap-3">
          <div className="grid grid-cols-7 gap-2 text-center text-label-sm text-text-secondary pb-2 border-b border-border">
            {weekdayLabels.map((day) => (
              <span key={day}>{day}</span>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-2 text-label-sm">
            {gridDates.map((date) => {
              const inMonth = isSameLocalMonth(date, anchorDate);
              const isToday = Boolean(todayDate) && date === todayDate;
              const isSelected = date === selectedDate;
              const dayNumber = parseLocalDate(date).getDate();
              const daySessions = sessions.filter(
                (session) => session.date === date,
              );
              const dayCommitmentSegments = getCommitmentSegmentsForDate(
                commitments,
                date,
              );
              const overflowCount = Math.max(0, daySessions.length - 2);

              return (
                <button
                  key={date}
                  type="button"
                  onClick={() => onSelectDate(date)}
                  aria-pressed={isSelected}
                  aria-label={`${date}, ${daySessions.length} ${daySessions.length === 1 ? "session" : "sessions"}`}
                  className={cn(
                    "min-h-[84px] p-2 rounded border text-left flex flex-col gap-1 transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer",
                    isSelected
                      ? "border-primary bg-surface-subtle"
                      : isToday
                        ? "border-border-strong bg-surface-subtle/60"
                        : inMonth
                          ? "border-border bg-surface hover:border-border-strong"
                          : "border-border bg-surface/60 text-text-muted hover:border-border-strong",
                  )}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={cn(
                        "tabular-nums text-label-sm",
                        isToday
                          ? "px-1.5 py-0.5 rounded-sm bg-primary text-on-primary"
                          : inMonth
                            ? "text-on-surface"
                            : "text-text-muted",
                      )}
                    >
                      {dayNumber}
                    </span>
                    {daySessions.length > 0 && (
                      <span className="text-label-sm text-text-secondary tabular-nums">
                        {daySessions.length}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-col gap-0.5 min-w-0">
                    {daySessions.slice(0, 2).map((session) => (
                      <span
                        key={session.id}
                        className={cn(
                          "px-1.5 py-0.5 rounded-sm text-[11px] leading-tight truncate",
                          session.status === "Completed"
                            ? "bg-surface-muted text-secondary"
                            : session.status === "Cancelled"
                              ? "border border-dashed border-border-strong text-text-muted line-through"
                              : "bg-surface border border-border-strong text-on-surface",
                        )}
                      >
                        {session.startTime} {session.title}
                      </span>
                    ))}
                    {overflowCount > 0 && (
                      <span className="text-[11px] text-text-secondary tabular-nums">
                        +{overflowCount} more
                      </span>
                    )}
                    {dayCommitmentSegments.length > 0 && (
                      <span className="text-[11px] text-text-muted tabular-nums">
                        {dayCommitmentSegments.length} blocked
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Selected Date Agenda */}
      <div className="pt-4 border-t border-border flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-title text-title-md text-on-surface">
            {formatFullDateLabel(selectedDate, dateFormat)}
          </h3>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onAddSessionForDate(selectedDate)}
          >
            <Plus className="w-3.5 h-3.5 stroke-[1.75]" aria-hidden="true" />
            <span>Add Session</span>
          </Button>
        </div>

        {selectedDaySessions.length > 0 ? (
          <div className="divide-y divide-border border border-border rounded overflow-hidden">
            {selectedDaySessions.map((session) => {
              const courseTitle = session.courseId
                ? resolveCourseTitle(session.courseId)
                : undefined;
              const courseLabel = courseTitle
                ? courseTitle
                : session.courseId
                  ? "Course removed"
                  : "No course";

              return (
                <button
                  key={session.id}
                  type="button"
                  onClick={() => onSelectSession(session)}
                  className="w-full p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-left hover:bg-surface-subtle/50 transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary cursor-pointer"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-3 min-w-0">
                    <span className="font-mono text-mono-sm text-text-secondary tabular-nums shrink-0">
                      {session.startTime} – {session.endTime}
                    </span>
                    <span
                      className={cn(
                        "text-label-md truncate",
                        session.status === "Cancelled"
                          ? "text-text-secondary line-through"
                          : "text-on-surface",
                      )}
                    >
                      {session.title}
                    </span>
                    <span className="text-body-sm text-text-secondary truncate">
                      {courseLabel}
                    </span>
                  </div>
                  <Badge
                    variant={
                      session.status === "Completed"
                        ? "outline"
                        : session.status === "Cancelled"
                          ? "subtle"
                          : "default"
                    }
                    className="self-start sm:self-center shrink-0"
                  >
                    {session.status}
                  </Badge>
                </button>
              );
            })}
          </div>
        ) : (
          <p className="text-body-sm text-text-secondary">
            No study sessions scheduled for this day.
          </p>
        )}

        {selectedDayCommitmentSegments.length > 0 && (
          <div className="flex flex-col gap-2 pt-2">
            <span className="text-label-sm text-text-secondary">
              Blocked Commitments (not counted as study time)
            </span>
            {selectedDayCommitmentSegments.map((seg) => (
              <div
                key={`${seg.commitment.id}-${seg.startTime}`}
                data-commitment="true"
                className="p-2.5 rounded border border-dashed border-border-strong bg-surface-muted/50 flex items-center justify-between gap-2 text-body-sm"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Lock
                    className="w-3.5 h-3.5 text-text-secondary shrink-0 stroke-[1.75]"
                    aria-hidden="true"
                  />
                  <span className="font-mono text-mono-sm text-secondary tabular-nums shrink-0">
                    {seg.startTime} – {seg.endTime}
                  </span>
                  <span className="text-label-sm text-secondary truncate">
                    {seg.commitment.title}
                    {seg.isOvernightStart
                      ? " (continues next day)"
                      : seg.isOvernightContinuation
                        ? " (from previous day)"
                        : ""}
                  </span>
                </div>
                <Badge variant="subtle" className="shrink-0">
                  {seg.commitment.category}
                </Badge>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
