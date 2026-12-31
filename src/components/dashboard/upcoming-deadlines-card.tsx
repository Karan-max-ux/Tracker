import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { UpcomingDeadline } from "@/types";

interface UpcomingDeadlinesCardProps {
  deadlines: UpcomingDeadline[];
}

function formatDaysLeftLabel(daysLeft: number): string {
  if (daysLeft === 0) return "Due today";
  if (daysLeft === 1) return "1 day left";
  return `${daysLeft} days left`;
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

      {deadlines.length > 0 ? (
        <div className="flex flex-col gap-3">
          {deadlines.map((deadline) => {
            const isUrgent = deadline.priority === "Urgent";

            return (
              <Link
                key={deadline.id}
                href={`/courses/${deadline.courseId}`}
                className={cn(
                  "p-3 rounded border flex items-center justify-between gap-3 transition-colors duration-[120ms] hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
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
                    {deadline.dueDateLabel} ·{" "}
                    {formatDaysLeftLabel(deadline.daysLeft)}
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
              </Link>
            );
          })}
        </div>
      ) : (
        <div className="p-4 rounded bg-surface-subtle border border-border text-center">
          <p className="text-body-sm text-text-secondary">
            No course deadlines in the next 30 days.
          </p>
        </div>
      )}
    </Card>
  );
}
