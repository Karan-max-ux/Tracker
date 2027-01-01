import "server-only";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import {
  calculateCourseStats,
  generateCourseSlug,
  isValidCourseUrl,
} from "@/lib/course-service";
import { getDefaultTargetDate } from "@/lib/date";
import {
  detectCoursePlatformUrl,
  findDuplicateCourse,
  findDuplicateOnCourseEdit,
} from "@/lib/integrations/url-detector";
import { ApiServiceError } from "@/lib/server/api-utils";
import { getAccountLimits } from "@/lib/server/limits";
import type {
  CourseAssignment,
  CourseIconName,
  CoursePlatform,
  CourseScheduleSummary,
  CourseStatus,
  LessonType,
  PriorityLevel,
} from "@/types";
import type {
  CourseRecord,
  CreateCourseInput,
  CreateLessonInput,
  LessonRecord,
  ModuleRecord,
  UpdateCourseInput,
} from "@/types/course";

type DbClient = PrismaClient | Prisma.TransactionClient;

const PLATFORM_ICON_MAP: Record<CoursePlatform, CourseIconName> = {
  "Apna College": "code-2",
  Udemy: "code-2",
  Coursera: "globe",
  YouTube: "git-branch",
  Other: "terminal",
};

const COURSE_INCLUDE = {
  modules: {
    orderBy: { order: "asc" as const },
    include: {
      lessons: {
        orderBy: { order: "asc" as const },
      },
    },
  },
};

type CourseWithRelations = Prisma.CourseGetPayload<{
  include: typeof COURSE_INCLUDE;
}>;

export function mapDbCourseToRecord(row: CourseWithRelations): CourseRecord {
  const modules: ModuleRecord[] = row.modules.map((mod) => ({
    id: mod.id,
    title: mod.title,
    order: mod.order,
    defaultOpen: mod.defaultOpen,
    lessons: mod.lessons.map((lesson) => {
      const record: LessonRecord = {
        id: lesson.id,
        title: lesson.title,
        duration: lesson.durationKnown ? lesson.duration : 0,
        completed: lesson.completed,
        completedAt: lesson.completedAt ? lesson.completedAt.toISOString() : null,
        type: lesson.type as LessonType,
      };
      if (lesson.chapter) record.chapter = lesson.chapter;
      if (!lesson.durationKnown) record.durationKnown = false;
      if (lesson.externalId) record.externalId = lesson.externalId;
      if (lesson.sourceUrl) record.sourceUrl = lesson.sourceUrl;
      if (lesson.statusLabel) record.statusLabel = lesson.statusLabel;
      return record;
    }),
  }));

  const hasLessons = modules.some((mod) => mod.lessons.length > 0);
  const liveStats = calculateCourseStats(
    modules,
    hasLessons ? 0 : row.totalDuration,
    row.status as CourseStatus,
  );

  const record: CourseRecord = {
    id: row.id,
    title: row.title,
    shortTitle: row.shortTitle,
    description: row.description,
    category: row.category,
    platform: row.platform as CoursePlatform,
    courseUrl: row.courseUrl,
    thumbnail: row.thumbnail,
    instructor: row.instructor,
    totalDuration: liveStats.totalDuration,
    completedDuration: liveStats.completedDuration,
    progress: liveStats.progress,
    status: liveStats.status,
    priority: row.priority as PriorityLevel,
    targetDate: row.targetDate,
    createdAt: row.createdAt.toISOString(),
    icon: row.icon as CourseIconName,
    isUrgent: row.isUrgent,
    modules,
  };

  if (row.legacyScheduleJson && typeof row.legacyScheduleJson === "object") {
    record.schedule = row.legacyScheduleJson as unknown as CourseScheduleSummary;
  }
  if (Array.isArray(row.legacyAssignmentsJson)) {
    record.assignments =
      row.legacyAssignmentsJson as unknown as CourseAssignment[];
  }

  return record;
}

/**
 * Resolves a course strictly within the user's data using old-link lookup
 * order: slug -> id -> clientId. Never leaks records belonging to other users.
 */
