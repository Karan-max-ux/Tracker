import {
  getCommitmentSegmentsForDate,
  sortWindowsChronologically,
} from "@/lib/availability-service";
import {
  getCourseDurationDetails,
  getCourseLessonCounts,
  minutesToHours,
  recalculateCourse,
} from "@/lib/course-service";
import { addLocalDays, isValidDateString } from "@/lib/date";
import { isTaskOverdue, isTaskToday, isTaskUpcoming } from "@/lib/task-service";
import type { AnalyticsSnapshot } from "@/types/analytics";
import type { AssistantContextPayload } from "@/types/assistant";
import type { AvailabilityConfig } from "@/types/availability";
import type { CourseRecord } from "@/types/course";
import type { PreferencesConfig } from "@/types/preferences";
import type { StudySessionRecord } from "@/types/study-session";
import type { TaskRecord } from "@/types/task";

const MAX_COURSES = 12;
const MAX_LESSONS_PER_COURSE = 5;
const MAX_TASKS_PER_BUCKET = 15;
const MAX_PAST_SESSIONS = 15;
const MAX_UPCOMING_SESSIONS = 25;
const UPCOMING_SESSION_HORIZON_DAYS = 14;
const COMMITMENT_HORIZON_DAYS = 7;

export interface BuildAssistantContextInput {
  courses: CourseRecord[];
  tasks: TaskRecord[];
  sessions: StudySessionRecord[];
  availability: AvailabilityConfig;
  preferences: PreferencesConfig;
  analytics: AnalyticsSnapshot;
  todayDate: string;
}

/**
 * Builds a minimal, fresh, read-only workspace snapshot for a single assistant request.
 * Never persisted inside conversation storage; caps every collection to limit payload size.
 */
