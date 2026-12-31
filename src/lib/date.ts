import { format, parseISO } from "date-fns";
import type { DateFormatPreference, WeekStartDay } from "@/types/preferences";

/**
 * Returns a calendar date formatted as YYYY-MM-DD in the user's local timezone.
 * Reads local calendar components directly to avoid UTC conversion bugs from toISOString().
 */
export function getLocalDateString(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_24H_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * Validates that a string is a real local calendar date in YYYY-MM-DD format.
 */
export function isValidDateString(value: string): boolean {
  const match = ISO_DATE_PATTERN.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const local = new Date(year, month - 1, day);
  return (
    local.getFullYear() === year &&
    local.getMonth() === month - 1 &&
    local.getDate() === day
  );
}

/**
 * Parses a YYYY-MM-DD string into a local-midnight Date object (avoids UTC shifts).
 */
export function parseLocalDate(isoDate: string): Date {
  const match = ISO_DATE_PATTERN.exec(isoDate);
  if (!match) {
    return parseISO(isoDate);
  }
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

export function isValidTimeString(value: string): boolean {
  return TIME_24H_PATTERN.test(value);
}

export function timeToMinutes(time: string): number {
  const match = TIME_24H_PATTERN.exec(time);
  if (!match) return -1;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function getDurationMinutes(startTime: string, endTime: string): number {
  const start = timeToMinutes(startTime);
  const end = timeToMinutes(endTime);
  if (start < 0 || end < 0 || end <= start) return 0;
  return end - start;
}

/**
 * Computes duration in minutes allowing overnight intervals (endTime < startTime).
 * Example: 23:00 to 07:00 => 480 minutes (8h). Returns 0 when startTime === endTime or invalid.
 */
export function getIntervalDurationMinutes(
  startTime: string,
  endTime: string,
): number {
  const start = timeToMinutes(startTime);
  const end = timeToMinutes(endTime);
  if (start < 0 || end < 0 || start === end) return 0;
  if (end > start) return end - start;
  return 1440 - start + end;
}

export function isOvernightTimeRange(
  startTime: string,
  endTime: string,
): boolean {
  const start = timeToMinutes(startTime);
  const end = timeToMinutes(endTime);
  return start >= 0 && end >= 0 && end < start;
}

export const DEFAULT_TARGET_DATE_OFFSET_DAYS = 30;

/**
 * Adds local calendar days using local Date arithmetic (DST-safe).
 */
export function addLocalDays(isoDate: string, days: number): string {
  const date = parseLocalDate(isoDate);
  return getLocalDateString(
    new Date(date.getFullYear(), date.getMonth(), date.getDate() + days),
  );
}

/**
 * Returns the default course target date: today + 30 local calendar days.
 * Uses local calendar arithmetic to avoid UTC conversion bugs.
 */
export function getDefaultTargetDate(baseDate: Date = new Date()): string {
  return addLocalDays(
    getLocalDateString(baseDate),
    DEFAULT_TARGET_DATE_OFFSET_DAYS,
  );
}

/**
 * Adds local calendar months, clamping the day when the target month is shorter.
 */
export function addLocalMonths(isoDate: string, months: number): string {
  const date = parseLocalDate(isoDate);
  const targetYear = date.getFullYear();
  const targetMonth = date.getMonth() + months;
  const firstOfTarget = new Date(targetYear, targetMonth, 1);
  const maxDay = new Date(
    firstOfTarget.getFullYear(),
    firstOfTarget.getMonth() + 1,
    0,
  ).getDate();
  const clampedDay = Math.min(date.getDate(), maxDay);
  return getLocalDateString(
    new Date(firstOfTarget.getFullYear(), firstOfTarget.getMonth(), clampedDay),
  );
}

/**
 * Returns the start YYYY-MM-DD (Monday or Sunday) of the local week containing isoDate.
 */
export function getStartOfLocalWeek(
  isoDate: string,
  weekStartDay: WeekStartDay = "mon",
): string {
  const date = parseLocalDate(isoDate);
  const jsDay = date.getDay(); // 0 = Sun, 1 = Mon, ... 6 = Sat
  const diffFromStart =
    weekStartDay === "sun" ? -jsDay : jsDay === 0 ? -6 : 1 - jsDay;
  return addLocalDays(isoDate, diffFromStart);
}

/**
 * Returns the 7 consecutive YYYY-MM-DD strings (Mon..Sun or Sun..Sat) for the week containing isoDate.
 */
export function getLocalWeekDates(
  isoDate: string,
  weekStartDay: WeekStartDay = "mon",
): string[] {
  const start = getStartOfLocalWeek(isoDate, weekStartDay);
  return Array.from({ length: 7 }, (_, idx) => addLocalDays(start, idx));
}

/**
 * Returns full weeks (Mon..Sun or Sun..Sat) covering the entire month of isoDate.
 */
export function getLocalMonthGridDates(
  isoDate: string,
  weekStartDay: WeekStartDay = "mon",
): string[] {
  const date = parseLocalDate(isoDate);
  const firstOfMonth = getLocalDateString(
    new Date(date.getFullYear(), date.getMonth(), 1),
  );
  const lastOfMonth = getLocalDateString(
    new Date(date.getFullYear(), date.getMonth() + 1, 0),
  );
  const gridStart = getStartOfLocalWeek(firstOfMonth, weekStartDay);
  const lastWeekStart = getStartOfLocalWeek(lastOfMonth, weekStartDay);
  const gridEnd = addLocalDays(lastWeekStart, 6);

  const dates: string[] = [];
  let cursor = gridStart;
  while (cursor <= gridEnd && dates.length < 42) {
    dates.push(cursor);
    cursor = addLocalDays(cursor, 1);
  }
  return dates;
}

export function isSameLocalMonth(dateA: string, dateB: string): boolean {
  return dateA.slice(0, 7) === dateB.slice(0, 7);
}

export function formatMonthYearLabel(isoDate: string): string {
  return format(parseLocalDate(isoDate), "MMMM yyyy");
}

/**
 * Formats a YYYY-MM-DD date string using the user's display preference without
 * modifying the stored ISO value.
 */
export function formatDateWithPreference(
  isoDate: string,
  dateFormat: DateFormatPreference = "mmm",
): string {
  if (!isValidDateString(isoDate)) return isoDate;
  const parsed = parseLocalDate(isoDate);
  if (dateFormat === "iso") {
    return isoDate;
  }
  if (dateFormat === "dmy") {
    return format(parsed, "dd/MM/yyyy");
  }
  return format(parsed, "MMM d, yyyy");
}

export function formatFullDateLabel(
  isoDate: string,
  dateFormat: DateFormatPreference = "mmm",
): string {
  if (!isValidDateString(isoDate)) return isoDate;
  const parsed = parseLocalDate(isoDate);
  if (dateFormat === "iso" || dateFormat === "dmy") {
    return `${format(parsed, "EEEE")}, ${formatDateWithPreference(isoDate, dateFormat)}`;
  }
  return format(parsed, "EEEE, MMMM d, yyyy");
}

export function formatShortWeekday(isoDate: string): string {
  return format(parseLocalDate(isoDate), "EEE");
}

export function formatWeekRangeLabel(weekDates: string[]): string {
  if (weekDates.length === 0) return "";
  const first = parseLocalDate(weekDates[0]);
  const last = parseLocalDate(weekDates[weekDates.length - 1]);
  if (first.getFullYear() !== last.getFullYear()) {
    return `${format(first, "MMM d, yyyy")} – ${format(last, "MMM d, yyyy")}`;
  }
  return `${format(first, "MMM d")} – ${format(last, "MMM d")}`;
}

export function formatHoursFromMinutes(minutes: number): string {
  return `${(minutes / 60).toFixed(1)}h`;
}

export function formatCompactDuration(minutes: number): string {
  if (minutes >= 60 && minutes % 60 === 0) {
    return `${minutes / 60}h`;
  }
  if (minutes > 60) {
    const hrs = Math.floor(minutes / 60);
    const rem = minutes % 60;
    return `${hrs}h ${rem}m`;
  }
  return `${minutes}m`;
}

/**
 * Returns the whole-day difference (target - reference) in local calendar days.
 * Uses local midnights and rounding to avoid UTC shifts and 23h/25h DST drift.
 */
export function getLocalDaysUntil(
  targetIsoDate: string,
  referenceIsoDate: string = getLocalDateString(),
): number | null {
  if (!isValidDateString(targetIsoDate) || !isValidDateString(referenceIsoDate)) {
    return null;
  }
  const target = parseLocalDate(targetIsoDate);
  const reference = parseLocalDate(referenceIsoDate);
  return Math.round((target.getTime() - reference.getTime()) / 86400000);
}

export function formatShortDateBadge(isoDate: string): string {
  return format(parseLocalDate(isoDate), "EEE, MMM d");
}

export function formatDeadlineDate(isoDate: string): string {
  return format(parseLocalDate(isoDate), "MMM d, yyyy");
}

export function formatMinutes(minutes: number): string {
  return `${minutes} min`;
}
