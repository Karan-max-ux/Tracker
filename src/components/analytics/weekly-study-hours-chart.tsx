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
import type { WeeklyStudyHourPoint } from "@/types";

interface WeeklyStudyHoursChartProps {
  data: WeeklyStudyHourPoint[];
}

export function WeeklyStudyHoursChart({ data }: WeeklyStudyHoursChartProps) {
  return (
    <Card className="lg:col-span-7">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-col">
          <CardTitle>Weekly Study Hours</CardTitle>
          <span className="text-body-sm text-text-secondary">
            Planned vs. actual study time (hours)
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
            Actual
          </span>
        </div>
      </div>

      <div className="w-full h-52 min-w-0 pt-2">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            barGap={4}
            margin={{ top: 8, right: 4, left: -24, bottom: 0 }}
          >
            <CartesianGrid
              vertical={false}
              stroke="#E5E5E5"
              strokeDasharray="3 3"
            />
            <XAxis
              dataKey="day"
              axisLine={{ stroke: "#E5E5E5" }}
              tickLine={false}
              tick={{ fill: "#737373", fontSize: 12 }}
            />
            <YAxis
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
                name === "planned" ? "Planned" : "Actual",
              ]}
            />
            <Bar
              dataKey="planned"
              fill="#E5E5E5"
              radius={[2, 2, 0, 0]}
              maxBarSize={18}
            />
            <Bar
              dataKey="actual"
              fill="#171717"
              radius={[2, 2, 0, 0]}
              maxBarSize={18}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}
