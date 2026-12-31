"use client";

import { useMemo } from "react";
import { useCourses } from "@/hooks/use-courses";
import { usePreferences } from "@/hooks/use-preferences";
import { useStudySessions } from "@/hooks/use-study-sessions";
import { useTasks } from "@/hooks/use-tasks";
import { computeAnalyticsSnapshot } from "@/lib/analytics-service";
import type { AnalyticsSnapshot, AnalyticsTimeframe } from "@/types/analytics";

/**
 * Memoized derived analytics hook consuming existing centralized stores.
 * Introduces no separate provider or localStorage key.
 */
export function useAnalytics(
  timeframe: AnalyticsTimeframe,
): AnalyticsSnapshot {
  const { courses } = useCourses();
  const { tasks, todayDate: taskTodayDate } = useTasks();
  const { sessions, todayDate: sessionTodayDate } = useStudySessions();
  const { preferences } = usePreferences();

  const todayDate = sessionTodayDate || taskTodayDate;

  return useMemo(
    () =>
      computeAnalyticsSnapshot({
        courses,
        tasks,
        sessions,
        preferences,
        timeframe,
        todayDate,
      }),
    [courses, tasks, sessions, preferences, timeframe, todayDate],
  );
}
