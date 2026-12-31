import type { CourseStatus } from "@/types";
import type { WeekdayKey } from "@/types/availability";

export type AnalyticsTimeframe = "7d" | "30d" | "90d";

export interface AnalyticsDateRange {
  timeframe: AnalyticsTimeframe;
  startDate: string; // Inclusive local YYYY-MM-DD
  endDate: string; // Inclusive local YYYY-MM-DD (today)
  dayCount: number; // 7 | 30 | 90
}

export interface AnalyticsSummaryMetrics {
  totalCompletedMinutes: number; // All-time completed scheduled session duration (date <= today)
  rangeCompletedMinutes: number; // Completed scheduled duration in selected timeframe
  rangePlannedMinutes: number; // Non-cancelled scheduled duration in selected timeframe
  weekPlannedMinutes: number; // Current local Mon..Sun non-cancelled duration
  weekCompletedMinutes: number; // Current local Mon..Sun completed duration (date <= today)
  weeklyTargetMinutes: number; // From preferences.weeklyTargetMinutes
  weeklyTargetPercent: number | null; // null when weeklyTargetMinutes <= 0
  activeStudyDaysInRange: number; // Distinct dates in range with completedMinutes > 0
  averageDailyCompletedMinutes: number | null; // null when activeStudyDaysInRange === 0
  taskTotalInRange: number;
  taskCompletedInRange: number;
  taskCompletionRate: number | null; // null when taskTotalInRange === 0
}

export interface DailyStudyHoursPoint {
  date: string; // Local YYYY-MM-DD
  label: string; // "Mon".."Sun"
  plannedMinutes: number; // Non-cancelled scheduled duration on date
  completedMinutes: number; // Completed scheduled duration on date (date <= today; proxy, NOT verified actual time)
  plannedHours: number; // Rounded to 2 decimals for Recharts
  completedHours: number; // Rounded to 2 decimals for Recharts
}

export interface CourseCompletionItem {
  courseId: string;
  title: string;
  shortTitle: string;
  platform: string;
  status: CourseStatus;
  progress: number; // 0..100 duration-weighted
  completedDuration: number; // minutes
  totalDuration: number; // minutes
  completedLessons: number;
  totalLessons: number;
}

export type ConsistencyLevel = 0 | 1 | 2 | 3;

export interface ConsistencyDayPoint {
  date: string; // Local YYYY-MM-DD
  weekday: WeekdayKey; // "mon".."sun" (row 0..6)
  weekIndex: number; // 0..11 (oldest Mon..Sun column -> current Mon..Sun column)
  isFuture: boolean; // true when date > today
  completedMinutes: number; // Always 0 when isFuture === true
  completedSessions: number; // Always 0 when isFuture === true
  level: ConsistencyLevel; // Always 0 when isFuture === true
}

export interface TaskAnalyticsMetrics {
  totalInRange: number;
  completedInRange: number;
  pendingInRange: number;
  overdueInRange: number;
  allTimeCompleted: number;
  allTimePending: number;
  allTimeOverdue: number;
  completionRate: number | null;
}

export interface ProductivityInsightsData {
  mostStudiedCourse: {
    courseId: string | null;
    title: string;
    completedMinutes: number;
  } | null;
  mostProductiveWeekday: {
    weekday: WeekdayKey;
    label: string;
    completedMinutes: number;
  } | null;
  averageCompletedSessionMinutes: number | null;
  weeklyTargetPercent: number | null;
  uncompletedPastSessionsCount: number;
  nextPredictedCompletion: {
    courseId: string;
    title: string;
    estimatedDate: string; // Local YYYY-MM-DD
    daysRemaining: number;
  } | null;
}

export interface AnalyticsSnapshot {
  isReady: boolean; // false before local-date hydration
  range: AnalyticsDateRange | null; // null before local-date hydration
  summary: AnalyticsSummaryMetrics;
  weeklyHours: DailyStudyHoursPoint[]; // Current local Mon..Sun (7 points; [] pre-hydration)
  courseCompletions: CourseCompletionItem[]; // All courses
  overallCourseProgress: number; // Duration-weighted across all courses
  consistencyDays: ConsistencyDayPoint[]; // Exactly 84 points (12 × 7) when ready; [] pre-hydration
  tasks: TaskAnalyticsMetrics;
  insights: ProductivityInsightsData;
  hasAnySessionData: boolean;
  hasCompletedDataInRange: boolean;
}
