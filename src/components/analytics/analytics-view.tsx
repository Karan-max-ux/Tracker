"use client";

import { useState } from "react";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Select } from "@/components/ui/select";
import { useAnalytics } from "@/hooks/use-analytics";
import { usePreferences } from "@/hooks/use-preferences";
import {
  formatAnalyticsDuration,
  formatAnalyticsHours,
} from "@/lib/analytics-service";
import { formatDateWithPreference } from "@/lib/date";
import { cn } from "@/lib/utils";
import type { AnalyticsTimeframe } from "@/types/analytics";
import { ConsistencyHeatmap } from "./consistency-heatmap";
import { WeeklyStudyHoursChart } from "./weekly-study-hours-chart";

const TIMEFRAME_LABELS: Record<AnalyticsTimeframe, string> = {
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  "90d": "Last 90 days",
};

export function AnalyticsView() {
  const [timeframe, setTimeframe] = useState<AnalyticsTimeframe>("30d");
  const { preferences } = usePreferences();
  const snapshot = useAnalytics(timeframe);
  const weekRangeText =
    preferences.weekStartDay === "sun" ? "Sun–Sat" : "Mon–Sun";

  const { isReady, summary, weeklyHours, courseCompletions, insights, tasks } =
    snapshot;

  const summaryCards = [
    {
      id: "total-completed-hours",
      label: "Total Completed Hours",
      value: isReady ? formatAnalyticsHours(summary.totalCompletedMinutes) : "—",
      description: "All-time completed (scheduled)",
    },
    {
      id: "weekly-completed-hours",
      label: "Weekly Completed Hours",
      value: isReady ? formatAnalyticsHours(summary.weekCompletedMinutes) : "—",
      description: isReady
        ? summary.weeklyTargetPercent !== null
          ? `${summary.weeklyTargetPercent}% of ${formatAnalyticsHours(summary.weeklyTargetMinutes)} target · ${formatAnalyticsHours(summary.weekPlannedMinutes)} planned`
          : `Current week · ${formatAnalyticsHours(summary.weekPlannedMinutes)} planned`
        : `Current ${preferences.weekStartDay === "sun" ? "Sunday–Saturday" : "Monday–Sunday"} week`,
    },
    {
      id: "average-daily-time",
      label: "Average Daily Time",
      value:
        isReady && summary.averageDailyCompletedMinutes !== null
          ? formatAnalyticsDuration(summary.averageDailyCompletedMinutes)
          : "—",
      description: isReady
        ? summary.activeStudyDaysInRange > 0
          ? `Across ${summary.activeStudyDaysInRange} active ${summary.activeStudyDaysInRange === 1 ? "day" : "days"} (${TIMEFRAME_LABELS[timeframe].toLowerCase()})`
          : `No completed days (${TIMEFRAME_LABELS[timeframe].toLowerCase()})`
        : "Across active days (selected range)",
    },
    {
      id: "task-completion-rate",
      label: "Task Completion Rate",
      value:
        isReady && summary.taskCompletionRate !== null
          ? `${summary.taskCompletionRate}%`
          : "—",
      description: isReady
        ? summary.taskTotalInRange > 0
          ? `${summary.taskCompletedInRange} / ${summary.taskTotalInRange} due (${TIMEFRAME_LABELS[timeframe].toLowerCase()})`
          : `No tasks due (${TIMEFRAME_LABELS[timeframe].toLowerCase()})`
        : "Selected timeframe tasks",
    },
  ];

  const insightRows = [
    {
      id: "most-studied",
      label: "Most studied course",
      value:
        isReady && insights.mostStudiedCourse
          ? `${insights.mostStudiedCourse.title} (${formatAnalyticsDuration(insights.mostStudiedCourse.completedMinutes)})`
          : "—",
      tabular: false,
    },
    {
      id: "most-productive",
      label: "Most productive weekday",
      value:
        isReady && insights.mostProductiveWeekday
          ? `${insights.mostProductiveWeekday.label} (${formatAnalyticsDuration(insights.mostProductiveWeekday.completedMinutes)})`
          : "—",
      tabular: false,
    },
    {
      id: "avg-session",
      label: "Avg. completed session",
      value:
        isReady && insights.averageCompletedSessionMinutes !== null
          ? formatAnalyticsDuration(insights.averageCompletedSessionMinutes)
          : "—",
      tabular: true,
    },
    {
      id: "weekly-completion",
      label: "Weekly target completion",
      value:
        isReady && insights.weeklyTargetPercent !== null
          ? `${insights.weeklyTargetPercent}%`
          : "—",
      tabular: true,
    },
    {
      id: "uncompleted-past",
      label: "Uncompleted past sessions",
      value: isReady ? String(insights.uncompletedPastSessionsCount) : "—",
      tabular: true,
    },
    {
      id: "tasks-overdue",
      label: "Overdue tasks (all time)",
      value: isReady ? String(tasks.allTimeOverdue) : "—",
      tabular: true,
    },
    {
      id: "next-completion",
      label: "Next predicted completion",
      value: !isReady
        ? "—"
        : insights.nextPredictedCompletion
          ? `${insights.nextPredictedCompletion.title} · ${formatDateWithPreference(insights.nextPredictedCompletion.estimatedDate, preferences.dateFormat)}`
          : "Insufficient data",
      tabular: true,
    },
  ];

  return (
    <>
      <PageHeader
        title="Learning Analytics"
        description="Track study consistency, planned versus completed scheduled hours, and course completion."
        actions={
          <Select
            value={timeframe}
            onChange={(event) =>
              setTimeframe(event.target.value as AnalyticsTimeframe)
            }
            aria-label="Analytics timeframe"
            className="text-label-md"
          >
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
            <option value="90d">Last 90 days</option>
          </Select>
        }
      />

      {/* Summary Cards */}
      <section
        aria-label="Learning analytics summary"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
      >
        {summaryCards.map((stat) => (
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
        <WeeklyStudyHoursChart
          data={weeklyHours}
          isReady={isReady}
          weekStartDay={preferences.weekStartDay}
        />

        <Card className="lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <CardTitle>Course Completion</CardTitle>
            <span className="text-label-sm text-text-secondary tabular-nums">
              Overall {snapshot.overallCourseProgress}%
            </span>
          </div>

          {courseCompletions.length > 0 ? (
            <div className="flex flex-col gap-4">
              {courseCompletions.map((course) => (
                <Link
                  key={course.courseId}
                  href={`/courses/${course.courseId}`}
                  className="flex flex-col gap-1.5 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary group"
                >
                  <div className="flex items-center justify-between gap-2 text-label-sm">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-on-surface truncate group-hover:underline">
                        {course.shortTitle}
                      </span>
                      {course.status !== "In Progress" && (
                        <Badge
                          variant={
                            course.status === "Completed"
                              ? "outline"
                              : "subtle"
                          }
                          className="shrink-0"
                        >
                          {course.status}
                        </Badge>
                      )}
                    </div>
                    <span className="text-text-secondary tabular-nums shrink-0">
                      {course.progress}%
                    </span>
                  </div>
                  <Progress
                    value={course.progress}
                    label={`${course.shortTitle} completion: ${course.progress}%`}
                    className="h-2"
                  />
                </Link>
              ))}
            </div>
          ) : (
            <div className="p-6 rounded bg-surface-subtle border border-border text-center">
              <p className="text-body-sm text-text-secondary">
                No courses added yet.{" "}
                <Link href="/courses/new" className="text-on-surface underline">
                  Add a course
                </Link>{" "}
                to track completion.
              </p>
            </div>
          )}
        </Card>
      </section>

      {/* Row 2: Study Consistency Heatmap & Productivity Insights */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <ConsistencyHeatmap
          days={snapshot.consistencyDays}
          isReady={isReady}
          weekStartDay={preferences.weekStartDay}
        />
        <span className="sr-only">Week order: {weekRangeText}</span>

        <Card className="lg:col-span-5 gap-3">
          <div className="flex items-center justify-between gap-2">
            <CardTitle>Productivity Insights</CardTitle>
            <span className="text-label-sm text-text-secondary">
              {TIMEFRAME_LABELS[timeframe]}
            </span>
          </div>
          <div className="divide-y divide-border text-body-sm">
            {insightRows.map((insight) => (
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
