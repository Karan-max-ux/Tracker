import { isValidTimeString, timeToMinutes } from "@/lib/date";
import { WEEKDAY_ORDER } from "@/lib/availability-service";
import type { PriorityLevel } from "@/types";
import type { WeekdayKey } from "@/types/availability";
import type {
  DateFormatPreference,
  DefaultCoursePriority,
  FocusPreference,
  InterfaceDensity,
  NotificationPreferenceId,
  PreferencesConfig,
  PreferencesFieldErrors,
  SchedulingStrategy,
  StudyTimePreference,
  WeekStartDay,
} from "@/types/preferences";

export const PREFERENCES_STORAGE_KEY = "coursetrack:preferences:v1";

const VALID_WEEKDAYS = new Set<string>(WEEKDAY_ORDER);
const VALID_TIME_PREFS = new Set<string>([
  "morning",
  "afternoon",
  "evening",
  "flexible",
]);
const VALID_FOCUS = new Set<string>(["pomodoro", "deep-work", "balanced"]);
const VALID_STRATEGIES = new Set<string>([
  "balanced",
  "deadline-first",
  "shortest-first",
  "high-priority-first",
]);
const VALID_DATE_FORMATS = new Set<string>(["mmm", "iso", "dmy"]);
const VALID_WEEK_START = new Set<string>(["mon", "sun"]);
const VALID_DENSITY = new Set<string>(["comfortable", "compact"]);
const VALID_PRIORITIES = new Set<string>(["low", "medium", "high"]);

const NOTIFICATION_IDS: NotificationPreferenceId[] = [
  "daily-reminders",
  "deadline-reminders",
  "missed-task-reminders",
  "revision-reminders",
  "weekly-summary",
];

/**
 * Resolves the default display name for a signed-in account:
 * trimmed account name -> email prefix before "@" -> neutral fallback.
 */
export function getDefaultDisplayNameForAccount(
  account?: { name?: string | null; email?: string | null },
  fallback = "CourseTrack User",
): string {
  const trimmedName = account?.name?.trim();
  if (trimmedName) return trimmedName;

  const rawEmail = account?.email?.trim();
  if (rawEmail) {
    const atIndex = rawEmail.indexOf("@");
    const prefix = (atIndex >= 0 ? rawEmail.slice(0, atIndex) : rawEmail).trim();
    if (prefix) return prefix;
  }

  return fallback;
}

export function createDefaultPreferencesConfig(
  defaultDisplayName?: string,
): PreferencesConfig {
  return {
    version: 1,
    displayName: defaultDisplayName?.trim() || "Alex Rivera",
    timeZone: "Asia/Kolkata",
    dateFormat: "mmm",
    weekStartDay: "mon",
    dailyTargetMinutes: 180,
    weeklyTargetMinutes: 1080,
    preferredStudyDays: ["mon", "tue", "wed", "thu", "fri", "sun"],
    minSessionMinutes: 25,
    preferredSessionMinutes: 45,
    maxSessionMinutes: 90,
    shortBreakMinutes: 10,
    longBreakMinutes: 25,
    longBreakFrequency: 3,
    preferredStartTime: "08:00",
    preferredEndTime: "20:00",
    studyTimePreference: "morning",
    focusPreference: "balanced",
    schedulingStrategy: "balanced",
    allowMultipleSessionsPerDay: true,
    allowWeekendStudy: true,
    defaultCoursePriority: "medium",
    notifications: {
      "daily-reminders": true,
      "deadline-reminders": true,
      "missed-task-reminders": true,
      "revision-reminders": false,
      "weekly-summary": true,
    },
    theme: "light",
    density: "comfortable",
    updatedAt: new Date().toISOString(),
  };
}

function isInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && Number.isInteger(value);
}

