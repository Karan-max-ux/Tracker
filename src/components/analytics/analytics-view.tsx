import { PageHeader } from "@/components/layout/page-header";
import { Card, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type {
  AnalyticsCourseCompletion,
  AnalyticsStat,
  ConsistencyLevel,
  ProductivityInsight,
  WeeklyStudyHourPoint,
} from "@/types";
import { ConsistencyHeatmap } from "./consistency-heatmap";
import { WeeklyStudyHoursChart } from "./weekly-study-hours-chart";

interface AnalyticsViewProps {
  stats: AnalyticsStat[];
  weeklyHours: WeeklyStudyHourPoint[];
  courseCompletions: AnalyticsCourseCompletion[];
  consistencyLevels: ConsistencyLevel[];
  insights: ProductivityInsight[];
}

export function AnalyticsView({
  stats,
  weeklyHours,
  courseCompletions,
  consistencyLevels,
  insights,
}: AnalyticsViewProps) {
  return (
    <>
      <PageHeader
        title="Learning Analytics"
        description="Track study consistency, planned versus actual hours, and completion forecasts."
        actions={
          <Select
            defaultValue="30d"
            aria-label="Analytics timeframe"
            className="text-label-md"
          >
            <option value="30d">Last 30 days</option>
            <option value="7d">This week</option>
            <option value="90d">Last 90 days</option>
          </Select>
        }
      />

      {/* Summary Cards */}
      <section
        aria-label="Learning analytics summary"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
      >
        {stats.map((stat) => (
          <article
            key={stat.id}
            className="bg-surface border border-border rounded-md p-5 flex flex-col gap-2"
          >
            <span className="text-label-md text-text-secondary">
              {stat.label}
            </span>
            <span className="font-headline text-headline-lg text-on-surface tabular-nums">
              {stat.value}
            </span>
            <span className="text-body-sm text-text-secondary">
              {stat.description}
            </span>
          </article>
        ))}
      </section>

      {/* Charts Row 1 */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <WeeklyStudyHoursChart data={weeklyHours} />

        <Card className="lg:col-span-5">
          <CardTitle>Course Completion</CardTitle>
          <div className="flex flex-col gap-4">
            {courseCompletions.map((course) => (
              <div key={course.id} className="flex flex-col gap-1.5">
                <div className="flex justify-between gap-2 text-label-sm">
                  <span className="text-on-surface truncate">
                    {course.title}
                  </span>
                  <span className="text-text-secondary tabular-nums shrink-0">
                    {course.progress}%
                  </span>
                </div>
                <Progress
                  value={course.progress}
                  label={`${course.title} completion: ${course.progress}%`}
                  className="h-2"
                />
              </div>
            ))}
          </div>
        </Card>
      </section>

      {/* Row 2: Study Consistency Heatmap & Productivity Insights */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <ConsistencyHeatmap levels={consistencyLevels} />

        <Card className="lg:col-span-5 gap-3">
          <CardTitle>Productivity Insights</CardTitle>
          <div className="divide-y divide-border text-body-sm">
            {insights.map((insight) => (
              <div
                key={insight.id}
                className="py-2.5 flex items-center justify-between gap-3 first:pt-1 last:pb-0"
              >
                <span className="text-text-secondary">{insight.label}</span>
                <span
                  className={cn(
                    "text-on-surface font-medium text-right",
                    insight.tabular && "tabular-nums",
                  )}
                >
                  {insight.value}
                </span>
              </div>
            ))}
          </div>
        </Card>
      </section>
    </>
  );
}
