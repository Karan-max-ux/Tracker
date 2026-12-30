import { Card, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { ConsistencyLevel } from "@/types";

interface ConsistencyHeatmapProps {
  levels: ConsistencyLevel[];
}

const LEVEL_CLASS_MAP: Record<ConsistencyLevel, string> = {
  0: "bg-surface-subtle border border-border",
  1: "bg-surface-muted",
  2: "bg-secondary",
  3: "bg-primary",
};

export function ConsistencyHeatmap({ levels }: ConsistencyHeatmapProps) {
  return (
    <Card className="lg:col-span-7">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-col">
          <CardTitle>Study Consistency</CardTitle>
          <span className="text-body-sm text-text-secondary">
            Daily activity over the last 12 weeks
          </span>
        </div>
        <div className="flex items-center gap-1.5 text-label-sm text-text-secondary">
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
        </div>
      </div>

      <div
        role="img"
        aria-label="12-week study consistency heatmap showing regular activity"
        className="grid grid-cols-12 gap-1.5"
      >
        {levels.map((level, index) => (
          <div
            key={index}
            className={cn("h-5 rounded-sm", LEVEL_CLASS_MAP[level])}
          />
        ))}
      </div>
    </Card>
  );
}
