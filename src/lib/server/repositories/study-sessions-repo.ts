import "server-only";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { ApiServiceError } from "@/lib/server/api-utils";
import { getAccountLimits } from "@/lib/server/limits";
import { resolveUserCourseRow } from "@/lib/server/repositories/courses-repo";
import { validateStudySessionInput } from "@/lib/study-session-service";
import type {
  CreateStudySessionInput,
  StudySessionRecord,
  StudySessionStatus,
  UpdateStudySessionInput,
} from "@/types/study-session";

type SessionRow = Prisma.StudySessionGetPayload<Record<string, never>>;

export function mapDbSessionToRecord(row: SessionRow): StudySessionRecord {
  const record: StudySessionRecord = {
    id: row.id,
    title: row.title,
    date: row.date,
    startTime: row.startTime,
    endTime: row.endTime,
    status: row.status as StudySessionStatus,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
  if (row.description) record.description = row.description;
  if (row.courseId) record.courseId = row.courseId;
  if (row.taskId) record.taskId = row.taskId;
  if (row.completedAt) record.completedAt = row.completedAt.toISOString();
  return record;
}

export async function listStudySessionsForUser(
  prisma: PrismaClient,
  userId: string,
  range?: { from?: string; to?: string },
): Promise<StudySessionRecord[]> {
  const dateFilter: Prisma.StringFilter | undefined =
    range?.from || range?.to
      ? {
          ...(range.from ? { gte: range.from } : {}),
          ...(range.to ? { lte: range.to } : {}),
        }
      : undefined;

  const rows = await prisma.studySession.findMany({
    where: {
      userId,
      ...(dateFilter ? { date: dateFilter } : {}),
    },
    orderBy: [{ date: "asc" }, { startTime: "asc" }, { endTime: "asc" }],
  });
  return rows.map(mapDbSessionToRecord);
}

export async function getStudySessionForUser(
  prisma: PrismaClient,
  userId: string,
  sessionId: string,
): Promise<StudySessionRecord | null> {
  const row = await prisma.studySession.findFirst({
    where: { id: sessionId, userId },
  });
  return row ? mapDbSessionToRecord(row) : null;
}

export async function createStudySessionForUser(
  prisma: PrismaClient,
  userId: string,
  input: CreateStudySessionInput,
): Promise<StudySessionRecord> {
  const created = await prisma.$transaction(async (tx) => {
    const limits = getAccountLimits();
    const sessionCount = await tx.studySession.count({ where: { userId } });
    if (sessionCount >= limits.maxStudySessionsPerUser) {
      throw new ApiServiceError(
        403,
        "LIMIT_REACHED",
        `You have reached the maximum of ${limits.maxStudySessionsPerUser} study sessions per account. Delete an older session before scheduling another.`,
      );
    }

    let resolvedCourseId: string | null = null;
    if (input.courseId) {
      const course = await resolveUserCourseRow(tx, userId, input.courseId);
      if (!course) {
        throw new ApiServiceError(404, "NOT_FOUND", "Linked course not found.");
      }
      resolvedCourseId = course.id;
    }

    let resolvedTaskId: string | null = null;
    if (input.taskId) {
      const task = await tx.task.findFirst({
        where: { id: input.taskId, userId },
        select: { id: true },
      });
      if (!task) {
        throw new ApiServiceError(404, "NOT_FOUND", "Linked task not found.");
      }
      resolvedTaskId = task.id;
    }

    const existingOnDate = (
      await tx.studySession.findMany({
        where: { userId, date: input.date },
      })
    ).map(mapDbSessionToRecord);

    const status: StudySessionStatus = input.status ?? "Scheduled";
    const fieldErrors = validateStudySessionInput(
      {
        title: input.title,
        date: input.date,
        startTime: input.startTime,
        endTime: input.endTime,
        status,
        courseId: resolvedCourseId ?? undefined,
        taskId: resolvedTaskId ?? undefined,
      },
      existingOnDate,
    );

    if (fieldErrors.conflict) {
      throw new ApiServiceError(
        409,
        "SCHEDULE_CONFLICT",
        fieldErrors.conflict,
        { fieldErrors: fieldErrors as Record<string, string> },
      );
    }

    if (Object.keys(fieldErrors).length > 0) {
      throw new ApiServiceError(
        400,
        "VALIDATION_ERROR",
        Object.values(fieldErrors)[0] ?? "Invalid study session input.",
        { fieldErrors: fieldErrors as Record<string, string> },
      );
    }

    return tx.studySession.create({
      data: {
        userId,
        title: input.title.trim(),
        description: input.description?.trim() || null,
        courseId: resolvedCourseId,
        taskId: resolvedTaskId,
        date: input.date,
        startTime: input.startTime,
        endTime: input.endTime,
        status,
        completedAt: status === "Completed" ? new Date() : null,
      },
    });
  });

  return mapDbSessionToRecord(created);
}

export async function updateStudySessionForUser(
  prisma: PrismaClient,
  userId: string,
  sessionId: string,
  patch: UpdateStudySessionInput,
): Promise<StudySessionRecord> {
  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.studySession.findFirst({
      where: { id: sessionId, userId },
    });
    if (!existing) {
      throw new ApiServiceError(404, "NOT_FOUND", "Study session not found.");
    }

    let nextCourseId = existing.courseId;
    if (patch.courseId === null) {
      nextCourseId = null;
    } else if (patch.courseId !== undefined) {
      const course = await resolveUserCourseRow(tx, userId, patch.courseId);
      if (!course) {
        throw new ApiServiceError(404, "NOT_FOUND", "Linked course not found.");
      }
      nextCourseId = course.id;
    }

    let nextTaskId = existing.taskId;
    if (patch.taskId === null) {
      nextTaskId = null;
    } else if (patch.taskId !== undefined) {
      const task = await tx.task.findFirst({
        where: { id: patch.taskId, userId },
        select: { id: true },
      });
      if (!task) {
        throw new ApiServiceError(404, "NOT_FOUND", "Linked task not found.");
      }
      nextTaskId = task.id;
    }

    const nextTitle =
      patch.title !== undefined ? patch.title.trim() : existing.title;
    const nextDate = patch.date ?? existing.date;
    const nextStart = patch.startTime ?? existing.startTime;
    const nextEnd = patch.endTime ?? existing.endTime;
    const nextStatus: StudySessionStatus = (patch.status ??
      existing.status) as StudySessionStatus;

    const existingOnDate = (
      await tx.studySession.findMany({
        where: { userId, date: nextDate },
      })
    ).map(mapDbSessionToRecord);

    const fieldErrors = validateStudySessionInput(
      {
        title: nextTitle,
        date: nextDate,
        startTime: nextStart,
        endTime: nextEnd,
        status: nextStatus,
        courseId: nextCourseId ?? undefined,
        taskId: nextTaskId ?? undefined,
      },
      existingOnDate,
      { excludeSessionId: existing.id },
    );

    if (fieldErrors.conflict) {
      throw new ApiServiceError(
        409,
        "SCHEDULE_CONFLICT",
        fieldErrors.conflict,
        { fieldErrors: fieldErrors as Record<string, string> },
      );
    }

    if (Object.keys(fieldErrors).length > 0) {
      throw new ApiServiceError(
        400,
        "VALIDATION_ERROR",
        Object.values(fieldErrors)[0] ?? "Invalid study session input.",
        { fieldErrors: fieldErrors as Record<string, string> },
      );
    }

    let nextCompletedAt = existing.completedAt;
    if (nextStatus === "Completed" && !nextCompletedAt) {
      nextCompletedAt = new Date();
    } else if (nextStatus !== "Completed") {
      nextCompletedAt = null;
    }

    const nextDescription =
      patch.description === null
        ? null
        : patch.description !== undefined
          ? patch.description.trim() || null
          : existing.description;

    return tx.studySession.update({
      where: { id: existing.id },
      data: {
        title: nextTitle,
        description: nextDescription,
        courseId: nextCourseId,
        taskId: nextTaskId,
        date: nextDate,
        startTime: nextStart,
        endTime: nextEnd,
        status: nextStatus,
        completedAt: nextCompletedAt,
      },
    });
  });

  return mapDbSessionToRecord(updated);
}

export async function deleteStudySessionForUser(
  prisma: PrismaClient,
  userId: string,
  sessionId: string,
): Promise<void> {
  const result = await prisma.studySession.deleteMany({
    where: { id: sessionId, userId },
  });
  if (result.count === 0) {
    throw new ApiServiceError(404, "NOT_FOUND", "Study session not found.");
  }
}
