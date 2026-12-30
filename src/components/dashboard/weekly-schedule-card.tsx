"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { formatMinutes } from "@/lib/date";
import { cn } from "@/lib/utils";
import type { ScheduleDay, ScheduleSession } from "@/types";

interface WeeklyScheduleCardProps {
  rangeLabel: string;
  days: ScheduleDay[];
  sessions: ScheduleSession[];
  initialSelectedDate: string;
}

export function WeeklyScheduleCard({
  rangeLabel,
  days,
  sessions,
  initialSelectedDate,
}: WeeklyScheduleCardProps) {
  const [selectedDate, setSelectedDate] = useState(initialSelectedDate);

  const visibleSessions = sessions.filter(
    (session) => session.date === selectedDate,
  );

  return (
    <Card className="lg:col-span-5">
      <CardHeader className="items-start">
        <div className="flex flex-col">
          <CardTitle>Weekly Schedule</CardTitle>
          <span className="text-body-sm text-text-secondary">{rangeLabel}</span>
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
        {days.map((day) => {
          const isSelected = day.date === selectedDate;
          return (
            <button
              key={day.date}
              type="button"
              onClick={() => setSelectedDate(day.date)}
              aria-pressed={isSelected}
              aria-label={`${day.dayLetter} ${day.dayNumber}`}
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
                {day.dayLetter}
              </span>
              <span
                className={cn(
                  "text-label-md tabular-nums",
                  isSelected ? "text-on-primary" : "text-on-surface",
                )}
              >
                {day.dayNumber}
              </span>
              <span
                aria-hidden="true"
                className={cn(
                  "w-1 h-1 rounded-full",
                  !day.hasSessions
                    ? "bg-transparent"
                    : isSelected
                      ? "bg-on-primary"
                      : day.isPast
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
          visibleSessions.map((session) => (
            <div
              key={session.id}
              className={cn(
                "flex items-center justify-between gap-3 p-2.5 rounded border",
                session.highlighted
                  ? "bg-surface-subtle border-border"
                  : "bg-surface border-border",
              )}
            >
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className={cn(
                    "text-mono-sm font-mono tabular-nums shrink-0",
                    session.highlighted
                      ? "text-secondary"
                      : "text-text-secondary",
                  )}
                >
                  {session.startTime}
                </span>
                <div className="flex flex-col min-w-0">
                  <span
                    className={cn(
                      "text-label-md truncate",
                      session.highlighted
                        ? "text-on-surface-subtle"
                        : "text-on-surface",
                    )}
                  >
                    {session.title}
                  </span>
                  <span
                    className={cn(
                      "text-body-sm truncate",
                      session.highlighted
                        ? "text-secondary"
                        : "text-text-secondary",
                    )}
                  >
                    {session.courseTitle}
                  </span>
                </div>
              </div>
              <span
                className={cn(
                  "text-label-sm tabular-nums shrink-0",
                  session.highlighted
                    ? "text-secondary"
                    : "text-text-secondary",
                )}
              >
                {formatMinutes(session.durationMinutes)}
              </span>
            </div>
          ))
        ) : (
          <div className="p-4 rounded bg-surface-subtle border border-border text-center">
            <p className="text-body-sm text-text-secondary">
              No study sessions scheduled for this day.
            </p>
          </div>
        )}
      </div>
    </Card>
  );
}