export async function resolveUserCourseRow(
  client: DbClient,
  userId: string,
  identifier: string,
): Promise<CourseWithRelations | null> {
  const bySlug = await client.course.findFirst({
    where: { userId, slug: identifier },
    include: COURSE_INCLUDE,
  });
  if (bySlug) return bySlug;

  const byId = await client.course.findFirst({
    where: { userId, id: identifier },
    include: COURSE_INCLUDE,
  });
  if (byId) return byId;

  return client.course.findFirst({
    where: { userId, clientId: identifier },
    include: COURSE_INCLUDE,
  });
}

async function recalculateAndPersistCourse(
  tx: Prisma.TransactionClient,
  userId: string,
  courseId: string,
  options?: { explicitStatus?: CourseStatus; fallbackTotalDuration?: number },
): Promise<CourseWithRelations> {
  const full = await tx.course.findFirst({
    where: { id: courseId, userId },
    include: COURSE_INCLUDE,
  });
  if (!full) {
    throw new ApiServiceError(404, "NOT_FOUND", "Course not found.");
  }

  const record = mapDbCourseToRecord(full);
  const allLessonsCount = record.modules.reduce(
    (sum, mod) => sum + mod.lessons.length,
    0,
  );
  const fallback =
    allLessonsCount === 0
      ? (options?.fallbackTotalDuration ?? record.totalDuration)
      : 0;
  const stats = calculateCourseStats(
    record.modules,
    fallback,
    options?.explicitStatus,
  );

  return tx.course.update({
    where: { id: full.id },
    data: {
      totalDuration: stats.totalDuration,
      completedDuration: stats.completedDuration,
      progress: stats.progress,
      status: stats.status,
    },
    include: COURSE_INCLUDE,
  });
}

function normalizeCanonicalUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  const detected = detectCoursePlatformUrl(trimmed);
  return detected.valid ? detected.canonicalUrl : null;
}

export async function listCoursesForUser(
  prisma: PrismaClient,
  userId: string,
): Promise<CourseRecord[]> {
  const rows = await prisma.course.findMany({
    where: { userId },
    include: COURSE_INCLUDE,
    orderBy: { createdAt: "desc" },
  });
  return rows.map(mapDbCourseToRecord);
}

export async function getCourseForUser(
  prisma: PrismaClient,
  userId: string,
  identifier: string,
): Promise<CourseRecord | null> {
  const row = await resolveUserCourseRow(prisma, userId, identifier);
  return row ? mapDbCourseToRecord(row) : null;
}

