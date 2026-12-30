import {
  addLocalDays,
  formatCompactDuration,
  formatShortDateBadge,
  getIntervalDurationMinutes,
  isOvernightTimeRange,
  isValidDateString,
  isValidTimeString,
  parseLocalDate,
  timeToMinutes,
} from "@/lib/date";
import { hasTimeOverlap } from "@/lib/study-session-service";
import type {
  AvailabilityConfig,
  AvailabilityTimeWindow,
  CommitmentCategory,
  CommitmentDateSegment,
  CommitmentFieldErrors,
  CommitmentInput,
  CommitmentRecord,
  DayAvailability,
  WeekdayKey,
} from "@/types/availability";
import type { StudySessionRecord } from "@/types/study-session";

export const AVAILABILITY_STORAGE_KEY = "coursetrack:availability:v1";

export const WEEKDAY_ORDER: WeekdayKey[] = [
  "mon",
  "tue",
  "wed",
  "thu",
  "fri",
  "sat",
  "sun",
];

export const WEEKDAY_LABELS: Record<WeekdayKey, string> = {
  mon: "Monday",
  tue: "Tuesday",
  wed: "Wednesday",
  thu: "Thursday",
  fri: "Friday",
  sat: "Saturday",
  sun: "Sunday",
};

export const WEEKDAY_SHORT_LABELS: Record<WeekdayKey, string> = {
  mon: "Mon",
  tue: "Tue",
  wed: "Wed",
  thu: "Thu",
  fri: "Fri",
  sat: "Sat",
  sun: "Sun",
};

export const COMMITMENT_CATEGORIES: CommitmentCategory[] = [
  "College",
  "Work",
  "Travel",
  "Sleep",
  "Meals",
  "Exercise",
  "Personal",
  "Other",
];

const VALID_WEEKDAYS = new Set<string>(WEEKDAY_ORDER);
const VALID_CATEGORIES = new Set<string>(COMMITMENT_CATEGORIES);
const VALID_RECURRENCES = new Set<string>(["recurring", "one-time"]);

const JS_DAY_TO_WEEKDAY: Record<number, WeekdayKey> = {
  0: "sun",
  1: "mon",
  2: "tue",
  3: "wed",
  4: "thu",
  5: "fri",
  6: "sat",
};

