import "server-only";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { WEEKDAY_ORDER } from "@/lib/availability-service";
import {
  createDefaultPreferencesConfig,
  getDefaultDisplayNameForAccount,
  validatePreferencesConfig,
} from "@/lib/preferences-service";
import { ApiServiceError } from "@/lib/server/api-utils";
import type { WeekdayKey } from "@/types/availability";
import type {
  DateFormatPreference,
  DefaultCoursePriority,
  FocusPreference,
  InterfaceDensity,
  NotificationPreferenceId,
  PreferencesConfig,
  SchedulingStrategy,
  StudyTimePreference,
  WeekStartDay,
} from "@/types/preferences";

type PreferenceRow = Prisma.UserPreferenceGetPayload<Record<string, never>>;

function mapDbPreferenceToConfig(row: PreferenceRow): PreferencesConfig {
  const rawNotifications =
    row.notifications && typeof row.notifications === "object"
      ? (row.notifications as Record<string, unknown>)
      : {};

  const notifications: Record<NotificationPreferenceId, boolean> = {
    "daily-reminders": Boolean(rawNotifications["daily-reminders"]),
    "deadline-reminders": Boolean(rawNotifications["deadline-reminders"]),
    "missed-task-reminders": Boolean(rawNotifications["missed-task-reminders"]),
    "revision-reminders": Boolean(rawNotifications["revision-reminders"]),
    "weekly-summary": Boolean(rawNotifications["weekly-summary"]),
  };

  return {
    version: 1,
    displayName: row.displayName,
    timeZone: row.timeZone,
    dateFormat: row.dateFormat as DateFormatPreference,
    weekStartDay: row.weekStartDay as WeekStartDay,
    dailyTargetMinutes: row.dailyTargetMinutes,
    weeklyTargetMinutes: row.weeklyTargetMinutes,
    preferredStudyDays: WEEKDAY_ORDER.filter((d) =>
      row.preferredStudyDays.includes(d),
    ) as WeekdayKey[],
    minSessionMinutes: row.minSessionMinutes,
    preferredSessionMinutes: row.preferredSessionMinutes,
    maxSessionMinutes: row.maxSessionMinutes,
    shortBreakMinutes: row.shortBreakMinutes,
    longBreakMinutes: row.longBreakMinutes,
    longBreakFrequency: row.longBreakFrequency,
    preferredStartTime: row.preferredStartTime,
    preferredEndTime: row.preferredEndTime,
    studyTimePreference: row.studyTimePreference as StudyTimePreference,
    focusPreference: row.focusPreference as FocusPreference,
    schedulingStrategy: row.schedulingStrategy as SchedulingStrategy,
    allowMultipleSessionsPerDay: row.allowMultipleSessionsPerDay,
    allowWeekendStudy: row.allowWeekendStudy,
    defaultCoursePriority: row.defaultCoursePriority as DefaultCoursePriority,
    notifications,
    theme: "light",
    density: row.density as InterfaceDensity,
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Returns saved preferences or defaults WITHOUT writing a database row.
 * This lets a later browser-data import distinguish untouched defaults from
 * settings the user explicitly edited.
 */
export async function getPreferencesForUser(
  prisma: PrismaClient,
  userId: string,
  account?: { name?: string | null; email?: string | null },
): Promise<{ preferences: PreferencesConfig; isDefault: boolean }> {
  const row = await prisma.userPreference.findUnique({ where: { userId } });
  if (!row) {
    const resolvedAccount =
      account ??
      (await prisma.user.findUnique({
        where: { id: userId },
        select: { name: true, email: true },
      })) ??
      undefined;
    return {
      preferences: createDefaultPreferencesConfig(
        getDefaultDisplayNameForAccount(resolvedAccount),
      ),
      isDefault: true,
    };
  }
  return {
    preferences: mapDbPreferenceToConfig(row),
    isDefault: false,
  };
}

export async function savePreferencesForUser(
  prisma: PrismaClient,
  userId: string,
  input: Omit<PreferencesConfig, "updatedAt">,
): Promise<PreferencesConfig> {
  const candidate: PreferencesConfig = {
    ...input,
    preferredStudyDays: WEEKDAY_ORDER.filter((d) =>
      input.preferredStudyDays.includes(d),
    ),
    updatedAt: new Date().toISOString(),
  };

  const fieldErrors = validatePreferencesConfig(candidate);
  if (Object.keys(fieldErrors).length > 0) {
    throw new ApiServiceError(
      400,
      "VALIDATION_ERROR",
      Object.values(fieldErrors)[0] ?? "Invalid preferences.",
      { fieldErrors: fieldErrors as Record<string, string> },
    );
  }

  const saved = await prisma.userPreference.upsert({
    where: { userId },
    update: {
      displayName: candidate.displayName.trim(),
      timeZone: candidate.timeZone.trim(),
      dateFormat: candidate.dateFormat,
      weekStartDay: candidate.weekStartDay,
      dailyTargetMinutes: candidate.dailyTargetMinutes,
      weeklyTargetMinutes: candidate.weeklyTargetMinutes,
      preferredStudyDays: candidate.preferredStudyDays,
      minSessionMinutes: candidate.minSessionMinutes,
      preferredSessionMinutes: candidate.preferredSessionMinutes,
      maxSessionMinutes: candidate.maxSessionMinutes,
      shortBreakMinutes: candidate.shortBreakMinutes,
      longBreakMinutes: candidate.longBreakMinutes,
      longBreakFrequency: candidate.longBreakFrequency,
      preferredStartTime: candidate.preferredStartTime,
      preferredEndTime: candidate.preferredEndTime,
      studyTimePreference: candidate.studyTimePreference,
      focusPreference: candidate.focusPreference,
      schedulingStrategy: candidate.schedulingStrategy,
      allowMultipleSessionsPerDay: candidate.allowMultipleSessionsPerDay,
      allowWeekendStudy: candidate.allowWeekendStudy,
      defaultCoursePriority: candidate.defaultCoursePriority,
      notifications: candidate.notifications,
      theme: "light",
      density: candidate.density,
    },
    create: {
      userId,
      displayName: candidate.displayName.trim(),
      timeZone: candidate.timeZone.trim(),
      dateFormat: candidate.dateFormat,
      weekStartDay: candidate.weekStartDay,
      dailyTargetMinutes: candidate.dailyTargetMinutes,
      weeklyTargetMinutes: candidate.weeklyTargetMinutes,
      preferredStudyDays: candidate.preferredStudyDays,
      minSessionMinutes: candidate.minSessionMinutes,
      preferredSessionMinutes: candidate.preferredSessionMinutes,
      maxSessionMinutes: candidate.maxSessionMinutes,
      shortBreakMinutes: candidate.shortBreakMinutes,
      longBreakMinutes: candidate.longBreakMinutes,
      longBreakFrequency: candidate.longBreakFrequency,
      preferredStartTime: candidate.preferredStartTime,
      preferredEndTime: candidate.preferredEndTime,
      studyTimePreference: candidate.studyTimePreference,
      focusPreference: candidate.focusPreference,
      schedulingStrategy: candidate.schedulingStrategy,
      allowMultipleSessionsPerDay: candidate.allowMultipleSessionsPerDay,
      allowWeekendStudy: candidate.allowWeekendStudy,
      defaultCoursePriority: candidate.defaultCoursePriority,
      notifications: candidate.notifications,
      theme: "light",
      density: candidate.density,
    },
  });

  return mapDbPreferenceToConfig(saved);
}
