import { Card, CardTitle } from "@/components/ui/card";
import { formatHoursFromMinutes } from "@/lib/date";
import type { StudySessionWeekSummary } from "@/types/study-session";

interface CalendarSidebarProps {
  summary: StudySessionWeekSummary;
}

const LEGEND_ITEMS = [
  {
    id: "scheduled",
    label: "Scheduled session",
    swatchClass: "bg-surface border border-border-strong",
    textClass: "text-on-surface",
  },
  {
    id: "completed",
    label: "Completed session",
    swatchClass: "bg-surface-subtle border border-border",
    textClass: "text-on-surface",
  },
  {
    id: "cancelled",
    label: "Cancelled session",
    swatchClass: "bg-surface border border-dashed border-border-strong",
    textClass: "text-text-secondary",
  },
  {
    id: "commitment",
    label: "Commitment (blocked)",
    swatchClass: "bg-surface-muted/70 border border-dashed border-border-strong",
    textClass: "text-text-secondary",
  },
];

export function CalendarSidebar({ summary }: CalendarSidebarProps) {
  const metrics = [
    {
      id: "total-planned",
      label: "Total planned",
      value: formatHoursFromMinutes(summary.totalPlannedMinutes),
    },
    {
      id: "completed",
      label: "Completed",
      value: `${formatHoursFromMinutes(summary.completedMinutes)} (${summary.completedCount})`,
    },
    {
      id: "remaining",
      label: "Remaining",
      value: `${formatHoursFromMinutes(summary.remainingMinutes)} (${summary.scheduledCount})`,
    },
    {
      id: "cancelled",
      label: "Cancelled",
      value: String(summary.cancelledCount),
    },
  ];

  return (
    <aside className="lg:col-span-3 flex flex-col gap-4">
      <Card>
        <CardTitle>Week Summary</CardTitle>
        <div className="flex flex-col gap-3 text-body-sm">
          {metrics.map((metric) => (
            <div
              key={metric.id}
              className="flex items-center justify-between gap-2"
            >
              <span className="text-text-secondary">{metric.label}</span>
              <span className="text-on-surface font-medium tabular-nums">
                {metric.value}
              </span>
            </div>
          ))}
        </div>
      </Card>

      <Card className="gap-3">
        <CardTitle>Session Legend</CardTitle>
        <div className="flex flex-col gap-2 text-label-sm">
          {LEGEND_ITEMS.map((item) => (
            <div key={item.id} className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className={`w-3 h-3 rounded-sm shrink-0 ${item.swatchClass}`}
              />
              <span className={item.textClass}>{item.label}</span>
            </div>
          ))}
        </div>
      </Card>
    </aside>
  );
}
