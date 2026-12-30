import { Check, Lock } from "lucide-react";
import { cn } from "@/lib/utils";
import type {
  CalendarDayHeader,
  CalendarTimeRow,
  CalendarWeekSlotSession,
} from "@/types";

interface CalendarWeekViewProps {
  days: CalendarDayHeader[];
  rows: CalendarTimeRow[];
}

function SessionCard({ session }: { session: CalendarWeekSlotSession }) {
  const isLocked = session.status === "Locked";
  const isCompleted = session.status === "Completed";
  const isMissed = session.status === "Missed";

  return (
    <div
      className={cn(
        "p-2 rounded border flex flex-col gap-1",
        isLocked
          ? "bg-primary border-primary text-on-primary"
          : isCompleted
            ? "bg-surface-subtle border-border"
            : isMissed
              ? "bg-surface border-dashed border-border-strong"
              : "bg-surface border-border-strong",
      )}
    >
      <div className="flex items-center justify-between gap-1">
        <span
          className={cn(
            "text-label-sm truncate",
            isLocked
              ? "text-on-primary"
              : isCompleted
                ? "text-on-surface-subtle"
                : isMissed
                  ? "text-text-secondary"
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
        {isLocked && (
          <Lock
            className="w-3 h-3 text-on-primary shrink-0 stroke-[2]"
            aria-hidden="true"
          />
        )}
      </div>
      <span
        className={cn(
          "text-label-sm tabular-nums",
          isLocked ? "text-on-primary" : "text-secondary",
        )}
      >
        {session.durationLabel} · {session.status}
      </span>
    </div>
  );
}

export function CalendarWeekView({ days, rows }: CalendarWeekViewProps) {
  return (
    <div className="overflow-x-auto">
      <div className="min-w-[680px]">
        {/* Day Headers */}
        <div className="grid grid-cols-8 border-b border-border bg-surface-subtle text-center">
          <div className="p-3 text-label-sm text-secondary border-r border-border flex items-center justify-center">
            Time
          </div>
          {days.map((day, index) => (
            <div
              key={`${day.dayShort}-${day.dayNumber}`}
              className={cn(
                "p-3",
                index < days.length - 1 && "border-r border-border",
                day.isToday && "bg-primary text-on-primary",
              )}
            >
              <span
                className={cn(
                  "block text-label-sm",
                  day.isToday ? "text-on-primary" : "text-secondary",
                )}
              >
                {day.dayShort}
              </span>
              <span
                className={cn(
                  "text-label-md tabular-nums",
                  day.isToday ? "text-on-primary" : "text-on-surface-subtle",
                )}
              >
                {day.dayNumber}
              </span>
            </div>
          ))}
        </div>

        {/* Time Rows */}
        <div className="divide-y divide-border text-body-sm">
          {rows.map((row) => {
            if (row.unavailableLabel) {
              return (
                <div key={row.time} className="grid grid-cols-8 min-h-[64px]">
                  <div className="p-2 text-mono-sm font-mono text-text-secondary border-r border-border tabular-nums">
                    {row.time}
                  </div>
                  <div className="col-span-7 p-2 bg-surface-subtle flex items-center justify-center text-label-sm text-secondary text-center">
                    {row.unavailableLabel}
                  </div>
                </div>
              );
            }

            return (
              <div key={row.time} className="grid grid-cols-8 min-h-[84px]">
                <div className="p-2 text-mono-sm font-mono text-text-secondary border-r border-border tabular-nums">
                  {row.time}
                </div>
                {days.map((day, dayIndex) => {
                  const session = row.sessions.find(
                    (item) => item.dayIndex === dayIndex,
                  );

                  return (
                    <div
                      key={`${row.time}-${dayIndex}`}
                      className={cn(
                        "p-1.5",
                        dayIndex < days.length - 1 && "border-r border-border",
                        day.isToday && "bg-surface-subtle/50",
                      )}
                    >
                      {session && <SessionCard session={session} />}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
