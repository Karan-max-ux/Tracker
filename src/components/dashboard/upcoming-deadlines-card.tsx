import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { UpcomingDeadline } from "@/types";

interface UpcomingDeadlinesCardProps {
  deadlines: UpcomingDeadline[];
}

export function UpcomingDeadlinesCard({
  deadlines,
}: UpcomingDeadlinesCardProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Upcoming Deadlines</CardTitle>
        <span className="text-label-sm text-text-secondary">Next 30 days</span>
      </CardHeader>

      <div className="flex flex-col gap-3">
        {deadlines.map((deadline) => {
          const isUrgent = deadline.priority === "Urgent";

          return (
            <div
              key={deadline.id}
              className={cn(
                "p-3 rounded border flex items-center justify-between gap-3",
                isUrgent
                  ? "bg-surface-subtle border-border-strong"
                  : "bg-surface border-border",
              )}
            >
              <div className="flex flex-col gap-0.5 min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={cn(
                      "text-label-md truncate",
                      isUrgent ? "text-on-surface-subtle" : "text-on-surface",
                    )}
                  >
                    {deadline.courseTitle}
                  </span>
                  <Badge variant={isUrgent ? "default" : "subtle"}>
                    {deadline.priority}
                  </Badge>
                </div>
                <span
                  className={cn(
                    "text-body-sm tabular-nums",
                    isUrgent ? "text-secondary" : "text-text-secondary",
                  )}
                >
                  {deadline.dueDateLabel} · {deadline.daysLeft} days left
                </span>
              </div>
              <span
                className={cn(
                  "text-label-md tabular-nums shrink-0",
                  isUrgent ? "text-on-surface-subtle" : "text-on-surface",
                )}
              >
                {deadline.progress}%
              </span>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