export async function createCourseForUser(
  prisma: PrismaClient,
  userId: string,
  input: CreateCourseInput & { allowDuplicateUrl?: boolean },
): Promise<CourseRecord> {
  const rawUrl = input.courseUrl?.trim() ?? "";
  const detected = rawUrl ? detectCoursePlatformUrl(rawUrl) : null;
  const canonicalUrl = detected?.valid ? detected.canonicalUrl : null;

  const created = await prisma.$transaction(async (tx) => {
    const limits = getAccountLimits();
    const existingRows = await tx.course.findMany({
      where: { userId },
      include: COURSE_INCLUDE,
    });
    if (existingRows.length >= limits.maxCoursesPerUser) {
      throw new ApiServiceError(
        403,
        "LIMIT_REACHED",
        `You have reached the maximum of ${limits.maxCoursesPerUser} courses per account. Delete an existing course before adding another.`,
      );
    }
    const existingRecords = existingRows.map(mapDbCourseToRecord);

    // Block duplicate course URLs on create unless explicitly confirmed.
    // Database canonicalUrl stays non-unique so confirmed copies coexist.
    if (detected?.valid && !input.allowDuplicateUrl) {
      const duplicate = findDuplicateCourse(detected, existingRecords);
      if (duplicate) {
        throw new ApiServiceError(
          409,
          "DUPLICATE_COURSE",
          `A course with this URL already exists: "${duplicate.courseTitle}". Confirm allowDuplicateUrl to create another copy.`,
          {
            details: {
              matchedCourseId: duplicate.courseId,
              matchedCourseTitle: duplicate.courseTitle,
              reason: duplicate.reason,
            },
          },
        );
      }
    }

    const slug = generateCourseSlug(
      input.title,
      existingRows.map((c) => c.slug),
    );

    const normalizedModules: ModuleRecord[] = (input.modules ?? [])
      .filter((mod) => mod.title.trim().length > 0)
      .map((mod, modIndex) => ({
        id: `tmp-mod-${modIndex}`,
        title: mod.title.trim(),
        order: modIndex,
        defaultOpen: modIndex === 0,
        lessons: (mod.lessons ?? [])
          .filter((lesson) => lesson.title.trim().length > 0)
          .map((lesson, lesIndex) => {
            const isUnknown = lesson.durationKnown === false;
            return {
              id: `tmp-les-${modIndex}-${lesIndex}`,
              title: lesson.title.trim(),
              chapter: lesson.chapter?.trim() || undefined,
              duration: isUnknown
                ? 0
                : Math.max(1, Math.round(lesson.duration || 30)),
              durationKnown: isUnknown ? false : undefined,
              externalId: lesson.externalId?.trim() || undefined,
              sourceUrl:
                lesson.sourceUrl?.trim() && isValidCourseUrl(lesson.sourceUrl)
                  ? lesson.sourceUrl.trim()
                  : undefined,
              type: lesson.type ?? "Video",
              completed: false,
              completedAt: null,
              statusLabel: "Not started",
            };
          }),
      }));

    if (normalizedModules.length > limits.maxModulesPerCourse) {
      throw new ApiServiceError(
        400,
        "LIMIT_REACHED",
        `Each course can have at most ${limits.maxModulesPerCourse} modules.`,
      );
    }
    const totalLessonsInCourse = normalizedModules.reduce(
      (sum, m) => sum + m.lessons.length,
      0,
    );
    if (totalLessonsInCourse > limits.maxLessonsPerCourse) {
      throw new ApiServiceError(
        400,
        "LIMIT_REACHED",
        `Each course can have at most ${limits.maxLessonsPerCourse} lessons.`,
      );
    }

    const estimatedMinutes = Math.max(
      0,
      Math.round((input.estimatedHours ?? 0) * 60),
    );
    const stats = calculateCourseStats(normalizedModules, estimatedMinutes);
    const safeThumbnail =
      input.thumbnail?.trim() && isValidCourseUrl(input.thumbnail)
        ? input.thumbnail.trim()
        : "";

    return tx.course.create({
      data: {
        userId,
        slug,
        title: input.title.trim(),
        shortTitle: input.title.trim(),
        description: input.description?.trim() ?? "",
        category: input.category?.trim() || "General",
        platform: input.platform,
        courseUrl: rawUrl,
        canonicalUrl,
        thumbnail: safeThumbnail,
        instructor: input.instructor?.trim() || "Self-paced",
        totalDuration: stats.totalDuration,
        completedDuration: stats.completedDuration,
        progress: stats.progress,
        status: stats.status,
        priority: input.priority ?? "Medium",
        targetDate: input.targetDate || getDefaultTargetDate(),
        icon: PLATFORM_ICON_MAP[input.platform],
        modules: {
          create: normalizedModules.map((mod) => ({
            userId,
            title: mod.title,
            order: mod.order,
            defaultOpen: Boolean(mod.defaultOpen),
            lessons: {
              create: mod.lessons.map((lesson, lessonIndex) => ({
                userId,
                title: lesson.title,
                chapter: lesson.chapter ?? null,
                order: lessonIndex,
                duration: lesson.duration,
                durationKnown: lesson.durationKnown !== false,
                externalId: lesson.externalId ?? null,
                sourceUrl: lesson.sourceUrl ?? null,
                type: lesson.type,
                statusLabel: lesson.statusLabel ?? "Not started",
                completed: false,
                completedAt: null,
              })),
            },
          })),
        },
      },
      include: COURSE_INCLUDE,
    });
  });

  return mapDbCourseToRecord(created);
}