export function buildAssistantContext({
  courses,
  tasks,
  sessions,
  availability,
  preferences,
  analytics,
  todayDate,
}: BuildAssistantContextInput): AssistantContextPayload {
  const safeToday = isValidDateString(todayDate) ? todayDate : "";
  const courseById = new Map(courses.map((c) => [c.id, c]));

  const resolveCourseTitle = (courseId?: string): string | undefined => {
    if (!courseId) return undefined;
    return courseById.get(courseId)?.shortTitle;
  };

  // Courses (active first, capped)
  const courseItems = [...courses]
    .sort((a, b) => {
      const aActive = a.status === "In Progress" ? 0 : 1;
      const bActive = b.status === "In Progress" ? 0 : 1;
      if (aActive !== bActive) return aActive - bActive;
      return a.targetDate.localeCompare(b.targetDate);
    })
    .slice(0, MAX_COURSES)
    .map((rawCourse) => {
      const course = recalculateCourse(rawCourse, { preservePaused: true });
      const details = getCourseDurationDetails(course);
      const counts = getCourseLessonCounts(course);
      const nextLessons = course.modules
        .flatMap((mod) => mod.lessons)
        .filter((lesson) => !lesson.completed)
        .slice(0, MAX_LESSONS_PER_COURSE)
        .map((lesson) =>
          lesson.durationKnown === false
            ? `${lesson.title} (duration unknown)`
            : `${lesson.title} (${lesson.duration}m)`,
        );

      return {
        id: course.id,
        title: course.title,
        shortTitle: course.shortTitle,
        platform: course.platform,
        status: course.status,
        priority: course.isUrgent ? "Urgent" : course.priority,
        targetDate: course.targetDate,
        progress: course.progress,
        remainingMinutes: details.remainingDuration,
        remainingDurationState: details.remainingState,
        completedLessons: counts.completedLessons,
        totalLessons: counts.totalLessons,
        nextLessons,
      };
    });

  // Tasks grouped by overdue / today / upcoming (capped)
  const overdueTasks = safeToday
    ? tasks
        .filter((task) => isTaskOverdue(task, safeToday))
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
        .slice(0, MAX_TASKS_PER_BUCKET)
        .map((task) => ({
          id: task.id,
          title: task.title,
          dueDate: task.dueDate,
          priority: task.priority,
          courseId:
            task.courseId && courseById.has(task.courseId)
              ? task.courseId
              : undefined,
          courseTitle: resolveCourseTitle(task.courseId),
        }))
    : [];

  const todayTasks = safeToday
    ? tasks
        .filter((task) => isTaskToday(task, safeToday))
        .slice(0, MAX_TASKS_PER_BUCKET)
        .map((task) => ({
          id: task.id,
          title: task.title,
          status: task.status,
          priority: task.priority,
          courseId:
            task.courseId && courseById.has(task.courseId)
              ? task.courseId
              : undefined,
          courseTitle: resolveCourseTitle(task.courseId),
        }))
    : [];

  const upcomingTasks = safeToday
    ? tasks
        .filter((task) => isTaskUpcoming(task, safeToday))
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
        .slice(0, MAX_TASKS_PER_BUCKET)
        .map((task) => ({
          id: task.id,
          title: task.title,
          dueDate: task.dueDate,
          priority: task.priority,
          courseId:
            task.courseId && courseById.has(task.courseId)
              ? task.courseId
              : undefined,
          courseTitle: resolveCourseTitle(task.courseId),
        }))
    : [];

  // Sessions: exclude cancelled sessions from scheduling context
  const nonCancelled = sessions.filter((s) => s.status !== "Cancelled");
  const horizonEnd = safeToday
    ? addLocalDays(safeToday, UPCOMING_SESSION_HORIZON_DAYS)
    : "";

  const uncompletedPast = safeToday
    ? nonCancelled
        .filter((s) => s.status === "Scheduled" && s.date < safeToday)
        .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime))
        .slice(0, MAX_PAST_SESSIONS)
        .map((s) => ({
          id: s.id,
          title: s.title,
          date: s.date,
          startTime: s.startTime,
          endTime: s.endTime,
          courseId:
            s.courseId && courseById.has(s.courseId) ? s.courseId : undefined,
          courseTitle: resolveCourseTitle(s.courseId),
        }))
    : [];

  const upcomingAndToday = safeToday
    ? nonCancelled
        .filter((s) => s.date >= safeToday && s.date <= horizonEnd)
        .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime))
        .slice(0, MAX_UPCOMING_SESSIONS)
        .map((s) => ({
          id: s.id,
          title: s.title,
          date: s.date,
          startTime: s.startTime,
          endTime: s.endTime,
          status: s.status,
          courseId:
            s.courseId && courseById.has(s.courseId) ? s.courseId : undefined,
          courseTitle: resolveCourseTitle(s.courseId),
        }))
    : [];

  // Availability + expanded overnight commitment segments for next 7 days
  const weeklyAvailability = availability.weekly.map((dayEntry) => ({
    day: dayEntry.day,
    enabled: dayEntry.enabled,
    windows: sortWindowsChronologically(dayEntry.windows).map((win) => ({
      startTime: win.startTime,
      endTime: win.endTime,
    })),
  }));
  const hasAnyEnabledWindow = weeklyAvailability.some(
    (entry) => entry.enabled && entry.windows.length > 0,
  );

  const blockedSegmentsNext7Days: AssistantContextPayload["availability"]["blockedSegmentsNext7Days"] =
    [];
  if (safeToday) {
    for (let offset = 0; offset < COMMITMENT_HORIZON_DAYS; offset += 1) {
      const date = addLocalDays(safeToday, offset);
      for (const seg of getCommitmentSegmentsForDate(
        availability.commitments,
        date,
      )) {
        blockedSegmentsNext7Days.push({
          date,
          title: seg.commitment.title,
          category: seg.commitment.category,
          startTime: seg.startTime,
          endTime: seg.endTime,
          startMinutes: seg.startMinutes,
          endMinutes: seg.endMinutes,
        });
      }
    }
  }

  return {
    todayDate: safeToday,
    timeZone: preferences.timeZone,
    courses: courseItems,
    tasks: {
      overdue: overdueTasks,
      today: todayTasks,
      upcoming: upcomingTasks,
    },
    sessions: {
      uncompletedPast,
      upcomingAndToday,
    },
    availability: {
      hasAnyEnabledWindow,
      weekly: weeklyAvailability,
      blockedSegmentsNext7Days,
    },
    preferences: {
      dailyTargetMinutes: preferences.dailyTargetMinutes,
      weeklyTargetMinutes: preferences.weeklyTargetMinutes,
      minSessionMinutes: preferences.minSessionMinutes,
      preferredSessionMinutes: preferences.preferredSessionMinutes,
      maxSessionMinutes: preferences.maxSessionMinutes,
      shortBreakMinutes: preferences.shortBreakMinutes,
      preferredStartTime: preferences.preferredStartTime,
      preferredEndTime: preferences.preferredEndTime,
      studyTimePreference: preferences.studyTimePreference,
      schedulingStrategy: preferences.schedulingStrategy,
    },
    analytics: {
      totalCompletedHours: minutesToHours(
        analytics.summary.totalCompletedMinutes,
      ),
      weekCompletedHours: minutesToHours(
        analytics.summary.weekCompletedMinutes,
      ),
      weekPlannedHours: minutesToHours(analytics.summary.weekPlannedMinutes),
      weeklyTargetPercent: analytics.summary.weeklyTargetPercent,
      overallCourseProgress: analytics.overallCourseProgress,
      averageDailyCompletedMinutes:
        analytics.summary.averageDailyCompletedMinutes,
      taskCompletionRate: analytics.summary.taskCompletionRate,
      uncompletedPastSessionsCount:
        analytics.insights.uncompletedPastSessionsCount,
      mostStudiedCourse: analytics.insights.mostStudiedCourse?.title ?? null,
      nextPredictedCompletion: analytics.insights.nextPredictedCompletion
        ? `${analytics.insights.nextPredictedCompletion.title} (${analytics.insights.nextPredictedCompletion.estimatedDate})`
        : null,
    },
  };
}
