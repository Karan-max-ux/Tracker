"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardTitle } from "@/components/ui/card";
import { formatWeekRangeLabel } from "@/lib/date";
import type { DailyStudyHoursPoint } from "@/types/analytics";
import type { WeekStartDay } from "@/types/preferences";

interface WeeklyStudyHoursChartProps {
  data: DailyStudyHoursPoint[];
  isReady: boolean;
  weekStartDay?: WeekStartDay;
}

export function WeeklyStudyHoursChart({
  data,
  isReady,
  weekStartDay = "mon",
}: WeeklyStudyHoursChartProps) {
  const weekSpanLabel = weekStartDay === "sun" ? "Sun–Sat" : "Mon–Sun";
  const weekRangeLabel =
    isReady && data.length > 0
      ? formatWeekRangeLabel(data.map((point) => point.date))
      : null;

  const hasAnyHours = data.some(
    (point) => point.plannedMinutes > 0 || point.completedMinutes > 0,
  );

  return (
    <Card className="lg:col-span-7">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <CardTitle>Weekly Study Hours</CardTitle>
          <span className="text-body-sm text-text-secondary">
            {weekRangeLabel
              ? `Current week (${weekRangeLabel}, ${weekSpanLabel}) · Planned vs. completed scheduled duration`
              : `Current week (${weekSpanLabel}) · Planned vs. completed scheduled duration`}
          </span>
        </div>
        <div className="flex items-center gap-4 text-label-sm">
          <span className="inline-flex items-center gap-1.5 text-text-secondary">
            <span
              aria-hidden="true"
              className="w-2.5 h-2.5 rounded-sm bg-surface-muted border border-border-strong"
            />
            Planned
          </span>
          <span className="inline-flex items-center gap-1.5 text-on-surface">
            <span
              aria-hidden="true"
              className="w-2.5 h-2.5 rounded-sm bg-primary"
            />
            Completed
          </span>
        </div>
      </div>

      {!isReady ? (
        <div className="w-full h-52 flex items-center justify-center text-body-sm text-text-secondary">
          Loading current week...
        </div>
      ) : !hasAnyHours ? (
        <div className="w-full h-52 rounded bg-surface-subtle border border-border flex items-center justify-center text-body-sm text-text-secondary px-4 text-center">
          No study sessions scheduled for the current week.
        </div>
      ) : (
        <div className="w-full h-52 min-w-0 pt-2">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={data}
              barGap={4}
              margin={{ top: 8, right: 8, left: 4, bottom: 0 }}
            >
              <CartesianGrid
                vertical={false}
                stroke="#E5E5E5"
                strokeDasharray="3 3"
              />
              <XAxis
                dataKey="label"
                axisLine={{ stroke: "#E5E5E5" }}
                tickLine={false}
                tick={{ fill: "#737373", fontSize: 12 }}
              />
              <YAxis
                width={44}
                axisLine={false}
                tickLine={false}
                tick={{ fill: "#A3A3A3", fontSize: 12 }}
                tickFormatter={(value: number) => `${value}h`}
              />
              <Tooltip
                cursor={{ fill: "#F5F5F5" }}
                contentStyle={{
                  backgroundColor: "#FFFFFF",
                  border: "1px solid #E5E5E5",
                  borderRadius: "8px",
                  fontSize: "12px",
                  color: "#171717",
                }}
                formatter={(value, name) => [
                  `${Number(value).toFixed(2)}h`,
                  name === "plannedHours" ? "Planned" : "Completed",
                ]}
              />
              <Bar
                dataKey="plannedHours"
                fill="#E5E5E5"
                radius={[2, 2, 0, 0]}
                maxBarSize={18}
              />
              <Bar
                dataKey="completedHours"
                fill="#171717"
                radius={[2, 2, 0, 0]}
                maxBarSize={18}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </Card>
  );
}