export async function updateCourseForUser(
  prisma: PrismaClient,
  userId: string,
  identifier: string,
  patch: UpdateCourseInput,
): Promise<CourseRecord> {
  const updated = await prisma.$transaction(async (tx) => {
    const existingRow = await resolveUserCourseRow(tx, userId, identifier);
    if (!existingRow) {
      throw new ApiServiceError(404, "NOT_FOUND", "Course not found.");
    }

    if (patch.courseUrl !== undefined) {
      const allRows = await tx.course.findMany({
        where: { userId },
        include: COURSE_INCLUDE,
      });
      const duplicate = findDuplicateOnCourseEdit(
        patch.courseUrl,
        existingRow.courseUrl,
        existingRow.id,
        allRows.map(mapDbCourseToRecord),
      );
      if (duplicate) {
        throw new ApiServiceError(
          409,
          "DUPLICATE_COURSE",
          `Another course already uses this URL: "${duplicate.courseTitle}".`,
          {
            details: {
              matchedCourseId: duplicate.courseId,
              matchedCourseTitle: duplicate.courseTitle,
              reason: duplicate.reason,
            },
          },
        );
      }
    }

    const hasLessons = existingRow.modules.some((m) => m.lessons.length > 0);
    const nextUrl =
      patch.courseUrl !== undefined
        ? patch.courseUrl.trim()
        : existingRow.courseUrl;
    const nextPlatform = (patch.platform ??
      existingRow.platform) as CoursePlatform;

    const nextTotalDuration =
      !hasLessons &&
      patch.totalDuration !== undefined &&
      Number.isFinite(patch.totalDuration) &&
      patch.totalDuration >= 0
        ? Math.round(patch.totalDuration)
        : existingRow.totalDuration;

    const preservePaused =
      patch.status === "Paused" ||
      (patch.status === undefined && existingRow.status === "Paused");

    await tx.course.update({
      where: { id: existingRow.id },
      data: {
        title:
          patch.title !== undefined ? patch.title.trim() : existingRow.title,
        shortTitle:
          patch.title !== undefined
            ? patch.title.trim()
            : existingRow.shortTitle,
        description:
          patch.description !== undefined
            ? patch.description.trim()
            : existingRow.description,
        category:
          patch.category !== undefined
            ? patch.category.trim() || "General"
            : existingRow.category,
        platform: nextPlatform,
        courseUrl: nextUrl,
        canonicalUrl:
          patch.courseUrl !== undefined
            ? normalizeCanonicalUrl(nextUrl)
            : existingRow.canonicalUrl,
        instructor:
          patch.instructor !== undefined
            ? patch.instructor.trim() || "Self-paced"
            : existingRow.instructor,
        priority: patch.priority ?? existingRow.priority,
        targetDate: patch.targetDate ?? existingRow.targetDate,
        icon: PLATFORM_ICON_MAP[nextPlatform],
        totalDuration: nextTotalDuration,
      },
    });

    return recalculateAndPersistCourse(tx, userId, existingRow.id, {
      explicitStatus: preservePaused ? "Paused" : undefined,
      fallbackTotalDuration: nextTotalDuration,
    });
  });

  return mapDbCourseToRecord(updated);
}

export async function deleteCourseForUser(
  prisma: PrismaClient,
  userId: string,
  identifier: string,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const existing = await resolveUserCourseRow(tx, userId, identifier);
    if (!existing) {
      throw new ApiServiceError(404, "NOT_FOUND", "Course not found.");
    }
    await tx.course.delete({ where: { id: existing.id } });
  });
}

