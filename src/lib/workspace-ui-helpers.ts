import {
  computeUpcomingCourseDeadlines,
  formatDurationLabel,
} from "@/lib/course-service";
import { getLocalDaysUntil } from "@/lib/date";
import { isTaskOverdue } from "@/lib/task-service";
import type { CourseRecord } from "@/types/course";
import type {
  DateFormatPreference,
  NotificationPreferenceId,
} from "@/types/preferences";
import type { StudySessionRecord } from "@/types/study-session";
import type { TaskRecord } from "@/types/task";

export interface WorkspaceSearchResult {
  id: string;
  kind: "course" | "task";
  title: string;
  subtitle: string;
  href: string;
}

export interface WorkspaceSearchResults {
  courses: WorkspaceSearchResult[];
  tasks: WorkspaceSearchResult[];
  all: WorkspaceSearchResult[];
}

export function searchWorkspaceItems(
  query: string,
  courses: readonly CourseRecord[],
  tasks: readonly TaskRecord[],
  limitPerGroup = 5,
): WorkspaceSearchResults {
  const needle = query.trim().toLowerCase();
  if (!needle) {
    return { courses: [], tasks: [], all: [] };
  }

  const courseById = new Map(courses.map((course) => [course.id, course]));

  const matchedCourses: WorkspaceSearchResult[] = courses
    .filter((course) => {
      const haystack = [
        course.title,
        course.shortTitle,
        course.platform,
        course.category,
        course.instructor,
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(needle);
    })
    .slice(0, limitPerGroup)
    .map((course) => ({
      id: `course-${course.id}`,
      kind: "course",
      title: course.title,
      subtitle: `${course.platform} · ${course.progress}%`,
      href: `/courses/${course.id}`,
    }));

  const matchedTasks: WorkspaceSearchResult[] = tasks
    .filter((task) => {
      const linkedCourse = task.courseId
        ? courseById.get(task.courseId)?.title ?? ""
        : "";
      const haystack = [task.title, task.description, linkedCourse, task.status]
        .join(" ")
        .toLowerCase();
      return haystack.includes(needle);
    })
    .slice(0, limitPerGroup)
    .map((task) => {
      const linkedTitle = task.courseId
        ? courseById.get(task.courseId)?.shortTitle
        : undefined;
      return {
        id: `task-${task.id}`,
        kind: "task",
        title: task.title,
        subtitle: linkedTitle ? `${task.status} · ${linkedTitle}` : task.status,
        href: "/tasks",
      };
    });

  return {
    courses: matchedCourses,
    tasks: matchedTasks,
    all: [...matchedCourses, ...matchedTasks],
  };
}

export interface NotificationItem {
  id: string;
  kind: "overdue-task" | "deadline" | "today-session";
  badge: string;
  title: string;
  detail: string;
  href: string;
}

export interface BuildNotificationsInput {
  tasks: readonly TaskRecord[];
  courses: readonly CourseRecord[];
  sessions: readonly StudySessionRecord[];
  notifications: Record<NotificationPreferenceId, boolean>;
  todayDate: string;
  dateFormat: DateFormatPreference;
}

export function buildNotificationItems({
  tasks,
  courses,
  sessions,
  notifications,
  todayDate,
  dateFormat,
}: BuildNotificationsInput): NotificationItem[] {
  if (!todayDate) return [];

  const items: NotificationItem[] = [];

  if (notifications["missed-task-reminders"]) {
    const overdueTasks = tasks
      .filter((task) => isTaskOverdue(task, todayDate))
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

    for (const task of overdueTasks) {
      items.push({
        id: `overdue-${task.id}`,
        kind: "overdue-task",
        badge: "Overdue",
        title: task.title,
        detail: `Due ${task.dueDate}`,
        href: "/tasks",
      });
    }
  }

  if (notifications["deadline-reminders"]) {
    const deadlines = computeUpcomingCourseDeadlines(
      [...courses],
      todayDate,
      30,
      dateFormat,
    );
    for (const deadline of deadlines) {
      const daysLabel =
        deadline.daysLeft === 0
          ? "Due today"
          : deadline.daysLeft === 1
            ? "1 day left"
            : `${deadline.daysLeft} days left`;
      items.push({
        id: `deadline-${deadline.courseId}`,
        kind: "deadline",
        badge: "Deadline",
        title: deadline.courseTitle,
        detail: `${deadline.dueDateLabel} · ${daysLabel}`,
        href: `/courses/${deadline.courseId}`,
      });
    }
  }

  if (notifications["daily-reminders"]) {
    const todaySessions = sessions
      .filter(
        (session) =>
          session.date === todayDate && session.status === "Scheduled",
      )
      .sort((a, b) => a.startTime.localeCompare(b.startTime));

    for (const session of todaySessions) {
      items.push({
        id: `session-${session.id}`,
        kind: "today-session",
        badge: "Today",
        title: session.title,
        detail: `${session.startTime} – ${session.endTime}`,
        href: "/calendar",
      });
    }
  }

  return items;
}

/**
 * Returns scheduled sessions that are either later today (startTime > currentTimeHHmm)
 * or on future calendar dates, sorted chronologically.
 */
export function getUpcomingSessionsIncludingToday(
  sessions: readonly StudySessionRecord[],
  todayDate: string,
  currentTimeHHmm: string,
): StudySessionRecord[] {
  if (!todayDate) return [];

  return sessions
    .filter((session) => {
      if (session.status !== "Scheduled") return false;
      if (session.date > todayDate) return true;
      if (session.date === todayDate && currentTimeHHmm) {
        return session.startTime > currentTimeHHmm;
      }
      return false;
    })
    .sort((a, b) => {
      const dateCmp = a.date.localeCompare(b.date);
      if (dateCmp !== 0) return dateCmp;
      return a.startTime.localeCompare(b.startTime);
    });
}

/**
 * Local-time greeting with a neutral server fallback to avoid hydration mismatch.
 */
export function getLocalGreeting(hour: number | null): string {
  if (hour === null || !Number.isFinite(hour)) {
    return "Welcome back!";
  }
  if (hour < 12) return "Good morning!";
  if (hour < 17) return "Good afternoon!";
  return "Good evening!";
}

/**
 * Validates that a course URL uses http/https with no embedded credentials.
 */
export function isSafeExternalHttpUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }
    if (parsed.username || parsed.password) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Computes daily recommended study time from remaining known workload and days
 * left until targetDate. Never guesses unknown lesson durations.
 */
