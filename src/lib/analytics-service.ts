import {
  WEEKDAY_LABELS,
  WEEKDAY_ORDER,
  getWeekdayKeyForDate,
} from "@/lib/availability-service";
import {
  computeWorkspaceSummary,
  getCourseDurationDetails,
  getCourseLessonCounts,
  minutesToHours,
  recalculateCourse,
} from "@/lib/course-service";
import {
  addLocalDays,
  formatShortWeekday,
  getDurationMinutes,
  getLocalWeekDates,
  getStartOfLocalWeek,
  isValidDateString,
} from "@/lib/date";
import { computeTaskSummary, isTaskOverdue } from "@/lib/task-service";
import type {
  AnalyticsDateRange,
  AnalyticsSnapshot,
  AnalyticsTimeframe,
  ConsistencyDayPoint,
  ConsistencyLevel,
  CourseCompletionItem,
  DailyStudyHoursPoint,
  ProductivityInsightsData,
  TaskAnalyticsMetrics,
} from "@/types/analytics";
import type { CourseStatus } from "@/types";
import type { WeekdayKey } from "@/types/availability";
import type { CourseRecord } from "@/types/course";
import type { PreferencesConfig } from "@/types/preferences";
import type { StudySessionRecord } from "@/types/study-session";
import type { TaskRecord } from "@/types/task";

const TIMEFRAME_DAYS: Record<AnalyticsTimeframe, number> = {
  "7d": 7,
  "30d": 30,
  "90d": 90,
};

const COURSE_STATUS_ORDER: Record<CourseStatus, number> = {
  "In Progress": 0,
  "Not Started": 1,
  Paused: 2,
  Completed: 3,
};

function roundHours(minutes: number): number {
  return Math.round((Math.max(0, minutes) / 60) * 100) / 100;
}

export function getAnalyticsDateRange(
  timeframe: AnalyticsTimeframe,
  todayDate: string,
): AnalyticsDateRange {
  const dayCount = TIMEFRAME_DAYS[timeframe];
  return {
    timeframe,
    startDate: addLocalDays(todayDate, -(dayCount - 1)),
    endDate: todayDate,
    dayCount,
  };
}

export function computeConsistencyLevel(
  completedMinutes: number,
  dailyTargetMinutes: number,
): ConsistencyLevel {
  if (completedMinutes <= 0) return 0;
  const baseline = Math.max(30, dailyTargetMinutes > 0 ? dailyTargetMinutes : 120);
  if (completedMinutes < baseline * 0.5) return 1;
  if (completedMinutes < baseline) return 2;
  return 3;
}

function isHistoricalCompletedSession(
  session: StudySessionRecord,
  todayDate: string,
): boolean {
  return session.status === "Completed" && session.date <= todayDate;
}

function buildCourseCompletions(courses: CourseRecord[]): CourseCompletionItem[] {
  return courses
    .map((course) => recalculateCourse(course, { preservePaused: true }))
    .sort((a, b) => {
      const statusDiff =
        COURSE_STATUS_ORDER[a.status] - COURSE_STATUS_ORDER[b.status];
      if (statusDiff !== 0) return statusDiff;
      if (b.progress !== a.progress) return b.progress - a.progress;
      return a.title.localeCompare(b.title);
    })
    .map((course) => {
      const counts = getCourseLessonCounts(course);
      return {
        courseId: course.id,
        title: course.title,
        shortTitle: course.shortTitle,
        platform: course.platform,
        status: course.status,
        progress: course.progress,
        completedDuration: course.completedDuration,
        totalDuration: course.totalDuration,
        completedLessons: counts.completedLessons,
        totalLessons: counts.totalLessons,
      };
    });
}

function buildEmptySnapshot(
  courses: CourseRecord[],
  preferences: PreferencesConfig,
): AnalyticsSnapshot {
  const courseSummary = computeWorkspaceSummary(courses);
  const weeklyTargetMinutes = Math.max(0, preferences.weeklyTargetMinutes);

  return {
    isReady: false,
    range: null,
    summary: {
      totalCompletedMinutes: 0,
      rangeCompletedMinutes: 0,
      rangePlannedMinutes: 0,
      weekPlannedMinutes: 0,
      weekCompletedMinutes: 0,
      weeklyTargetMinutes,
      weeklyTargetPercent: null,
      activeStudyDaysInRange: 0,
      averageDailyCompletedMinutes: null,
      taskTotalInRange: 0,
      taskCompletedInRange: 0,
      taskCompletionRate: null,
    },
    weeklyHours: [],
    courseCompletions: buildCourseCompletions(courses),
    overallCourseProgress: courseSummary.overallProgress,
    consistencyDays: [],
    tasks: {
      totalInRange: 0,
      completedInRange: 0,
      pendingInRange: 0,
      overdueInRange: 0,
      allTimeCompleted: 0,
      allTimePending: 0,
      allTimeOverdue: 0,
      completionRate: null,
    },
    insights: {
      mostStudiedCourse: null,
      mostProductiveWeekday: null,
      averageCompletedSessionMinutes: null,
      weeklyTargetPercent: null,
      uncompletedPastSessionsCount: 0,
      nextPredictedCompletion: null,
    },
    hasAnySessionData: false,
    hasCompletedDataInRange: false,
  };
}

