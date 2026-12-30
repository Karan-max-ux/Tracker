import type { Metadata } from "next";
import { AnalyticsView } from "@/components/analytics/analytics-view";
import {
  ANALYTICS_COURSE_COMPLETION,
  ANALYTICS_SUMMARY_STATS,
  PRODUCTIVITY_INSIGHTS,
  STUDY_CONSISTENCY_HEATMAP,
  WEEKLY_STUDY_HOURS_DATA,
} from "@/data/mock/analytics";

export const metadata: Metadata = {
  title: "Analytics",
};

export default function AnalyticsPage() {
  return (
    <AnalyticsView
      stats={ANALYTICS_SUMMARY_STATS}
      weeklyHours={WEEKLY_STUDY_HOURS_DATA}
      courseCompletions={ANALYTICS_COURSE_COMPLETION}
      consistencyLevels={STUDY_CONSISTENCY_HEATMAP}
      insights={PRODUCTIVITY_INSIGHTS}
    />
  );
}