export function computeRecommendedDailyStudy(
  course: CourseRecord,
  todayDate: string,
): string {
  const allLessons = course.modules.flatMap((mod) => mod.lessons);
  const hasLessons = allLessons.length > 0;

  if (
    course.status === "Completed" ||
    (hasLessons && allLessons.every((lesson) => lesson.completed))
  ) {
    return "Completed";
  }

  const unknownRemainingCount = allLessons.filter(
    (lesson) => !lesson.completed && lesson.durationKnown === false,
  ).length;

  const remainingKnownMinutes = hasLessons
    ? allLessons
        .filter((lesson) => !lesson.completed && lesson.durationKnown !== false)
        .reduce((sum, lesson) => sum + Math.max(0, lesson.duration), 0)
    : Math.max(0, course.totalDuration - course.completedDuration);

  if (remainingKnownMinutes === 0 && unknownRemainingCount > 0) {
    return "Duration unknown";
  }

  if (remainingKnownMinutes === 0) {
    return "No remaining duration";
  }

  if (!todayDate) {
    return "—";
  }

  const daysLeft = getLocalDaysUntil(course.targetDate, todayDate);
  if (daysLeft === null) {
    return "Target date unavailable";
  }

  if (daysLeft < 0) {
    const suffix = unknownRemainingCount > 0 ? " + unknown" : "";
    return `Overdue (${formatDurationLabel(remainingKnownMinutes)}${suffix} left)`;
  }

  const effectiveDays = Math.max(1, daysLeft);
  const perDayMinutes = Math.ceil(remainingKnownMinutes / effectiveDays);
  const baseLabel = `${formatDurationLabel(perDayMinutes)} / day`;
  return unknownRemainingCount > 0 ? `${baseLabel} (+ unknown)` : baseLabel;
}
