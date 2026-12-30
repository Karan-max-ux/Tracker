"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import {
  formatMinutes,
  formatShortDateBadge,
  formatShortWeekday,
  getDurationMinutes,
  parseLocalDate,
} from "@/lib/date";
import { getSessionsForDate } from "@/lib/study-session-service";
import { cn } from "@/lib/utils";
import type { StudySessionRecord } from "@/types/study-session";

interface WeeklyScheduleCardProps {
  rangeLabel: string;
  weekDates: string[];
  todayDate: string;
  sessions: StudySessionRecord[];
  upcomingSessions: StudySessionRecord[];
  resolveCourseTitle: (courseId: string) => string | undefined;
}

export function WeeklyScheduleCard({
  rangeLabel,
  weekDates,
  todayDate,
  sessions,
  upcomingSessions,
  resolveCourseTitle,
}: WeeklyScheduleCardProps) {
  const [selectedDateOverride, setSelectedDateOverride] = useState<
    string | null
  >(null);

  const selectedDate =
    selectedDateOverride && weekDates.includes(selectedDateOverride)
      ? selectedDateOverride
      : todayDate;

  const visibleSessions = selectedDate
    ? getSessionsForDate(sessions, selectedDate)
    : [];

  return (
    <Card className="lg:col-span-5">
      <CardHeader className="items-start">
        <div className="flex flex-col">
          <CardTitle>Weekly Schedule</CardTitle>
          <span className="text-body-sm text-text-secondary">
            {rangeLabel || "Loading week..."}
          </span>
        </div>
        <Link
          href="/calendar"
          className="text-label-md text-text-secondary hover:text-on-surface inline-flex items-center gap-1 transition-colors duration-[120ms] ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm shrink-0"
        >
          <span>View Calendar</span>
          <ArrowRight className="w-3.5 h-3.5 stroke-[1.75]" aria-hidden="true" />
        </Link>
      </CardHeader>

      {/* 7-Day Selector */}
      <div
        role="group"
        aria-label="Select day of week"
        className="grid grid-cols-7 gap-1.5 text-center"
      >
        {weekDates.map((date) => {
          const isSelected = date === selectedDate;
          const isPast = Boolean(todayDate) && date < todayDate;
          const daySessions = sessions.filter(
            (item) => item.date === date && item.status !== "Cancelled",
          );
          const hasSessions = daySessions.length > 0;
          const dayLetter = formatShortWeekday(date).slice(0, 1);
          const dayNumber = parseLocalDate(date).getDate();

          return (
            <button
              key={date}
              type="button"
              onClick={() => setSelectedDateOverride(date)}
              aria-pressed={isSelected}
              aria-label={`${formatShortWeekday(date)} ${dayNumber}`}
              className={cn(
                "flex flex-col items-center gap-1 py-2 rounded transition-colors duration-[120ms] ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer",
                isSelected
                  ? "bg-primary text-on-primary"
                  : "border border-transparent hover:bg-surface-subtle text-on-surface",
              )}
            >
              <span
                className={cn(
                  "text-label-sm",
                  isSelected ? "text-on-primary" : "text-text-secondary",
                )}
              >
                {dayLetter}
              </span>
              <span
                className={cn(
                  "text-label-md tabular-nums",
                  isSelected ? "text-on-primary" : "text-on-surface",
                )}
              >
                {dayNumber}
              </span>
              <span
                aria-hidden="true"
                className={cn(
                  "w-1 h-1 rounded-full",
                  !hasSessions
                    ? "bg-transparent"
                    : isSelected
                      ? "bg-on-primary"
                      : isPast
                        ? "bg-text-secondary"
                        : "bg-border-strong",
                )}
              />
            </button>
          );
        })}
      </div>

      {/* Sessions for Selected Day */}
      <div className="flex flex-col gap-2.5 pt-2 border-t border-border">
        {visibleSessions.length > 0 ? (
          visibleSessions.map((session, index) => {
            const isCompleted = session.status === "Completed";
            const isCancelled = session.status === "Cancelled";
            const isNextScheduled =
              index ===
              visibleSessions.findIndex((item) => item.status === "Scheduled");
            const courseTitle = session.courseId
              ? resolveCourseTitle(session.courseId)
              : undefined;
            const courseLabel = courseTitle
              ? courseTitle
              : session.courseId
                ? "Course removed"
                : "No course";
            const duration = getDurationMinutes(
              session.startTime,
              session.endTime,
            );

            return (
              <div
                key={session.id}
                className={cn(
                  "flex items-center justify-between gap-3 p-2.5 rounded border",
                  isNextScheduled
                    ? "bg-surface-subtle border-border"
                    : isCancelled
                      ? "bg-surface border-dashed border-border-strong"
                      : "bg-surface border-border",
                )}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={cn(
                      "text-mono-sm font-mono tabular-nums shrink-0",
                      isCancelled
                        ? "text-text-muted line-through"
                        : isNextScheduled
                          ? "text-secondary"
                          : "text-text-secondary",
                    )}
                  >
                    {session.startTime}
                  </span>
                  <div className="flex flex-col min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={cn(
                          "text-label-md truncate",
                          isCancelled
                            ? "text-text-secondary line-through"
                            : isNextScheduled
                              ? "text-on-surface-subtle"
                              : "text-on-surface",
                        )}
                      >
                        {session.title}
                      </span>
                      {isCompleted && (
                        <Check
                          className="w-3 h-3 text-text-secondary shrink-0 stroke-[2]"
                          aria-label="Completed"
                        />
                      )}
                    </div>
                    <span
                      className={cn(
                        "text-body-sm truncate",
                        isNextScheduled
                          ? "text-secondary"
                          : "text-text-secondary",
                      )}
                    >
                      {courseLabel}
                    </span>
                  </div>
                </div>
                <span
                  className={cn(
                    "text-label-sm tabular-nums shrink-0",
                    isCancelled
                      ? "text-text-muted"
                      : isNextScheduled
                        ? "text-secondary"
                        : "text-text-secondary",
                  )}
                >
                  {isCancelled ? "Cancelled" : formatMinutes(duration)}
                </span>
              </div>
            );
          })
        ) : (
          <div className="p-4 rounded bg-surface-subtle border border-border text-center">
            <p className="text-body-sm text-text-secondary">
              No study sessions scheduled for this day.
            </p>
          </div>
        )}
      </div>

      {/* Upcoming Scheduled Preview */}
      {upcomingSessions.length > 0 && (
        <div className="flex flex-col gap-2 pt-3 border-t border-border">
          <span className="text-label-sm text-text-secondary">
            Upcoming Scheduled
          </span>
          {upcomingSessions.slice(0, 2).map((session) => {
            const courseTitle = session.courseId
              ? resolveCourseTitle(session.courseId)
              : undefined;
            const courseLabel = courseTitle
              ? courseTitle
              : session.courseId
                ? "Course removed"
                : "No course";

            return (
              <div
                key={`upcoming-${session.id}`}
                className="flex items-center justify-between gap-2 text-body-sm"
              >
                <div className="flex flex-col min-w-0">
                  <span className="text-label-sm text-on-surface truncate">
                    {session.title}
                  </span>
                  <span className="text-text-secondary truncate">
                    {courseLabel}
                  </span>
                </div>
                <span className="text-label-sm text-text-secondary tabular-nums shrink-0">
                  {formatShortDateBadge(session.date)} · {session.startTime}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
