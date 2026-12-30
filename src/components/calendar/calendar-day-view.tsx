import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { CalendarDayListSession } from "@/types";

interface CalendarDayViewProps {
  title: string;
  sessions: CalendarDayListSession[];
}

export function CalendarDayView({ title, sessions }: CalendarDayViewProps) {
  return (
    <div className="p-5 flex flex-col gap-3">
      <h3 className="font-title text-title-md text-on-surface">{title}</h3>

      {sessions.length > 0 ? (
        <div className="divide-y divide-border border border-border rounded overflow-hidden">
          {sessions.map((session) => {
            const isCompleted = session.status === "Completed";
            const isLocked = session.status === "Locked";

            return (
              <div
                key={session.id}
                className={cn(
                  "p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-4",
                  isCompleted && "bg-surface-subtle",
                )}
              >
                <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-3 min-w-0">
                  <span
                    className={cn(
                      "text-mono-sm font-mono tabular-nums shrink-0",
                      isCompleted ? "text-secondary" : "text-text-secondary",
                    )}
                  >
                    {session.timeRange}
                  </span>
                  <div className="flex flex-col min-w-0">
                    <span
                      className={cn(
                        "text-label-md truncate",
                        isCompleted
                          ? "text-on-surface-subtle"
                          : "text-on-surface",
                      )}
                    >
                      {session.title}
                    </span>
                    <span className="text-body-sm text-text-secondary truncate">
                      {session.courseTitle}
                    </span>
                  </div>
                </div>

                {isLocked ? (
                  <Badge variant="default" className="self-start sm:self-center">
                    {session.status}
                  </Badge>
                ) : isCompleted ? (
                  <Badge
                    variant="outline"
                    className="text-on-surface self-start sm:self-center"
                  >
                    {session.status}
                  </Badge>
                ) : (
                  <Badge variant="subtle" className="self-start sm:self-center">
                    {session.status}
                  </Badge>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="p-8 rounded border border-border bg-surface-subtle text-center">
          <p className="text-body-sm text-text-secondary">
            No study sessions scheduled for this day.
          </p>
        </div>
      )}
    </div>
  );
}