function createId(prefix: string): string {
  const randomPart = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${randomPart}`;
}

export function createWindowId(): string {
  return createId("win");
}

export function getWeekdayKeyForDate(isoDate: string): WeekdayKey {
  const date = parseLocalDate(isoDate);
  return JS_DAY_TO_WEEKDAY[date.getDay()];
}

function getNextWeekday(day: WeekdayKey): WeekdayKey {
  const index = WEEKDAY_ORDER.indexOf(day);
  return WEEKDAY_ORDER[(index + 1) % 7];
}

/**
 * Neutral default availability: all days disabled, no assumed windows, no commitments.
 */
export function createDefaultAvailabilityConfig(): AvailabilityConfig {
  const now = new Date().toISOString();
  return {
    version: 1,
    weekly: WEEKDAY_ORDER.map((day) => ({
      day,
      enabled: false,
      windows: [],
    })),
    commitments: [],
    updatedAt: now,
  };
}

export function sortWindowsChronologically(
  windows: AvailabilityTimeWindow[],
): AvailabilityTimeWindow[] {
  return [...windows].sort((a, b) => {
    const startDiff = a.startTime.localeCompare(b.startTime);
    if (startDiff !== 0) return startDiff;
    return a.endTime.localeCompare(b.endTime);
  });
}

export function validateDayWindows(day: DayAvailability): string | null {
  if (!day.enabled) return null;

  if (day.windows.length === 0) {
    return `${WEEKDAY_LABELS[day.day]} is enabled — add at least one time window or disable the day.`;
  }

  for (const win of day.windows) {
    if (!isValidTimeString(win.startTime) || !isValidTimeString(win.endTime)) {
      return `${WEEKDAY_LABELS[day.day]}: times must use HH:mm format.`;
    }
    if (timeToMinutes(win.endTime) <= timeToMinutes(win.startTime)) {
      return `${WEEKDAY_LABELS[day.day]}: end time must be later than start time (${win.startTime} – ${win.endTime}).`;
    }
  }

  const sorted = sortWindowsChronologically(day.windows);
  for (let i = 1; i < sorted.length; i += 1) {
    const prev = sorted[i - 1];
    const curr = sorted[i];
    if (
      hasTimeOverlap(prev.startTime, prev.endTime, curr.startTime, curr.endTime)
    ) {
      return `${WEEKDAY_LABELS[day.day]}: overlapping windows (${prev.startTime} – ${prev.endTime} and ${curr.startTime} – ${curr.endTime}).`;
    }
  }

  return null;
}

export function validateWeeklyAvailability(
  weekly: DayAvailability[],
): Partial<Record<WeekdayKey, string>> {
  const errors: Partial<Record<WeekdayKey, string>> = {};
  const seenDays = new Set<WeekdayKey>();

  if (weekly.length !== WEEKDAY_ORDER.length) {
    errors.mon = "Weekly availability must include all 7 days of the week.";
    return errors;
  }

  for (const dayEntry of weekly) {
    if (!VALID_WEEKDAYS.has(dayEntry.day) || seenDays.has(dayEntry.day)) {
      errors[dayEntry.day] = "Duplicate or invalid day entry detected.";
      continue;
    }
    seenDays.add(dayEntry.day);

    const dayError = validateDayWindows(dayEntry);
    if (dayError) {
      errors[dayEntry.day] = dayError;
    }
  }

  return errors;
}

/**
 * Checks whether a commitment starts on isoDate (ignoring overnight spillovers from the previous day).
 */
export function doesCommitmentStartOnDate(
  commitment: {
    enabled?: boolean;
    recurrence: "recurring" | "one-time";
    weekdays: WeekdayKey[];
    startDate?: string;
    endDate?: string;
    specificDate?: string;
  },
  isoDate: string,
): boolean {
  if (commitment.enabled === false || !isValidDateString(isoDate)) {
    return false;
  }

  if (commitment.recurrence === "one-time") {
    return commitment.specificDate === isoDate;
  }

  const weekday = getWeekdayKeyForDate(isoDate);
  if (!commitment.weekdays.includes(weekday)) return false;
  if (commitment.startDate && isoDate < commitment.startDate) return false;
  if (commitment.endDate && isoDate > commitment.endDate) return false;
  return true;
}

/**
 * Returns true if the commitment occupies any portion of isoDate
 * (including overnight continuations starting on the previous local date).
 */
export function doesCommitmentOccurOnDate(
  commitment: CommitmentRecord,
  isoDate: string,
): boolean {
  if (!commitment.enabled || !isValidDateString(isoDate)) return false;
  if (doesCommitmentStartOnDate(commitment, isoDate)) return true;

  if (isOvernightTimeRange(commitment.startTime, commitment.endTime)) {
    const prevDate = addLocalDays(isoDate, -1);
    return doesCommitmentStartOnDate(commitment, prevDate);
  }

  return false;
}

/**
 * Returns all occupied minute segments on isoDate for enabled commitments.
 * Overnight commitments emit [startTime, 24:00) on their start date and [00:00, endTime) on the next date.
 */
export function getCommitmentSegmentsForDate(
  commitments: CommitmentRecord[],
  isoDate: string,
): CommitmentDateSegment[] {
  if (!isValidDateString(isoDate)) return [];

  const prevDate = addLocalDays(isoDate, -1);
  const segments: CommitmentDateSegment[] = [];

  for (const commitment of commitments) {
    if (!commitment.enabled) continue;

    const startMin = timeToMinutes(commitment.startTime);
    const endMin = timeToMinutes(commitment.endTime);
    if (startMin < 0 || endMin < 0 || startMin === endMin) continue;

    const overnight = endMin < startMin;

    // Continuation segment from previous day (00:00 -> endTime)
    if (overnight && doesCommitmentStartOnDate(commitment, prevDate)) {
      segments.push({
        commitment,
        date: isoDate,
        startTime: "00:00",
        endTime: commitment.endTime,
        startMinutes: 0,
        endMinutes: endMin,
        isOvernightStart: false,
        isOvernightContinuation: true,
      });
    }

    // Primary segment starting on isoDate
    if (doesCommitmentStartOnDate(commitment, isoDate)) {
      segments.push({
        commitment,
        date: isoDate,
        startTime: commitment.startTime,
        endTime: overnight ? "24:00" : commitment.endTime,
        startMinutes: startMin,
        endMinutes: overnight ? 1440 : endMin,
        isOvernightStart: overnight,
        isOvernightContinuation: false,
      });
    }
  }

  return segments.sort((a, b) => {
    const startDiff = a.startMinutes - b.startMinutes;
    if (startDiff !== 0) return startDiff;
    return a.endMinutes - b.endMinutes;
  });
}

export function getCommitmentsForDate(
  commitments: CommitmentRecord[],
  isoDate: string,
): CommitmentRecord[] {
  const seen = new Set<string>();
  const result: CommitmentRecord[] = [];
  for (const seg of getCommitmentSegmentsForDate(commitments, isoDate)) {
    if (!seen.has(seg.commitment.id)) {
      seen.add(seg.commitment.id);
      result.push(seg.commitment);
    }
  }
  return result;
}

interface WeekdaySegment {
  weekday: WeekdayKey;
  startMinutes: number;
  endMinutes: number;
  minDate?: string;
  maxDate?: string;
}

type CommitmentLike = {
  enabled?: boolean;
  recurrence: "recurring" | "one-time";
  weekdays: WeekdayKey[];
  startDate?: string;
  endDate?: string;
  specificDate?: string;
  startTime: string;
  endTime: string;
};

function expandRecurringWeekdaySegments(
  commitment: CommitmentLike,
): WeekdaySegment[] {
  const startMin = timeToMinutes(commitment.startTime);
  const endMin = timeToMinutes(commitment.endTime);
  if (startMin < 0 || endMin < 0 || startMin === endMin) return [];

  const overnight = endMin < startMin;
  const segments: WeekdaySegment[] = [];

  for (const day of commitment.weekdays) {
    if (!overnight) {
      segments.push({
        weekday: day,
        startMinutes: startMin,
        endMinutes: endMin,
        minDate: commitment.startDate,
        maxDate: commitment.endDate,
      });
    } else {
      segments.push({
        weekday: day,
        startMinutes: startMin,
        endMinutes: 1440,
        minDate: commitment.startDate,
        maxDate: commitment.endDate,
      });
      segments.push({
        weekday: getNextWeekday(day),
        startMinutes: 0,
        endMinutes: endMin,
        minDate: commitment.startDate
          ? addLocalDays(commitment.startDate, 1)
          : undefined,
        maxDate: commitment.endDate
          ? addLocalDays(commitment.endDate, 1)
          : undefined,
      });
    }
  }

  return segments;
}

function expandOneTimeDateSegments(commitment: CommitmentLike): Array<{
  date: string;
  startMinutes: number;
  endMinutes: number;
}> {
  if (!commitment.specificDate || !isValidDateString(commitment.specificDate)) {
    return [];
  }
  const startMin = timeToMinutes(commitment.startTime);
  const endMin = timeToMinutes(commitment.endTime);
  if (startMin < 0 || endMin < 0 || startMin === endMin) return [];

  if (endMin > startMin) {
    return [
      {
        date: commitment.specificDate,
        startMinutes: startMin,
        endMinutes: endMin,
      },
    ];
  }

  return [
    {
      date: commitment.specificDate,
      startMinutes: startMin,
      endMinutes: 1440,
    },
    {
      date: addLocalDays(commitment.specificDate, 1),
      startMinutes: 0,
      endMinutes: endMin,
    },
  ];
}

function segmentsOverlap(
  aStart: number,
  aEnd: number,
  bStart: number,
  bEnd: number,
): boolean {
  return aStart < bEnd && bStart < aEnd;
}

function hasWeekdayInOverlapRange(
  weekday: WeekdayKey,
  aMin?: string,
  aMax?: string,
  bMin?: string,
  bMax?: string,
): boolean {
  const startBound =
    aMin && bMin ? (aMin > bMin ? aMin : bMin) : (aMin ?? bMin);
  const endBound =
    aMax && bMax ? (aMax < bMax ? aMax : bMax) : (aMax ?? bMax);

  if (startBound && endBound && startBound > endBound) {
    return false;
  }
  if (!startBound || !endBound) {
    return true;
  }

  let cursor = startBound;
  for (let i = 0; i < 7 && cursor <= endBound; i += 1) {
    if (getWeekdayKeyForDate(cursor) === weekday) return true;
    cursor = addLocalDays(cursor, 1);
  }
  return false;
}

/**
 * Exact midnight-aware conflict check between two commitments.
 * Half-open intervals [start, end) allow adjacent schedules (e.g. ending 07:00 and starting 07:00).
 */
export function doCommitmentsConflict(
  a: CommitmentLike,
  b: CommitmentRecord,
): boolean {
  if (a.enabled === false || !b.enabled) return false;

  // One-time vs One-time
  if (a.recurrence === "one-time" && b.recurrence === "one-time") {
    const segsA = expandOneTimeDateSegments(a);
    const segsB = expandOneTimeDateSegments(b);
    return segsA.some((sa) =>
      segsB.some(
        (sb) =>
          sa.date === sb.date &&
          segmentsOverlap(sa.startMinutes, sa.endMinutes, sb.startMinutes, sb.endMinutes),
      ),
    );
  }

  // One-time vs Recurring
  if (a.recurrence === "one-time" && b.recurrence === "recurring") {
    const segsA = expandOneTimeDateSegments(a);
    return segsA.some((sa) => {
      const segsB = getCommitmentSegmentsForDate([b], sa.date);
      return segsB.some((sb) =>
        segmentsOverlap(sa.startMinutes, sa.endMinutes, sb.startMinutes, sb.endMinutes),
      );
    });
  }

  // Recurring vs One-time
  if (a.recurrence === "recurring" && b.recurrence === "one-time") {
    return doCommitmentsConflict(b, {
      ...(a as CommitmentRecord),
      id: "__candidate__",
      title: "",
      category: "Other",
      enabled: a.enabled ?? true,
      createdAt: "",
      updatedAt: "",
    });
  }

  // Recurring vs Recurring (exact weekday + date range + minute interval check)
  const segsA = expandRecurringWeekdaySegments(a);
  const segsB = expandRecurringWeekdaySegments(b);
  return segsA.some((sa) =>
    segsB.some(
      (sb) =>
        sa.weekday === sb.weekday &&
        segmentsOverlap(sa.startMinutes, sa.endMinutes, sb.startMinutes, sb.endMinutes) &&
        hasWeekdayInOverlapRange(
          sa.weekday,
          sa.minDate,
          sa.maxDate,
          sb.minDate,
          sb.maxDate,
        ),
    ),
  );
}

export function validateCommitmentInput(
  input: CommitmentInput,
  existingCommitments: CommitmentRecord[],
  excludeId?: string,
): CommitmentFieldErrors {
  const errors: CommitmentFieldErrors = {};

  if (!input.title.trim()) {
    errors.title = "Commitment title is required.";
  }

  if (!isValidTimeString(input.startTime)) {
    errors.startTime = "Enter a valid start time (HH:mm).";
  }
  if (!isValidTimeString(input.endTime)) {
    errors.endTime = "Enter a valid end time (HH:mm).";
  }
  if (!errors.startTime && !errors.endTime) {
    if (timeToMinutes(input.endTime) === timeToMinutes(input.startTime)) {
      errors.endTime = "End time must differ from start time.";
    }
  }

  if (input.recurrence === "recurring") {
    if (input.weekdays.length === 0) {
      errors.weekdays = "Select at least one weekday.";
    }
    if (input.startDate && !isValidDateString(input.startDate)) {
      errors.startDate = "Enter a valid start date (YYYY-MM-DD).";
    }
    if (input.endDate && !isValidDateString(input.endDate)) {
      errors.endDate = "Enter a valid end date (YYYY-MM-DD).";
    }
    if (
      input.startDate &&
      input.endDate &&
      !errors.startDate &&
      !errors.endDate &&
      input.endDate < input.startDate
    ) {
      errors.endDate = "End date must be on or after start date.";
    }
  } else {
    if (!input.specificDate || !isValidDateString(input.specificDate)) {
      errors.specificDate = "Choose a valid date (YYYY-MM-DD).";
    }
  }

  const hasBasicErrors =
    errors.startTime ||
    errors.endTime ||
    errors.weekdays ||
    errors.startDate ||
    errors.endDate ||
    errors.specificDate;

  if (!hasBasicErrors && input.enabled !== false) {
    const conflict = existingCommitments.find(
      (existing) =>
        existing.id !== excludeId && doCommitmentsConflict(input, existing),
    );
    if (conflict) {
      errors.conflict = `Conflicts with "${conflict.title}" (${formatCommitmentScheduleLabel(conflict)}). Disable or adjust one of them.`;
    }
  }

  return errors;
}

export function createCommitmentRecord(input: CommitmentInput): CommitmentRecord {
  const now = new Date().toISOString();
  const weekdays =
    input.recurrence === "recurring"
      ? WEEKDAY_ORDER.filter((day) => input.weekdays.includes(day))
      : [];

  return {
    id: createId("commit"),
    title: input.title.trim(),
    category: input.category,
    description: input.description?.trim() || undefined,
    enabled: input.enabled ?? true,
    startTime: input.startTime,
    endTime: input.endTime,
    recurrence: input.recurrence,
    weekdays,
    startDate:
      input.recurrence === "recurring" ? input.startDate || undefined : undefined,
    endDate:
      input.recurrence === "recurring" ? input.endDate || undefined : undefined,
    specificDate:
      input.recurrence === "one-time" ? input.specificDate : undefined,
    createdAt: now,
    updatedAt: now,
  };
}

export function updateCommitmentInList(
  commitments: CommitmentRecord[],
  id: string,
  input: CommitmentInput,
): CommitmentRecord[] {
  const now = new Date().toISOString();
  const weekdays =
    input.recurrence === "recurring"
      ? WEEKDAY_ORDER.filter((day) => input.weekdays.includes(day))
      : [];

  return commitments.map((existing) => {
    if (existing.id !== id) return existing;
    return {
      ...existing,
      title: input.title.trim(),
      category: input.category,
      description: input.description?.trim() || undefined,
      enabled: input.enabled ?? existing.enabled,
      startTime: input.startTime,
      endTime: input.endTime,
      recurrence: input.recurrence,
      weekdays,
      startDate:
        input.recurrence === "recurring" ? input.startDate || undefined : undefined,
      endDate:
        input.recurrence === "recurring" ? input.endDate || undefined : undefined,
      specificDate:
        input.recurrence === "one-time" ? input.specificDate : undefined,
      updatedAt: now,
    };
  });
}

export function formatCommitmentScheduleLabel(
  commitment: CommitmentRecord,
): string {
  const overnight = isOvernightTimeRange(
    commitment.startTime,
    commitment.endTime,
  );
  const duration = formatCompactDuration(
    getIntervalDurationMinutes(commitment.startTime, commitment.endTime),
  );
  const timeRange = overnight
    ? `${commitment.startTime} – ${commitment.endTime} (+1d · ${duration})`
    : `${commitment.startTime} – ${commitment.endTime}`;

  if (commitment.recurrence === "one-time" && commitment.specificDate) {
    return `${formatShortDateBadge(commitment.specificDate)} · ${timeRange}`;
  }

  const orderedDays = WEEKDAY_ORDER.filter((day) =>
    commitment.weekdays.includes(day),
  );
  const daysLabel =
    orderedDays.length === 7
      ? "Daily"
      : orderedDays.length === 5 &&
          !orderedDays.includes("sat") &&
          !orderedDays.includes("sun")
        ? "Mon–Fri"
        : orderedDays.map((d) => WEEKDAY_SHORT_LABELS[d]).join(", ");

  if (commitment.startDate && commitment.endDate) {
    return `${daysLabel} · ${timeRange} (${commitment.startDate} to ${commitment.endDate})`;
  }
  if (commitment.startDate) {
    return `${daysLabel} · ${timeRange} (from ${commitment.startDate})`;
  }
  if (commitment.endDate) {
    return `${daysLabel} · ${timeRange} (until ${commitment.endDate})`;
  }
  return `${daysLabel} · ${timeRange}`;
}

export function findSessionCommitmentConflicts(
  sessions: StudySessionRecord[],
  commitments: CommitmentRecord[],
): Array<{
  session: StudySessionRecord;
  commitment: CommitmentRecord;
  segment: CommitmentDateSegment;
}> {
  const conflicts: Array<{
    session: StudySessionRecord;
    commitment: CommitmentRecord;
    segment: CommitmentDateSegment;
  }> = [];

  for (const session of sessions) {
    if (session.status === "Cancelled") continue;
    const sessionStart = timeToMinutes(session.startTime);
    const sessionEnd = timeToMinutes(session.endTime);
    if (sessionStart < 0 || sessionEnd <= sessionStart) continue;

    const segments = getCommitmentSegmentsForDate(commitments, session.date);
    for (const segment of segments) {
      if (
        segmentsOverlap(
          sessionStart,
          sessionEnd,
          segment.startMinutes,
          segment.endMinutes,
        )
      ) {
        conflicts.push({
          session,
          commitment: segment.commitment,
          segment,
        });
      }
    }
  }

  return conflicts;
}

function isValidTimeWindow(value: unknown): value is AvailabilityTimeWindow {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.id === "string" &&
    typeof candidate.startTime === "string" &&
    typeof candidate.endTime === "string" &&
    isValidTimeString(candidate.startTime) &&
    isValidTimeString(candidate.endTime) &&
    timeToMinutes(candidate.endTime) > timeToMinutes(candidate.startTime)
  );
}

function isValidDayAvailability(value: unknown): value is DayAvailability {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.day === "string" &&
    VALID_WEEKDAYS.has(candidate.day) &&
    typeof candidate.enabled === "boolean" &&
    Array.isArray(candidate.windows) &&
    candidate.windows.every(isValidTimeWindow)
  );
}

function isValidCommitment(value: unknown): value is CommitmentRecord {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  if (
    typeof candidate.id !== "string" ||
    typeof candidate.title !== "string" ||
    typeof candidate.category !== "string" ||
    !VALID_CATEGORIES.has(candidate.category) ||
    typeof candidate.enabled !== "boolean" ||
    typeof candidate.startTime !== "string" ||
    !isValidTimeString(candidate.startTime) ||
    typeof candidate.endTime !== "string" ||
    !isValidTimeString(candidate.endTime) ||
    // Allows both same-day (end > start) and overnight (end < start); rejects identical times
    timeToMinutes(candidate.endTime) === timeToMinutes(candidate.startTime) ||
    typeof candidate.recurrence !== "string" ||
    !VALID_RECURRENCES.has(candidate.recurrence) ||
    !Array.isArray(candidate.weekdays) ||
    !candidate.weekdays.every(
      (day) => typeof day === "string" && VALID_WEEKDAYS.has(day),
    ) ||
    typeof candidate.createdAt !== "string" ||
    typeof candidate.updatedAt !== "string"
  ) {
    return false;
  }

  if (
    candidate.recurrence === "one-time" &&
    (typeof candidate.specificDate !== "string" ||
      !isValidDateString(candidate.specificDate))
  ) {
    return false;
  }
  if (
    candidate.startDate !== undefined &&
    (typeof candidate.startDate !== "string" ||
      !isValidDateString(candidate.startDate))
  ) {
    return false;
  }
  if (
    candidate.endDate !== undefined &&
    (typeof candidate.endDate !== "string" ||
      !isValidDateString(candidate.endDate))
  ) {
    return false;
  }

  return true;
}

export function isValidAvailabilityConfig(
  value: unknown,
): value is AvailabilityConfig {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  if (
    candidate.version !== 1 ||
    !Array.isArray(candidate.weekly) ||
    candidate.weekly.length !== WEEKDAY_ORDER.length ||
    !candidate.weekly.every(isValidDayAvailability) ||
    !Array.isArray(candidate.commitments) ||
    !candidate.commitments.every(isValidCommitment) ||
    typeof candidate.updatedAt !== "string"
  ) {
    return false;
  }

  const seenDays = new Set(candidate.weekly.map((entry) => entry.day));
  return seenDays.size === WEEKDAY_ORDER.length;
}