export async function addModuleForUser(
  prisma: PrismaClient,
  userId: string,
  courseIdentifier: string,
  input: { title: string; lessons?: CreateLessonInput[] },
): Promise<CourseRecord> {
  const updated = await prisma.$transaction(async (tx) => {
    const course = await resolveUserCourseRow(tx, userId, courseIdentifier);
    if (!course) {
      throw new ApiServiceError(404, "NOT_FOUND", "Course not found.");
    }

    const limits = getAccountLimits();
    if (course.modules.length >= limits.maxModulesPerCourse) {
      throw new ApiServiceError(
        403,
        "LIMIT_REACHED",
        `This course has reached the maximum of ${limits.maxModulesPerCourse} modules.`,
      );
    }

    const lessonsToCreate = (input.lessons ?? []).filter(
      (l) => l.title.trim().length > 0,
    );
    const existingLessonCount = course.modules.reduce(
      (sum, m) => sum + m.lessons.length,
      0,
    );
    if (existingLessonCount + lessonsToCreate.length > limits.maxLessonsPerCourse) {
      throw new ApiServiceError(
        403,
        "LIMIT_REACHED",
        `Each course can have at most ${limits.maxLessonsPerCourse} lessons.`,
      );
    }

    await tx.courseModule.create({
      data: {
        courseId: course.id,
        userId,
        title: input.title.trim(),
        order: course.modules.length,
        defaultOpen: true,
        lessons: {
          create: lessonsToCreate.map((lesson, idx) => {
            const isUnknown = lesson.durationKnown === false;
            return {
              userId,
              title: lesson.title.trim(),
              chapter: lesson.chapter?.trim() || null,
              order: idx,
              duration: isUnknown
                ? 0
                : Math.max(1, Math.round(lesson.duration || 30)),
              durationKnown: !isUnknown,
              externalId: lesson.externalId?.trim() || null,
              sourceUrl:
                lesson.sourceUrl?.trim() && isValidCourseUrl(lesson.sourceUrl)
                  ? lesson.sourceUrl.trim()
                  : null,
              type: lesson.type ?? "Video",
              statusLabel: "Not started",
              completed: false,
              completedAt: null,
            };
          }),
        },
      },
    });

    return recalculateAndPersistCourse(tx, userId, course.id, {
      explicitStatus: course.status === "Paused" ? "Paused" : undefined,
    });
  });

  return mapDbCourseToRecord(updated);
}

export async function deleteModuleForUser(
  prisma: PrismaClient,
  userId: string,
  courseIdentifier: string,
  moduleId: string,
): Promise<CourseRecord> {
  const updated = await prisma.$transaction(async (tx) => {
    const course = await resolveUserCourseRow(tx, userId, courseIdentifier);
    if (!course) {
      throw new ApiServiceError(404, "NOT_FOUND", "Course not found.");
    }

    const target = course.modules.find((m) => m.id === moduleId);
    if (!target) {
      throw new ApiServiceError(404, "NOT_FOUND", "Module not found.");
    }

    await tx.courseModule.delete({ where: { id: target.id } });

    const remaining = course.modules.filter((m) => m.id !== target.id);
    for (let i = 0; i < remaining.length; i += 1) {
      if (remaining[i].order !== i) {
        await tx.courseModule.update({
          where: { id: remaining[i].id },
          data: { order: i },
        });
      }
    }

    return recalculateAndPersistCourse(tx, userId, course.id, {
      explicitStatus: course.status === "Paused" ? "Paused" : undefined,
    });
  });

  return mapDbCourseToRecord(updated);
}

export async function addLessonForUser(
  prisma: PrismaClient,
  userId: string,
  courseIdentifier: string,
  moduleId: string,
  input: CreateLessonInput,
): Promise<CourseRecord> {
  const updated = await prisma.$transaction(async (tx) => {
    const course = await resolveUserCourseRow(tx, userId, courseIdentifier);
    if (!course) {
      throw new ApiServiceError(404, "NOT_FOUND", "Course not found.");
    }

    const targetModule = course.modules.find((m) => m.id === moduleId);
    if (!targetModule) {
      throw new ApiServiceError(404, "NOT_FOUND", "Module not found.");
    }

    const limits = getAccountLimits();
    const existingLessonCount = course.modules.reduce(
      (sum, m) => sum + m.lessons.length,
      0,
    );
    if (existingLessonCount >= limits.maxLessonsPerCourse) {
      throw new ApiServiceError(
        403,
        "LIMIT_REACHED",
        `This course has reached the maximum of ${limits.maxLessonsPerCourse} lessons.`,
      );
    }

    const isUnknown = input.durationKnown === false;
    await tx.courseLesson.create({
      data: {
        moduleId: targetModule.id,
        userId,
        title: input.title.trim(),
        chapter: input.chapter?.trim() || null,
        order: targetModule.lessons.length,
        duration: isUnknown
          ? 0
          : Math.max(1, Math.round(input.duration || 30)),
        durationKnown: !isUnknown,
        externalId: input.externalId?.trim() || null,
        sourceUrl:
          input.sourceUrl?.trim() && isValidCourseUrl(input.sourceUrl)
            ? input.sourceUrl.trim()
            : null,
        type: input.type ?? "Video",
        statusLabel: "Not started",
        completed: false,
        completedAt: null,
      },
    });

    return recalculateAndPersistCourse(tx, userId, course.id, {
      explicitStatus: course.status === "Paused" ? "Paused" : undefined,
    });
  });

  return mapDbCourseToRecord(updated);
}

