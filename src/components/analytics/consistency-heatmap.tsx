import { Card, CardTitle } from "@/components/ui/card";
import { formatAnalyticsDuration } from "@/lib/analytics-service";
import { formatShortDateBadge } from "@/lib/date";
import { cn } from "@/lib/utils";
import type { ConsistencyDayPoint, ConsistencyLevel } from "@/types/analytics";
import type { WeekStartDay } from "@/types/preferences";

interface ConsistencyHeatmapProps {
  days: ConsistencyDayPoint[];
  isReady: boolean;
  weekStartDay?: WeekStartDay;
}

const LEVEL_CLASS_MAP: Record<ConsistencyLevel, string> = {
  0: "bg-surface-subtle border border-border",
  1: "bg-surface-muted",
  2: "bg-secondary",
  3: "bg-primary",
};

const WEEKDAY_ROW_LABELS_MON = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const WEEKDAY_ROW_LABELS_SUN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function ConsistencyHeatmap({
  days,
  isReady,
  weekStartDay = "mon",
}: ConsistencyHeatmapProps) {
  const rowLabels =
    weekStartDay === "sun" ? WEEKDAY_ROW_LABELS_SUN : WEEKDAY_ROW_LABELS_MON;
  const weekSpanLabel = weekStartDay === "sun" ? "Sun–Sat" : "Mon–Sun";
  const weekAriaLabel =
    weekStartDay === "sun" ? "Sunday to Saturday" : "Monday to Sunday";
  const hasAnyActivity = days.some(
    (day) => !day.isFuture && day.completedMinutes > 0,
  );

  return (
    <Card className="lg:col-span-7">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <CardTitle>Study Consistency</CardTitle>
          <span className="text-body-sm text-text-secondary">
            12 aligned calendar weeks ({weekSpanLabel}) · completed scheduled duration
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-label-sm text-text-secondary">
          <span>Less</span>
          <span
            aria-hidden="true"
            className="w-3 h-3 rounded-sm bg-surface-subtle border border-border"
          />
          <span
            aria-hidden="true"
            className="w-3 h-3 rounded-sm bg-surface-muted"
          />
          <span
            aria-hidden="true"
            className="w-3 h-3 rounded-sm bg-secondary"
          />
          <span
            aria-hidden="true"
            className="w-3 h-3 rounded-sm bg-primary"
          />
          <span>More</span>
          <span className="ml-2 inline-flex items-center gap-1">
            <span
              aria-hidden="true"
              className="w-3 h-3 rounded-sm border border-dashed border-border bg-transparent"
            />
            <span>Future</span>
          </span>
        </div>
      </div>

      {!isReady ? (
        <div className="h-[156px] flex items-center justify-center text-body-sm text-text-secondary">
          Loading consistency grid...
        </div>
      ) : (
        <div className="flex flex-col gap-2 overflow-x-auto">
          <div className="flex items-start gap-2 min-w-[340px]">
            <div
              aria-hidden="true"
              className="grid grid-rows-7 gap-1.5 text-[11px] leading-none text-text-secondary shrink-0"
            >
              {rowLabels.map((label) => (
                <span key={label} className="h-4 flex items-center">
                  {label}
                </span>
              ))}
            </div>

            <div
              role="img"
              aria-label={`12-week aligned ${weekAriaLabel} study consistency heatmap`}
              className="flex-1 grid grid-flow-col grid-rows-7 gap-1.5"
            >
              {days.map((day) => {
                const dateLabel = formatShortDateBadge(day.date);
                const tooltip = day.isFuture
                  ? `${dateLabel} (${day.date}): Future date`
                  : day.completedMinutes > 0
                    ? `${dateLabel} (${day.date}): ${formatAnalyticsDuration(day.completedMinutes)} completed (${day.completedSessions} ${day.completedSessions === 1 ? "session" : "sessions"})`
                    : `${dateLabel} (${day.date}): No completed sessions`;

                return (
                  <div
                    key={day.date}
                    data-date={day.date}
                    data-future={day.isFuture ? "true" : "false"}
                    data-level={day.level}
                    title={tooltip}
                    aria-label={tooltip}
                    className={cn(
                      "h-4 rounded-sm transition-colors duration-[120ms]",
                      day.isFuture
                        ? "border border-dashed border-border bg-transparent"
                        : LEVEL_CLASS_MAP[day.level],
                    )}
                  />
                );
              })}
            </div>
          </div>

          {!hasAnyActivity && (
            <p className="text-body-sm text-text-secondary pt-1">
              No completed sessions logged in the last 12 calendar weeks.
            </p>
          )}
        </div>
      )}
    </Card>
  );
}