export interface ComputeAnalyticsInput {
  courses: CourseRecord[];
  tasks: TaskRecord[];
  sessions: StudySessionRecord[];
  preferences: PreferencesConfig;
  timeframe: AnalyticsTimeframe;
  todayDate: string; // "" pre-hydration returns safe empty snapshot
}

/**
 * Pure, deterministic analytics engine deriving every metric from live stores.
 * All internal durations are calculated in minutes; hours are formatted only for display.
 * Availability commitments are never passed into or counted by this service.
 */
export function computeAnalyticsSnapshot({
  courses,
  tasks,
  sessions,
  preferences,
  timeframe,
  todayDate,
}: ComputeAnalyticsInput): AnalyticsSnapshot {
  if (!todayDate || !isValidDateString(todayDate)) {
    return buildEmptySnapshot(courses, preferences);
  }

  const range = getAnalyticsDateRange(timeframe, todayDate);
  const courseById = new Map(courses.map((course) => [course.id, course]));
  const courseSummary = computeWorkspaceSummary(courses);
  const courseCompletions = buildCourseCompletions(courses);

  const weeklyTargetMinutes = Math.max(0, preferences.weeklyTargetMinutes);
  const dailyTargetMinutes = Math.max(0, preferences.dailyTargetMinutes);

  // Filter out cancelled sessions globally for all study-time calculations
  const nonCancelledSessions = sessions.filter(
    (session) => session.status !== "Cancelled",
  );
  const historicalCompletedSessions = nonCancelledSessions.filter(
    (session) =>
      isHistoricalCompletedSession(session, todayDate) &&
      getDurationMinutes(session.startTime, session.endTime) > 0,
  );

  // All-time completed (scheduled proxy) duration
  const totalCompletedMinutes = historicalCompletedSessions.reduce(
    (sum, session) =>
      sum + getDurationMinutes(session.startTime, session.endTime),
    0,
  );

  // Per-date lookup maps for historical completed sessions
  const completedMinutesByDate = new Map<string, number>();
  const completedCountByDate = new Map<string, number>();
  for (const session of historicalCompletedSessions) {
    const duration = getDurationMinutes(session.startTime, session.endTime);
    completedMinutesByDate.set(
      session.date,
      (completedMinutesByDate.get(session.date) ?? 0) + duration,
    );
    completedCountByDate.set(
      session.date,
      (completedCountByDate.get(session.date) ?? 0) + 1,
    );
  }

  // Current local week (independent of timeframe selector; honors weekStartDay preference)
  const weekStartDay = preferences.weekStartDay ?? "mon";
  const currentWeekDates = getLocalWeekDates(todayDate, weekStartDay);
  let weekPlannedMinutes = 0;
  let weekCompletedMinutes = 0;
  const weeklyHours: DailyStudyHoursPoint[] = currentWeekDates.map((date) => {
    const daySessions = nonCancelledSessions.filter(
      (session) => session.date === date,
    );
    let plannedMinutes = 0;
    let completedMinutes = 0;

    for (const session of daySessions) {
      const duration = getDurationMinutes(session.startTime, session.endTime);
      plannedMinutes += duration;
      if (isHistoricalCompletedSession(session, todayDate)) {
        completedMinutes += duration;
      }
    }

    weekPlannedMinutes += plannedMinutes;
    weekCompletedMinutes += completedMinutes;

    return {
      date,
      label: formatShortWeekday(date),
      plannedMinutes,
      completedMinutes,
      plannedHours: roundHours(plannedMinutes),
      completedHours: roundHours(completedMinutes),
    };
  });

  const weeklyTargetPercent =
    weeklyTargetMinutes > 0
      ? Math.round((weekCompletedMinutes / weeklyTargetMinutes) * 100)
      : null;

  // Selected timeframe aggregations (7d / 30d / 90d inclusive)
  const rangeNonCancelled = nonCancelledSessions.filter(
    (session) => session.date >= range.startDate && session.date <= range.endDate,
  );
  const rangeCompletedSessions = historicalCompletedSessions.filter(
    (session) => session.date >= range.startDate && session.date <= range.endDate,
  );

  const rangePlannedMinutes = rangeNonCancelled.reduce(
    (sum, session) =>
      sum + getDurationMinutes(session.startTime, session.endTime),
    0,
  );
  const rangeCompletedMinutes = rangeCompletedSessions.reduce(
    (sum, session) =>
      sum + getDurationMinutes(session.startTime, session.endTime),
    0,
  );

  const activeDateSet = new Set(
    rangeCompletedSessions
      .filter(
        (session) =>
          getDurationMinutes(session.startTime, session.endTime) > 0,
      )
      .map((session) => session.date),
  );
  const activeStudyDaysInRange = activeDateSet.size;
  const averageDailyCompletedMinutes =
    activeStudyDaysInRange > 0
      ? Math.round(rangeCompletedMinutes / activeStudyDaysInRange)
      : null;

  // Aligned 12-calendar-week heatmap: 11 weeks before current week's start -> current week's end
  const orderedWeekdays: WeekdayKey[] =
    weekStartDay === "sun"
      ? ["sun", "mon", "tue", "wed", "thu", "fri", "sat"]
      : WEEKDAY_ORDER;
  const currentWeekStart = getStartOfLocalWeek(todayDate, weekStartDay);
  const gridStartDate = addLocalDays(currentWeekStart, -11 * 7);
  const consistencyDays: ConsistencyDayPoint[] = [];

  for (let weekIndex = 0; weekIndex < 12; weekIndex += 1) {
    for (let dayIndex = 0; dayIndex < 7; dayIndex += 1) {
      const date = addLocalDays(gridStartDate, weekIndex * 7 + dayIndex);
      const isFuture = date > todayDate;
      const completedMinutes = isFuture
        ? 0
        : (completedMinutesByDate.get(date) ?? 0);
      const completedSessions = isFuture
        ? 0
        : (completedCountByDate.get(date) ?? 0);
      const level: ConsistencyLevel = isFuture
        ? 0
        : computeConsistencyLevel(completedMinutes, dailyTargetMinutes);

      consistencyDays.push({
        date,
        weekday: orderedWeekdays[dayIndex],
        weekIndex,
        isFuture,
        completedMinutes,
        completedSessions,
        level,
      });
    }
  }

  // Task analytics (range-scoped by dueDate + all-time totals)
  const allTimeTaskSummary = computeTaskSummary(tasks, todayDate);
  const tasksInRange = tasks.filter(
    (task) => task.dueDate >= range.startDate && task.dueDate <= range.endDate,
  );
  const completedInRange = tasksInRange.filter(
    (task) => task.status === "Completed",
  ).length;
  const pendingInRange = tasksInRange.filter(
    (task) => task.status !== "Completed",
  ).length;
  const overdueInRange = tasksInRange.filter((task) =>
    isTaskOverdue(task, todayDate),
  ).length;
  const taskCompletionRate =
    tasksInRange.length > 0
      ? Math.round((completedInRange / tasksInRange.length) * 100)
      : null;

  const taskMetrics: TaskAnalyticsMetrics = {
    totalInRange: tasksInRange.length,
    completedInRange,
    pendingInRange,
    overdueInRange,
    allTimeCompleted: allTimeTaskSummary.completed,
    allTimePending: allTimeTaskSummary.pending + allTimeTaskSummary.inProgress,
    allTimeOverdue: allTimeTaskSummary.overdue,
    completionRate: taskCompletionRate,
  };

  // Productivity insights (deterministic, range-scoped except weekly target & 14d pace forecast)
  const courseMinutesMap = new Map<string, number>();
  const weekdayMinutesMap = new Map<WeekdayKey, number>();

  for (const session of rangeCompletedSessions) {
    const duration = getDurationMinutes(session.startTime, session.endTime);
    if (duration <= 0) continue;

    if (session.courseId) {
      courseMinutesMap.set(
        session.courseId,
        (courseMinutesMap.get(session.courseId) ?? 0) + duration,
      );
    }

    const weekday = getWeekdayKeyForDate(session.date);
    weekdayMinutesMap.set(
      weekday,
      (weekdayMinutesMap.get(weekday) ?? 0) + duration,
    );
  }

  let mostStudiedCourse: ProductivityInsightsData["mostStudiedCourse"] = null;
  for (const [courseId, completedMinutes] of courseMinutesMap.entries()) {
    const resolved = courseById.get(courseId);
    const title = resolved ? resolved.shortTitle : "Removed course";
    if (
      !mostStudiedCourse ||
      completedMinutes > mostStudiedCourse.completedMinutes ||
      (completedMinutes === mostStudiedCourse.completedMinutes &&
        title.localeCompare(mostStudiedCourse.title) < 0)
    ) {
      mostStudiedCourse = {
        courseId: resolved ? resolved.id : null,
        title,
        completedMinutes,
      };
    }
  }

  let mostProductiveWeekday: ProductivityInsightsData["mostProductiveWeekday"] =
    null;
  for (const weekday of WEEKDAY_ORDER) {
    const completedMinutes = weekdayMinutesMap.get(weekday) ?? 0;
    if (completedMinutes <= 0) continue;
    if (
      !mostProductiveWeekday ||
      completedMinutes > mostProductiveWeekday.completedMinutes
    ) {
      mostProductiveWeekday = {
        weekday,
        label: WEEKDAY_LABELS[weekday],
        completedMinutes,
      };
    }
  }

  const averageCompletedSessionMinutes =
    rangeCompletedSessions.length > 0
      ? Math.round(rangeCompletedMinutes / rangeCompletedSessions.length)
      : null;

  const uncompletedPastSessionsCount = nonCancelledSessions.filter(
    (session) =>
      session.status === "Scheduled" &&
      session.date >= range.startDate &&
      session.date < todayDate,
  ).length;

  // Next predicted completion: requires >= 3 distinct completed study days in trailing 14 days
  const paceStart = addLocalDays(todayDate, -13);
  const recentCompleted = historicalCompletedSessions.filter(
    (session) => session.date >= paceStart && session.date <= todayDate,
  );
  const recentActiveDays = new Set(
    recentCompleted
      .filter(
        (session) =>
          getDurationMinutes(session.startTime, session.endTime) > 0,
      )
      .map((session) => session.date),
  );
  const recentCompletedMinutes = recentCompleted.reduce(
    (sum, session) =>
      sum + getDurationMinutes(session.startTime, session.endTime),
    0,
  );

  let nextPredictedCompletion: ProductivityInsightsData["nextPredictedCompletion"] =
    null;
  if (recentActiveDays.size >= 3 && recentCompletedMinutes > 0) {
    const paceMinutesPerDay = recentCompletedMinutes / 14;
    const candidateCourses = courses.filter((course) => {
      if (course.status !== "In Progress" && course.status !== "Not Started") {
        return false;
      }
      const details = getCourseDurationDetails(course);
      return details.remainingState === "known" && details.remainingDuration > 0;
    });

    if (candidateCourses.length > 0) {
      const projected = candidateCourses
        .map((course) => {
          const remaining = Math.max(
            0,
            course.totalDuration - course.completedDuration,
          );
          const daysRemaining = Math.max(
            1,
            Math.ceil(remaining / paceMinutesPerDay),
          );
          return {
            courseId: course.id,
            title: course.shortTitle,
            estimatedDate: addLocalDays(todayDate, daysRemaining),
            daysRemaining,
          };
        })
        .sort(
          (a, b) =>
            a.daysRemaining - b.daysRemaining || a.title.localeCompare(b.title),
        );

      nextPredictedCompletion = projected[0];
    }
  }

  return {
    isReady: true,
    range,
    summary: {
      totalCompletedMinutes,
      rangeCompletedMinutes,
      rangePlannedMinutes,
      weekPlannedMinutes,
      weekCompletedMinutes,
      weeklyTargetMinutes,
      weeklyTargetPercent,
      activeStudyDaysInRange,
      averageDailyCompletedMinutes,
      taskTotalInRange: tasksInRange.length,
      taskCompletedInRange: completedInRange,
      taskCompletionRate,
    },
    weeklyHours,
    courseCompletions,
    overallCourseProgress: courseSummary.overallProgress,
    consistencyDays,
    tasks: taskMetrics,
    insights: {
      mostStudiedCourse,
      mostProductiveWeekday,
      averageCompletedSessionMinutes,
      weeklyTargetPercent,
      uncompletedPastSessionsCount,
      nextPredictedCompletion,
    },
    hasAnySessionData: nonCancelledSessions.length > 0,
    hasCompletedDataInRange: rangeCompletedSessions.length > 0,
  };
}

export function formatAnalyticsHours(minutes: number): string {
  return `${minutesToHours(minutes).toFixed(1)}h`;
}

export function formatAnalyticsDuration(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  if (safe < 60) return `${safe} min`;
  const hours = Math.floor(safe / 60);
  const rem = safe % 60;
  return rem > 0 ? `${hours}h ${rem}m` : `${hours}h`;
}