export function validatePreferencesConfig(
  config: PreferencesConfig,
): PreferencesFieldErrors {
  const errors: PreferencesFieldErrors = {};

  if (!config.displayName.trim()) {
    errors.displayName = "Display name is required.";
  }

  if (
    !isInteger(config.dailyTargetMinutes) ||
    config.dailyTargetMinutes < 15 ||
    config.dailyTargetMinutes > 960
  ) {
    errors.dailyTargetMinutes =
      "Daily target must be between 15 and 960 minutes (16h).";
  }

  if (
    !isInteger(config.weeklyTargetMinutes) ||
    config.weeklyTargetMinutes < 15 ||
    config.weeklyTargetMinutes > 6720
  ) {
    errors.weeklyTargetMinutes =
      "Weekly target must be between 15 and 6720 minutes (112h).";
  } else if (
    !errors.dailyTargetMinutes &&
    config.weeklyTargetMinutes < config.dailyTargetMinutes
  ) {
    errors.weeklyTargetMinutes =
      "Weekly target must be at least equal to the daily target.";
  }

  if (config.preferredStudyDays.length === 0) {
    errors.preferredStudyDays = "Select at least one preferred study day.";
  }

  if (
    !isInteger(config.minSessionMinutes) ||
    config.minSessionMinutes < 5 ||
    config.minSessionMinutes > 240
  ) {
    errors.minSessionMinutes = "Minimum session must be between 5 and 240 minutes.";
  }

  if (
    !isInteger(config.preferredSessionMinutes) ||
    config.preferredSessionMinutes < 5 ||
    config.preferredSessionMinutes > 360
  ) {
    errors.preferredSessionMinutes =
      "Preferred session must be between 5 and 360 minutes.";
  }

  if (
    !isInteger(config.maxSessionMinutes) ||
    config.maxSessionMinutes < 5 ||
    config.maxSessionMinutes > 480
  ) {
    errors.maxSessionMinutes = "Maximum session must be between 5 and 480 minutes.";
  }

  if (
    !errors.minSessionMinutes &&
    !errors.preferredSessionMinutes &&
    config.minSessionMinutes > config.preferredSessionMinutes
  ) {
    errors.minSessionMinutes =
      "Minimum duration cannot exceed preferred duration.";
  }

  if (
    !errors.preferredSessionMinutes &&
    !errors.maxSessionMinutes &&
    config.preferredSessionMinutes > config.maxSessionMinutes
  ) {
    errors.maxSessionMinutes =
      "Maximum duration must be at least equal to preferred duration.";
  }

  if (
    !isInteger(config.shortBreakMinutes) ||
    config.shortBreakMinutes < 0 ||
    config.shortBreakMinutes > 120
  ) {
    errors.shortBreakMinutes = "Short break must be between 0 and 120 minutes.";
  }

  if (
    !isInteger(config.longBreakMinutes) ||
    config.longBreakMinutes < 0 ||
    config.longBreakMinutes > 180
  ) {
    errors.longBreakMinutes = "Long break must be between 0 and 180 minutes.";
  } else if (
    !errors.shortBreakMinutes &&
    config.longBreakMinutes < config.shortBreakMinutes
  ) {
    errors.longBreakMinutes =
      "Long break must be at least equal to the short break.";
  }

  if (
    !isInteger(config.longBreakFrequency) ||
    config.longBreakFrequency < 1 ||
    config.longBreakFrequency > 12
  ) {
    errors.longBreakFrequency =
      "Long-break frequency must be between 1 and 12 sessions.";
  }

  if (!isValidTimeString(config.preferredStartTime)) {
    errors.preferredStartTime = "Enter a valid start time (HH:mm).";
  }

  if (!isValidTimeString(config.preferredEndTime)) {
    errors.preferredEndTime = "Enter a valid end time (HH:mm).";
  }

  if (
    !errors.preferredStartTime &&
    !errors.preferredEndTime &&
    timeToMinutes(config.preferredEndTime) <=
      timeToMinutes(config.preferredStartTime)
  ) {
    errors.preferredEndTime = "Preferred end time must be later than start time.";
  }

  return errors;
}

export function isValidPreferencesConfig(
  value: unknown,
): value is PreferencesConfig {
  if (!value || typeof value !== "object") return false;
  const c = value as Record<string, unknown>;

  if (
    c.version !== 1 ||
    typeof c.displayName !== "string" ||
    typeof c.timeZone !== "string" ||
    typeof c.dateFormat !== "string" ||
    !VALID_DATE_FORMATS.has(c.dateFormat as DateFormatPreference) ||
    typeof c.weekStartDay !== "string" ||
    !VALID_WEEK_START.has(c.weekStartDay as WeekStartDay) ||
    !isInteger(c.dailyTargetMinutes) ||
    !isInteger(c.weeklyTargetMinutes) ||
    !Array.isArray(c.preferredStudyDays) ||
    !c.preferredStudyDays.every(
      (d) => typeof d === "string" && VALID_WEEKDAYS.has(d as WeekdayKey),
    ) ||
    !isInteger(c.minSessionMinutes) ||
    !isInteger(c.preferredSessionMinutes) ||
    !isInteger(c.maxSessionMinutes) ||
    !isInteger(c.shortBreakMinutes) ||
    !isInteger(c.longBreakMinutes) ||
    !isInteger(c.longBreakFrequency) ||
    typeof c.preferredStartTime !== "string" ||
    !isValidTimeString(c.preferredStartTime) ||
    typeof c.preferredEndTime !== "string" ||
    !isValidTimeString(c.preferredEndTime) ||
    typeof c.studyTimePreference !== "string" ||
    !VALID_TIME_PREFS.has(c.studyTimePreference as StudyTimePreference) ||
    typeof c.focusPreference !== "string" ||
    !VALID_FOCUS.has(c.focusPreference as FocusPreference) ||
    typeof c.schedulingStrategy !== "string" ||
    !VALID_STRATEGIES.has(c.schedulingStrategy as SchedulingStrategy) ||
    typeof c.allowMultipleSessionsPerDay !== "boolean" ||
    typeof c.allowWeekendStudy !== "boolean" ||
    typeof c.defaultCoursePriority !== "string" ||
    !VALID_PRIORITIES.has(c.defaultCoursePriority as DefaultCoursePriority) ||
    c.theme !== "light" ||
    typeof c.density !== "string" ||
    !VALID_DENSITY.has(c.density as InterfaceDensity) ||
    typeof c.updatedAt !== "string" ||
    !c.notifications ||
    typeof c.notifications !== "object"
  ) {
    return false;
  }

  const notifRecord = c.notifications as Record<string, unknown>;
  return NOTIFICATION_IDS.every((id) => typeof notifRecord[id] === "boolean");
}

/**
 * Derives up to two uppercase initials from a display name for avatars.
 */
export function getInitialsFromName(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter((part) => part.length > 0);
  if (parts.length === 0) return "CT";
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

/**
 * Maps saved preference priority ("low" | "medium" | "high") to course PriorityLevel.
 */
export function mapDefaultCoursePriority(
  priority: DefaultCoursePriority,
): PriorityLevel {
  if (priority === "low") return "Low";
  if (priority === "high") return "High";
  return "Medium";
}