export async function updateLessonForUser(
  prisma: PrismaClient,
  userId: string,
  courseIdentifier: string,
  moduleId: string,
  lessonId: string,
  patch: {
    title?: string;
    chapter?: string | null;
    duration?: number;
    durationKnown?: boolean;
    type?: LessonType;
    sourceUrl?: string | null;
    externalId?: string | null;
    completed?: boolean;
  },
): Promise<CourseRecord> {
  const updated = await prisma.$transaction(async (tx) => {
    const course = await resolveUserCourseRow(tx, userId, courseIdentifier);
    if (!course) {
      throw new ApiServiceError(404, "NOT_FOUND", "Course not found.");
    }

    const targetModule = course.modules.find((m) => m.id === moduleId);
    if (!targetModule) {
      throw new ApiServiceError(404, "NOT_FOUND", "Module not found.");
    }

    const targetLesson = targetModule.lessons.find((l) => l.id === lessonId);
    if (!targetLesson) {
      throw new ApiServiceError(404, "NOT_FOUND", "Lesson not found.");
    }

    const nextDurationKnown =
      patch.durationKnown !== undefined
        ? patch.durationKnown
        : targetLesson.durationKnown;

    const nextDuration = !nextDurationKnown
      ? 0
      : patch.duration !== undefined
        ? Math.max(1, Math.round(patch.duration || 30))
        : targetLesson.duration;

    const nextCompleted =
      patch.completed !== undefined ? patch.completed : targetLesson.completed;
    const nextCompletedAt =
      patch.completed === undefined
        ? targetLesson.completedAt
        : nextCompleted
          ? (targetLesson.completedAt ?? new Date())
          : null;

    await tx.courseLesson.update({
      where: { id: targetLesson.id },
      data: {
        title:
          patch.title !== undefined ? patch.title.trim() : targetLesson.title,
        chapter:
          patch.chapter === null
            ? null
            : patch.chapter !== undefined
              ? patch.chapter.trim() || null
              : targetLesson.chapter,
        durationKnown: nextDurationKnown,
        duration: nextDuration,
        type: patch.type ?? targetLesson.type,
        sourceUrl:
          patch.sourceUrl === null
            ? null
            : patch.sourceUrl !== undefined
              ? patch.sourceUrl.trim() || null
              : targetLesson.sourceUrl,
        externalId:
          patch.externalId === null
            ? null
            : patch.externalId !== undefined
              ? patch.externalId.trim() || null
              : targetLesson.externalId,
        completed: nextCompleted,
        completedAt: nextCompletedAt,
        statusLabel: nextCompleted ? "Completed" : "Not started",
      },
    });

    return recalculateAndPersistCourse(tx, userId, course.id, {
      explicitStatus: course.status === "Paused" ? "Paused" : undefined,
    });
  });

  return mapDbCourseToRecord(updated);
}

export async function deleteLessonForUser(
  prisma: PrismaClient,
  userId: string,
  courseIdentifier: string,
  moduleId: string,
  lessonId: string,
): Promise<CourseRecord> {
  const updated = await prisma.$transaction(async (tx) => {
    const course = await resolveUserCourseRow(tx, userId, courseIdentifier);
    if (!course) {
      throw new ApiServiceError(404, "NOT_FOUND", "Course not found.");
    }

    const targetModule = course.modules.find((m) => m.id === moduleId);
    if (!targetModule) {
      throw new ApiServiceError(404, "NOT_FOUND", "Module not found.");
    }

    const targetLesson = targetModule.lessons.find((l) => l.id === lessonId);
    if (!targetLesson) {
      throw new ApiServiceError(404, "NOT_FOUND", "Lesson not found.");
    }

    await tx.courseLesson.delete({ where: { id: targetLesson.id } });

    return recalculateAndPersistCourse(tx, userId, course.id, {
      explicitStatus: course.status === "Paused" ? "Paused" : undefined,
    });
  });

  return mapDbCourseToRecord(updated);
}
