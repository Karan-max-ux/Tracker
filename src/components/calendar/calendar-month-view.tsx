import { cn } from "@/lib/utils";
import type { CalendarMonthCell } from "@/types";

interface CalendarMonthViewProps {
  cells: CalendarMonthCell[];
}

const WEEKDAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function CalendarMonthView({ cells }: CalendarMonthViewProps) {
  return (
    <div className="p-5 flex flex-col gap-3 overflow-x-auto">
      <div className="min-w-[560px] flex flex-col gap-3">
        <div className="grid grid-cols-7 gap-2 text-center text-label-sm text-text-secondary pb-2 border-b border-border">
          {WEEKDAY_LABELS.map((day) => (
            <span key={day}>{day}</span>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-2 text-label-sm">
          {cells.map((cell) => (
            <div
              key={cell.dayNumber}
              className={cn(
                "h-20 p-2 rounded border tabular-nums",
                cell.isToday
                  ? "border-primary bg-surface-subtle text-on-surface-subtle font-medium"
                  : cell.isMuted
                    ? "border-border bg-surface text-text-secondary"
                    : "border-border bg-surface text-on-surface",
              )}
            >
              {cell.dayNumber}
              {cell.sessionCount > 0 && (
                <span>
                  {" "}
                  · {cell.sessionCount}{" "}
                  {cell.sessionCount === 1 ? "session" : "sessions"}
                </span>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
