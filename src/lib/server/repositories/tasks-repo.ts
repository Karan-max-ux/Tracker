import "server-only";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { ApiServiceError } from "@/lib/server/api-utils";
import { getAccountLimits } from "@/lib/server/limits";
import { resolveUserCourseRow } from "@/lib/server/repositories/courses-repo";
import type {
  CreateTaskInput,
  TaskPriority,
  TaskRecord,
  TaskStatus,
  UpdateTaskInput,
} from "@/types/task";

type TaskRow = Prisma.TaskGetPayload<Record<string, never>>;

export function mapDbTaskToRecord(row: TaskRow): TaskRecord {
  const record: TaskRecord = {
    id: row.id,
    title: row.title,
    description: row.description,
    status: row.status as TaskStatus,
    priority: row.priority as TaskPriority,
    dueDate: row.dueDate,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
  if (row.courseId) record.courseId = row.courseId;
  if (row.durationMinutes !== null) record.durationMinutes = row.durationMinutes;
  if (row.completedAt) record.completedAt = row.completedAt.toISOString();
  return record;
}

export async function listTasksForUser(
  prisma: PrismaClient,
  userId: string,
): Promise<TaskRecord[]> {
  const rows = await prisma.task.findMany({
    where: { userId },
    orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }],
  });
  return rows.map(mapDbTaskToRecord);
}

export async function getTaskForUser(
  prisma: PrismaClient,
  userId: string,
  taskId: string,
): Promise<TaskRecord | null> {
  const row = await prisma.task.findFirst({ where: { id: taskId, userId } });
  return row ? mapDbTaskToRecord(row) : null;
}

export async function createTaskForUser(
  prisma: PrismaClient,
  userId: string,
  input: CreateTaskInput,
): Promise<TaskRecord> {
  const created = await prisma.$transaction(async (tx) => {
    const limits = getAccountLimits();
    const taskCount = await tx.task.count({ where: { userId } });
    if (taskCount >= limits.maxTasksPerUser) {
      throw new ApiServiceError(
        403,
        "LIMIT_REACHED",
        `You have reached the maximum of ${limits.maxTasksPerUser} tasks per account. Delete a task before adding another.`,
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

    const status: TaskStatus = input.status ?? "Pending";
    return tx.task.create({
      data: {
        userId,
        title: input.title.trim(),
        description: input.description?.trim() ?? "",
        status,
        priority: input.priority,
        dueDate: input.dueDate,
        courseId: resolvedCourseId,
        durationMinutes:
          input.durationMinutes && input.durationMinutes > 0
            ? Math.round(input.durationMinutes)
            : null,
        completedAt: status === "Completed" ? new Date() : null,
      },
    });
  });

  return mapDbTaskToRecord(created);
}

export async function updateTaskForUser(
  prisma: PrismaClient,
  userId: string,
  taskId: string,
  patch: UpdateTaskInput,
): Promise<TaskRecord> {
  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.task.findFirst({ where: { id: taskId, userId } });
    if (!existing) {
      throw new ApiServiceError(404, "NOT_FOUND", "Task not found.");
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

    const nextStatus: TaskStatus = (patch.status ??
      existing.status) as TaskStatus;
    let nextCompletedAt = existing.completedAt;
    if (nextStatus === "Completed" && !nextCompletedAt) {
      nextCompletedAt = new Date();
    } else if (nextStatus !== "Completed") {
      nextCompletedAt = null;
    }

    const nextDuration =
      patch.durationMinutes === null
        ? null
        : patch.durationMinutes !== undefined
          ? patch.durationMinutes > 0
            ? Math.round(patch.durationMinutes)
            : null
          : existing.durationMinutes;

    return tx.task.update({
      where: { id: existing.id },
      data: {
        title: patch.title !== undefined ? patch.title.trim() : existing.title,
        description:
          patch.description !== undefined
            ? patch.description.trim()
            : existing.description,
        status: nextStatus,
        priority: patch.priority ?? existing.priority,
        dueDate: patch.dueDate ?? existing.dueDate,
        courseId: nextCourseId,
        durationMinutes: nextDuration,
        completedAt: nextCompletedAt,
      },
    });
  });

  return mapDbTaskToRecord(updated);
}

export async function deleteTaskForUser(
  prisma: PrismaClient,
  userId: string,
  taskId: string,
): Promise<void> {
  const result = await prisma.task.deleteMany({
    where: { id: taskId, userId },
  });
  if (result.count === 0) {
    throw new ApiServiceError(404, "NOT_FOUND", "Task not found.");
  }
}
