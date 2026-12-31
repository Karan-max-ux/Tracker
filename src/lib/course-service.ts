import { format, parseISO } from "date-fns";
import {
  formatDateWithPreference,
  getDefaultTargetDate,
  getLocalDaysUntil,
} from "@/lib/date";
import type { DateFormatPreference } from "@/types/preferences";
import type {
  ComputedCourseStats,
  CourseRecord,
  CreateCourseInput,
  CreateLessonInput,
  LessonRecord,
  ModuleRecord,
  UpdateCourseInput,
  WorkspaceCourseSummary,
} from "@/types/course";
import type {
  AiRecommendation,
  CourseIconName,
  CoursePlatform,
  CourseStatus,
  UpcomingDeadline,
} from "@/types";

export const COURSES_STORAGE_KEY = "coursetrack:courses:v1";

const PLATFORM_ICON_MAP: Record<CoursePlatform, CourseIconName> = {
  "Apna College": "code-2",
  Udemy: "code-2",
  Coursera: "globe",
  YouTube: "git-branch",
  Other: "terminal",
};

export function createEntityId(prefix: string): string {
  const randomPart = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${randomPart}`;
}

export function generateCourseSlug(
  title: string,
  existingIds: string[],
): string {
  const base = title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  const safeBase = base || "course";
  if (!existingIds.includes(safeBase)) {
    return safeBase;
  }

  let suffix = 2;
  while (existingIds.includes(`${safeBase}-${suffix}`)) {
    suffix += 1;
  }
  return `${safeBase}-${suffix}`;
}

export function formatDurationLabel(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  if (safe < 60) {
    return `${safe} min`;
  }
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
}

export function minutesToHours(minutes: number): number {
  return Math.round((Math.max(0, minutes) / 60) * 10) / 10;
}

export function formatTargetDate(isoDate: string): string {
  try {
    return format(parseISO(isoDate), "MMM d, yyyy");
  } catch {
    return isoDate;
  }
}

export function formatShortTargetDate(isoDate: string): string {
  try {
    return format(parseISO(isoDate), "MMM d");
  } catch {
    return isoDate;
  }
}

export function isValidCourseUrl(value: string): boolean {
  if (!value.trim()) return true;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function calculateModuleStats(mod: ModuleRecord) {
  const totalLessons = mod.lessons.length;
  const completedLessons = mod.lessons.filter((l) => l.completed).length;
  const unknownDurationCount = mod.lessons.filter(
    (l) => l.durationKnown === false,
  ).length;
  const totalMinutes = mod.lessons.reduce(
    (sum, l) => sum + (l.durationKnown === false ? 0 : Math.max(0, l.duration)),
    0,
  );
  const completedMinutes = mod.lessons
    .filter((l) => l.completed)
    .reduce(
      (sum, l) => sum + (l.durationKnown === false ? 0 : Math.max(0, l.duration)),
      0,
    );

  return {
    totalLessons,
    completedLessons,
    unknownDurationCount,
    totalMinutes,
    completedMinutes,
    durationLabel:
      unknownDurationCount === totalLessons && totalLessons > 0
        ? "Duration unknown"
        : formatDurationLabel(totalMinutes),
  };
}

export function calculateCourseStats(
  modules: ModuleRecord[],
  fallbackTotalDuration = 0,
  explicitStatus?: CourseStatus,
): ComputedCourseStats {
  const allLessons = modules.flatMap((mod) => mod.lessons);
  const totalLessons = allLessons.length;
  const completedLessons = allLessons.filter((l) => l.completed).length;

  const lessonDurationSum = allLessons.reduce(
    (sum, l) => sum + (l.durationKnown === false ? 0 : Math.max(0, l.duration)),
    0,
  );
  const totalDuration =
    totalLessons > 0 ? lessonDurationSum : Math.max(0, fallbackTotalDuration);
  const completedDuration = allLessons
    .filter((l) => l.completed)
    .reduce(
      (sum, l) => sum + (l.durationKnown === false ? 0 : Math.max(0, l.duration)),
      0,
    );
  const remainingDuration = Math.max(0, totalDuration - completedDuration);

  const progress =
    totalDuration > 0
      ? Math.min(100, Math.round((completedDuration / totalDuration) * 100))
      : 0;

  let status: CourseStatus;
  if (totalLessons > 0 && completedLessons === totalLessons) {
    status = "Completed";
  } else if (completedLessons > 0) {
    status = explicitStatus === "Paused" ? "Paused" : "In Progress";
  } else if (explicitStatus === "Paused") {
    status = "Paused";
  } else {
    status = "Not Started";
  }

  return {
    totalDuration,
    completedDuration,
    remainingDuration,
    totalLessons,
    completedLessons,
    progress,
    status,
  };
}

export function recalculateCourse(
  course: CourseRecord,
  options?: { preservePaused?: boolean },
): CourseRecord {
  const sortedModules = [...course.modules]
    .sort((a, b) => a.order - b.order)
    .map((mod, index) => ({ ...mod, order: index }));

  const fallbackTotal =
    sortedModules.flatMap((m) => m.lessons).length === 0
      ? course.totalDuration
      : 0;

  const stats = calculateCourseStats(
    sortedModules,
    fallbackTotal,
    options?.preservePaused ? course.status : undefined,
  );

  return {
    ...course,
    modules: sortedModules,
    totalDuration: stats.totalDuration,
    completedDuration: stats.completedDuration,
    progress: stats.progress,
    status: stats.status,
  };
}

export function getCourseLessonCounts(course: CourseRecord) {
  const allLessons = course.modules.flatMap((mod) => mod.lessons);
  const totalLessons = allLessons.length;
  const completedLessons = allLessons.filter((l) => l.completed).length;
  return {
    totalLessons,
    completedLessons,
    remainingLessons: Math.max(0, totalLessons - completedLessons),
  };
}

export function getCourseBadgeText(course: CourseRecord): string {
  if (course.status === "Completed") return "Completed";
  if (course.isUrgent) return "Urgent";
  return course.status;
}

export function getCourseActionLabel(
  course: CourseRecord,
): "Open" | "Review" | "Start" {
  if (course.status === "Completed") return "Review";
  if (course.status === "Not Started") return "Start";
  return "Open";
}

export function computeWorkspaceSummary(
  courses: CourseRecord[],
): WorkspaceCourseSummary {
  const totalCourses = courses.length;
  const active = courses.filter((c) => c.status === "In Progress");
  const completedCourses = courses.filter(
    (c) => c.status === "Completed",
  ).length;

  const totalRemainingMinutes = courses.reduce(
    (sum, c) => sum + Math.max(0, c.totalDuration - c.completedDuration),
    0,
  );
  const activeRemainingMinutes = active.reduce(
    (sum, c) => sum + Math.max(0, c.totalDuration - c.completedDuration),
    0,
  );

  const totalMinutes = courses.reduce((sum, c) => sum + c.totalDuration, 0);
  const completedMinutes = courses.reduce(
    (sum, c) => sum + c.completedDuration,
    0,
  );
  const overallProgress =
    totalMinutes > 0
      ? Math.min(100, Math.round((completedMinutes / totalMinutes) * 100))
      : 0;

  return {
    totalCourses,
    activeCourses: active.length,
    completedCourses,
    totalRemainingHours: minutesToHours(totalRemainingMinutes),
    activeRemainingHours: minutesToHours(activeRemainingMinutes),
    overallProgress,
  };
}

/**
 * Computes live upcoming course deadlines within [0, maxDays] local calendar days.
 * Excludes completed courses and past/expired target dates.
 */
export function computeUpcomingCourseDeadlines(
  courses: CourseRecord[],
  referenceDate: string,
  maxDays = 30,
  dateFormat: DateFormatPreference = "mmm",
): UpcomingDeadline[] {
  if (!referenceDate) return [];

  return courses
    .filter((course) => course.status !== "Completed")
    .map((course) => {
      const daysLeft = getLocalDaysUntil(course.targetDate, referenceDate);
      return { course, daysLeft };
    })
    .filter(
      (item): item is { course: CourseRecord; daysLeft: number } =>
        item.daysLeft !== null &&
        item.daysLeft >= 0 &&
        item.daysLeft <= maxDays,
    )
    .sort((a, b) => a.daysLeft - b.daysLeft || a.course.title.localeCompare(b.course.title))
    .map(({ course, daysLeft }) => {
      const isUrgent =
        Boolean(course.isUrgent) ||
        course.priority === "Urgent" ||
        daysLeft <= 7;

      return {
        id: `deadline-${course.id}`,
        courseId: course.id,
        courseTitle: course.title,
        priority: isUrgent ? "Urgent" : "Medium",
        dueDateLabel: formatDateWithPreference(course.targetDate, dateFormat),
        daysLeft,
        progress: course.progress,
      };
    });
}

/**
 * Derives a deterministic study focus recommendation from live courses and user preferences.
 * Never makes an external AI call and never references hardcoded course names.
 */
export function computeDashboardRecommendation(
  courses: CourseRecord[],
  preferredSessionMinutes: number,
): AiRecommendation {
  if (courses.length === 0) {
    return {
      title: "Add Your First Course",
      subtitle: "Get started",
      message:
        "Create a course to track lesson progress, target deadlines, and focused study sessions.",
      ctaLabel: "Add Course",
      ctaHref: "/courses/new",
    };
  }

  const active = courses.filter((course) => course.status === "In Progress");
  const notStarted = courses.filter(
    (course) => course.status === "Not Started",
  );
  const candidates = active.length > 0 ? active : notStarted;

  if (candidates.length === 0) {
    const hasPaused = courses.some((course) => course.status === "Paused");
    if (hasPaused) {
      return {
        title: "Resume a Paused Course",
        subtitle: "No active courses",
        message:
          "All remaining courses are currently paused. Resume one whenever you are ready to continue.",
        ctaLabel: "View My Courses",
        ctaHref: "/courses",
      };
    }

    return {
      title: "All Courses Completed",
      subtitle: "Great work",
      message:
        "Every course in your workspace is complete. Review finished material or add a new course.",
      ctaLabel: "Add Course",
      ctaHref: "/courses/new",
    };
  }

  const chosen = [...candidates].sort((a, b) => {
    const remA = Math.max(0, a.totalDuration - a.completedDuration);
    const remB = Math.max(0, b.totalDuration - b.completedDuration);
    if (remB !== remA) return remB - remA;
    if (Boolean(b.isUrgent) !== Boolean(a.isUrgent)) {
      return b.isUrgent ? 1 : -1;
    }
    return a.targetDate.localeCompare(b.targetDate);
  })[0];

  const remainingHours = minutesToHours(
    Math.max(0, chosen.totalDuration - chosen.completedDuration),
  );
  const priorityLabel = chosen.isUrgent
    ? "Urgent"
    : `${chosen.priority} priority`;
  const sessionLabel =
    preferredSessionMinutes > 0
      ? `${preferredSessionMinutes} min suggested`
      : "Focused session suggested";

  return {
    title: `Prioritize ${chosen.shortTitle}`,
    subtitle: `${sessionLabel} · ${priorityLabel}`,
    message: `${chosen.title} has ${remainingHours}h remaining. Consider completing one focused session today before starting another course.`,
    ctaLabel: "Open Course",
    ctaHref: `/courses/${chosen.id}`,
  };
}

export function createCourseRecord(
  input: CreateCourseInput,
  existingCourses: CourseRecord[],
): CourseRecord {
  const id = generateCourseSlug(
    input.title,
    existingCourses.map((c) => c.id),
  );

  const modules: ModuleRecord[] = (input.modules ?? [])
    .filter((mod) => mod.title.trim() !== "")
    .map((mod, modIndex) => ({
      id: createEntityId("mod"),
      title: mod.title.trim(),
      order: modIndex,
      defaultOpen: modIndex === 0,
      lessons: (mod.lessons ?? [])
        .filter((lesson) => lesson.title.trim() !== "")
        .map((lesson) => {
          const isUnknownDuration = lesson.durationKnown === false;
          const record: LessonRecord = {
            id: createEntityId("les"),
            title: lesson.title.trim(),
            duration: isUnknownDuration
              ? 0
              : Math.max(1, Math.round(lesson.duration || 30)),
            type: lesson.type ?? "Video",
            completed: false,
            completedAt: null,
            statusLabel: "Not started",
          };
          if (isUnknownDuration) {
            record.durationKnown = false;
          }
          if (lesson.chapter?.trim()) {
            record.chapter = lesson.chapter.trim();
          }
          if (lesson.externalId?.trim()) {
            record.externalId = lesson.externalId.trim();
          }
          if (lesson.sourceUrl?.trim() && isValidCourseUrl(lesson.sourceUrl)) {
            record.sourceUrl = lesson.sourceUrl.trim();
          }
          return record;
        }),
    }));

  const estimatedMinutes = Math.max(
    0,
    Math.round((input.estimatedHours ?? 0) * 60),
  );
  const safeThumbnail =
    input.thumbnail?.trim() && isValidCourseUrl(input.thumbnail)
      ? input.thumbnail.trim()
      : "";

  const baseCourse: CourseRecord = {
    id,
    title: input.title.trim(),
    shortTitle: input.title.trim(),
    description: input.description.trim(),
    category: input.category?.trim() || "General",
    platform: input.platform,
    courseUrl: input.courseUrl?.trim() || "",
    thumbnail: safeThumbnail,
    instructor: input.instructor?.trim() || "Self-paced",
    totalDuration: estimatedMinutes,
    completedDuration: 0,
    progress: 0,
    status: "Not Started",
    priority: input.priority ?? "Medium",
    targetDate: input.targetDate || getDefaultTargetDate(),
    createdAt: new Date().toISOString(),
    icon: PLATFORM_ICON_MAP[input.platform],
    modules,
    assignments: [],
  };

  return recalculateCourse(baseCourse);
}

export function updateCourseInList(
  courses: CourseRecord[],
  courseId: string,
  patch: UpdateCourseInput,
): CourseRecord[] {
  return courses.map((course) => {
    if (course.id !== courseId) return course;
    const hasLessons = course.modules.some((mod) => mod.lessons.length > 0);
    const updated: CourseRecord = {
      ...course,
      ...patch,
      title: patch.title !== undefined ? patch.title.trim() : course.title,
      shortTitle:
        patch.title !== undefined ? patch.title.trim() : course.shortTitle,
      description:
        patch.description !== undefined
          ? patch.description.trim()
          : course.description,
      courseUrl:
        patch.courseUrl !== undefined
          ? patch.courseUrl.trim()
          : course.courseUrl,
      instructor:
        patch.instructor !== undefined
          ? patch.instructor.trim() || "Self-paced"
          : course.instructor,
      category:
        patch.category !== undefined
          ? patch.category.trim() || "General"
          : course.category,
      targetDate:
        patch.targetDate !== undefined && patch.targetDate.trim()
          ? patch.targetDate.trim()
          : course.targetDate,
      totalDuration:
        !hasLessons &&
        patch.totalDuration !== undefined &&
        Number.isFinite(patch.totalDuration) &&
        patch.totalDuration >= 0
          ? Math.round(patch.totalDuration)
          : course.totalDuration,
      icon:
        patch.platform !== undefined
          ? PLATFORM_ICON_MAP[patch.platform]
          : course.icon,
    };
    const preservePaused =
      patch.status === "Paused" ||
      (patch.status === undefined && course.status === "Paused");
    return recalculateCourse(updated, { preservePaused });
  });
}

export function deleteCourseFromList(
  courses: CourseRecord[],
  courseId: string,
): CourseRecord[] {
  return courses.filter((course) => course.id !== courseId);
}

export function addModuleToCourse(
  courses: CourseRecord[],
  courseId: string,
  title: string,
): CourseRecord[] {
  const trimmed = title.trim();
  if (!trimmed) return courses;

  return courses.map((course) => {
    if (course.id !== courseId) return course;
    const nextModule: ModuleRecord = {
      id: createEntityId("mod"),
      title: trimmed,
      order: course.modules.length,
      defaultOpen: true,
      lessons: [],
    };
    return recalculateCourse({
      ...course,
      modules: [...course.modules, nextModule],
    });
  });
}

export function deleteModuleFromCourse(
  courses: CourseRecord[],
  courseId: string,
  moduleId: string,
): CourseRecord[] {
  return courses.map((course) => {
    if (course.id !== courseId) return course;
    return recalculateCourse({
      ...course,
      modules: course.modules.filter((mod) => mod.id !== moduleId),
    });
  });
}

export function addLessonToModule(
  courses: CourseRecord[],
  courseId: string,
  moduleId: string,
  input: CreateLessonInput,
): CourseRecord[] {
  const trimmedTitle = input.title.trim();
  if (!trimmedTitle) return courses;

  const isUnknownDuration = input.durationKnown === false;
  const newLesson: LessonRecord = {
    id: createEntityId("les"),
    title: trimmedTitle,
    duration: isUnknownDuration
      ? 0
      : Math.max(1, Math.round(input.duration || 30)),
    type: input.type ?? "Video",
    completed: false,
    completedAt: null,
    statusLabel: "Not started",
  };
  if (isUnknownDuration) {
    newLesson.durationKnown = false;
  }
  if (input.chapter?.trim()) {
    newLesson.chapter = input.chapter.trim();
  }
  if (input.externalId?.trim()) {
    newLesson.externalId = input.externalId.trim();
  }
  if (input.sourceUrl?.trim() && isValidCourseUrl(input.sourceUrl)) {
    newLesson.sourceUrl = input.sourceUrl.trim();
  }

  return courses.map((course) => {
    if (course.id !== courseId) return course;
    return recalculateCourse({
      ...course,
      modules: course.modules.map((mod) =>
        mod.id === moduleId
          ? { ...mod, lessons: [...mod.lessons, newLesson] }
          : mod,
      ),
    });
  });
}

export function deleteLessonFromModule(
  courses: CourseRecord[],
  courseId: string,
  moduleId: string,
  lessonId: string,
): CourseRecord[] {
  return courses.map((course) => {
    if (course.id !== courseId) return course;
    return recalculateCourse({
      ...course,
      modules: course.modules.map((mod) =>
        mod.id === moduleId
          ? { ...mod, lessons: mod.lessons.filter((l) => l.id !== lessonId) }
          : mod,
      ),
    });
  });
}

export function toggleLessonInCourse(
  courses: CourseRecord[],
  courseId: string,
  moduleId: string,
  lessonId: string,
): CourseRecord[] {
  return courses.map((course) => {
    if (course.id !== courseId) return course;
    return recalculateCourse({
      ...course,
      modules: course.modules.map((mod) => {
        if (mod.id !== moduleId) return mod;
        return {
          ...mod,
          lessons: mod.lessons.map((lesson) => {
            if (lesson.id !== lessonId) return lesson;
            const completed = !lesson.completed;
            return {
              ...lesson,
              completed,
              completedAt: completed ? new Date().toISOString() : null,
              statusLabel: completed ? "Completed" : "Not started",
            };
          }),
        };
      }),
    });
  });
}

export function isCourseRecordArray(value: unknown): value is CourseRecord[] {
  if (!Array.isArray(value)) return false;

  return value.every((item) => {
    if (!item || typeof item !== "object") return false;
    const candidate = item as Record<string, unknown>;
    return (
      typeof candidate.id === "string" &&
      typeof candidate.title === "string" &&
      typeof candidate.platform === "string" &&
      typeof candidate.status === "string" &&
      typeof candidate.totalDuration === "number" &&
      typeof candidate.completedDuration === "number" &&
      typeof candidate.progress === "number" &&
      Array.isArray(candidate.modules)
    );
  });
}
