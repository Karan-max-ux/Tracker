import "server-only";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import {
  WEEKDAY_ORDER,
  sortWindowsChronologically,
  validateCommitmentInput,
  validateWeeklyAvailability,
} from "@/lib/availability-service";
import { ApiServiceError } from "@/lib/server/api-utils";
import { getAccountLimits } from "@/lib/server/limits";
import type {
  AvailabilityConfig,
  CommitmentCategory,
  CommitmentInput,
  CommitmentRecord,
  CommitmentRecurrence,
  DayAvailability,
  WeekdayKey,
} from "@/types/availability";

type CommitmentRow = Prisma.CommitmentGetPayload<Record<string, never>>;

export function mapDbCommitmentToRecord(row: CommitmentRow): CommitmentRecord {
  const record: CommitmentRecord = {
    id: row.id,
    title: row.title,
    category: row.category as CommitmentCategory,
    enabled: row.enabled,
    startTime: row.startTime,
    endTime: row.endTime,
    recurrence: row.recurrence as CommitmentRecurrence,
    weekdays: WEEKDAY_ORDER.filter((d) => row.weekdays.includes(d)),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
  if (row.description) record.description = row.description;
  if (row.startDate) record.startDate = row.startDate;
  if (row.endDate) record.endDate = row.endDate;
  if (row.specificDate) record.specificDate = row.specificDate;
  return record;
}

export async function getAvailabilityForUser(
  prisma: PrismaClient,
  userId: string,
): Promise<{ config: AvailabilityConfig; isDefault: boolean }> {
  const [days, commitmentRows] = await Promise.all([
    prisma.availabilityDay.findMany({
      where: { userId },
      include: { windows: true },
    }),
    prisma.commitment.findMany({
      where: { userId },
      orderBy: [{ createdAt: "asc" }],
    }),
  ]);

  const byDay = new Map(days.map((d) => [d.day as WeekdayKey, d]));
  const weekly: DayAvailability[] = WEEKDAY_ORDER.map((day) => {
    const row = byDay.get(day);
    if (!row) {
      return { day, enabled: false, windows: [] };
    }
    return {
      day,
      enabled: row.enabled,
      windows: sortWindowsChronologically(
        row.windows.map((w) => ({
          id: w.id,
          startTime: w.startTime,
          endTime: w.endTime,
        })),
      ),
    };
  });

  const latestDayUpdate = days.reduce<Date | null>(
    (latest, d) => (!latest || d.updatedAt > latest ? d.updatedAt : latest),
    null,
  );
  const latestCommitmentUpdate = commitmentRows.reduce<Date | null>(
    (latest, c) => (!latest || c.updatedAt > latest ? c.updatedAt : latest),
    null,
  );
  const updatedAt =
    latestDayUpdate && latestCommitmentUpdate
      ? (latestDayUpdate > latestCommitmentUpdate
          ? latestDayUpdate
          : latestCommitmentUpdate
        ).toISOString()
      : (latestDayUpdate ?? latestCommitmentUpdate)?.toISOString() ??
        new Date(0).toISOString();

  return {
    config: {
      version: 1,
      weekly,
      commitments: commitmentRows.map(mapDbCommitmentToRecord),
      updatedAt,
    },
    isDefault: days.length === 0 && commitmentRows.length === 0,
  };
}

export async function replaceWeeklyAvailabilityForUser(
  prisma: PrismaClient,
  userId: string,
  weeklyInput: Array<{
    day: WeekdayKey;
    enabled: boolean;
    windows: Array<{ id?: string; startTime: string; endTime: string }>;
  }>,
): Promise<DayAvailability[]> {
  const normalizedInput: DayAvailability[] = weeklyInput.map((entry) => ({
    day: entry.day,
    enabled: entry.enabled,
    windows: entry.windows.map((w, idx) => ({
      id: w.id ?? `win-${entry.day}-${idx}`,
      startTime: w.startTime,
      endTime: w.endTime,
    })),
  }));

  const dayErrors = validateWeeklyAvailability(normalizedInput);
  if (Object.keys(dayErrors).length > 0) {
    throw new ApiServiceError(
      400,
      "VALIDATION_ERROR",
      Object.values(dayErrors)[0] ?? "Invalid weekly availability.",
      { fieldErrors: dayErrors as Record<string, string> },
    );
  }

  await prisma.$transaction(async (tx) => {
    for (const dayKey of WEEKDAY_ORDER) {
      const entry = normalizedInput.find((d) => d.day === dayKey)!;
      const sortedWindows = entry.enabled
        ? sortWindowsChronologically(entry.windows)
        : [];

      const dayRow = await tx.availabilityDay.upsert({
        where: { userId_day: { userId, day: dayKey } },
        update: { enabled: entry.enabled },
        create: { userId, day: dayKey, enabled: entry.enabled },
      });

      await tx.availabilityWindow.deleteMany({
        where: { availabilityDayId: dayRow.id, userId },
      });

      if (sortedWindows.length > 0) {
        await tx.availabilityWindow.createMany({
          data: sortedWindows.map((win) => ({
            availabilityDayId: dayRow.id,
            userId,
            startTime: win.startTime,
            endTime: win.endTime,
          })),
        });
      }
    }
  });

  const result = await getAvailabilityForUser(prisma, userId);
  return result.config.weekly;
}

export async function listCommitmentsForUser(
  prisma: PrismaClient,
  userId: string,
): Promise<CommitmentRecord[]> {
  const rows = await prisma.commitment.findMany({
    where: { userId },
    orderBy: [{ createdAt: "asc" }],
  });
  return rows.map(mapDbCommitmentToRecord);
}

export async function getCommitmentForUser(
  prisma: PrismaClient,
  userId: string,
  commitmentId: string,
): Promise<CommitmentRecord | null> {
  const row = await prisma.commitment.findFirst({
    where: { id: commitmentId, userId },
  });
  return row ? mapDbCommitmentToRecord(row) : null;
}

export async function createCommitmentForUser(
  prisma: PrismaClient,
  userId: string,
  input: CommitmentInput,
): Promise<CommitmentRecord> {
  const created = await prisma.$transaction(async (tx) => {
    const limits = getAccountLimits();
    const existing = (
      await tx.commitment.findMany({ where: { userId } })
    ).map(mapDbCommitmentToRecord);
    if (existing.length >= limits.maxCommitmentsPerUser) {
      throw new ApiServiceError(
        403,
        "LIMIT_REACHED",
        `You have reached the maximum of ${limits.maxCommitmentsPerUser} commitments per account. Delete a commitment before adding another.`,
      );
    }

    const fieldErrors = validateCommitmentInput(input, existing);
    if (fieldErrors.conflict) {
      throw new ApiServiceError(
        409,
        "COMMITMENT_CONFLICT",
        fieldErrors.conflict,
        { fieldErrors: fieldErrors as Record<string, string> },
      );
    }
    if (Object.keys(fieldErrors).length > 0) {
      throw new ApiServiceError(
        400,
        "VALIDATION_ERROR",
        Object.values(fieldErrors)[0] ?? "Invalid commitment input.",
        { fieldErrors: fieldErrors as Record<string, string> },
      );
    }

    const weekdays =
      input.recurrence === "recurring"
        ? WEEKDAY_ORDER.filter((day) => input.weekdays.includes(day))
        : [];

    return tx.commitment.create({
      data: {
        userId,
        title: input.title.trim(),
        category: input.category,
        description: input.description?.trim() || null,
        enabled: input.enabled ?? true,
        startTime: input.startTime,
        endTime: input.endTime,
        recurrence: input.recurrence,
        weekdays,
        startDate:
          input.recurrence === "recurring"
            ? input.startDate || null
            : null,
        endDate:
          input.recurrence === "recurring" ? input.endDate || null : null,
        specificDate:
          input.recurrence === "one-time"
            ? input.specificDate || null
            : null,
      },
    });
  });

  return mapDbCommitmentToRecord(created);
}

export async function updateCommitmentForUser(
  prisma: PrismaClient,
  userId: string,
  commitmentId: string,
  input: CommitmentInput,
): Promise<CommitmentRecord> {
  const updated = await prisma.$transaction(async (tx) => {
    const existingRows = await tx.commitment.findMany({ where: { userId } });
    const target = existingRows.find((r) => r.id === commitmentId);
    if (!target) {
      throw new ApiServiceError(404, "NOT_FOUND", "Commitment not found.");
    }

    const fieldErrors = validateCommitmentInput(
      input,
      existingRows.map(mapDbCommitmentToRecord),
      target.id,
    );
    if (fieldErrors.conflict) {
      throw new ApiServiceError(
        409,
        "COMMITMENT_CONFLICT",
        fieldErrors.conflict,
        { fieldErrors: fieldErrors as Record<string, string> },
      );
    }
    if (Object.keys(fieldErrors).length > 0) {
      throw new ApiServiceError(
        400,
        "VALIDATION_ERROR",
        Object.values(fieldErrors)[0] ?? "Invalid commitment input.",
        { fieldErrors: fieldErrors as Record<string, string> },
      );
    }

    const weekdays =
      input.recurrence === "recurring"
        ? WEEKDAY_ORDER.filter((day) => input.weekdays.includes(day))
        : [];

    return tx.commitment.update({
      where: { id: target.id },
      data: {
        title: input.title.trim(),
        category: input.category,
        description: input.description?.trim() || null,
        enabled: input.enabled ?? true,
        startTime: input.startTime,
        endTime: input.endTime,
        recurrence: input.recurrence,
        weekdays,
        startDate:
          input.recurrence === "recurring"
            ? input.startDate || null
            : null,
        endDate:
          input.recurrence === "recurring" ? input.endDate || null : null,
        specificDate:
          input.recurrence === "one-time"
            ? input.specificDate || null
            : null,
      },
    });
  });

  return mapDbCommitmentToRecord(updated);
}

export async function deleteCommitmentForUser(
  prisma: PrismaClient,
  userId: string,
  commitmentId: string,
): Promise<void> {
  const result = await prisma.commitment.deleteMany({
    where: { id: commitmentId, userId },
  });
  if (result.count === 0) {
    throw new ApiServiceError(404, "NOT_FOUND", "Commitment not found.");
  }
}
