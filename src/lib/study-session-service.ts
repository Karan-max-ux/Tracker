import {
  getDurationMinutes,
  isValidDateString,
  isValidTimeString,
  timeToMinutes,
} from "@/lib/date";
import type {
  CreateStudySessionInput,
  StudySessionFieldErrors,
  StudySessionRecord,
  StudySessionStatus,
  StudySessionWeekSummary,
  UpdateStudySessionInput,
} from "@/types/study-session";

export const STUDY_SESSIONS_STORAGE_KEY = "coursetrack:study-sessions:v1";

const VALID_STATUSES = new Set<string>(["Scheduled", "Completed", "Cancelled"]);

function createStudySessionId(): string {
  const randomPart = Math.random().toString(36).slice(2, 8);
  return `sess-${Date.now().toString(36)}-${randomPart}`;
}

export function isStudySessionRecordArray(
  value: unknown,
): value is StudySessionRecord[] {
  if (!Array.isArray(value)) return false;

  return value.every((item) => {
    if (!item || typeof item !== "object") return false;
    const candidate = item as Record<string, unknown>;
    return (
      typeof candidate.id === "string" &&
      typeof candidate.title === "string" &&
      typeof candidate.date === "string" &&
      isValidDateString(candidate.date) &&
      typeof candidate.startTime === "string" &&
      isValidTimeString(candidate.startTime) &&
      typeof candidate.endTime === "string" &&
      isValidTimeString(candidate.endTime) &&
      timeToMinutes(candidate.endTime) > timeToMinutes(candidate.startTime) &&
      typeof candidate.status === "string" &&
      VALID_STATUSES.has(candidate.status) &&
      typeof candidate.createdAt === "string" &&
      typeof candidate.updatedAt === "string"
    );
  });
}

/**
 * Checks whether two time intervals [startA, endA) and [startB, endB) overlap.
 * Adjacent intervals (e.g. 10:00–11:00 and 11:00–12:00) do NOT overlap.
 */
export function hasTimeOverlap(
  startA: string,
  endA: string,
  startB: string,
  endB: string,
): boolean {
  const aStart = timeToMinutes(startA);
  const aEnd = timeToMinutes(endA);
  const bStart = timeToMinutes(startB);
  const bEnd = timeToMinutes(endB);
  if (aStart < 0 || aEnd < 0 || bStart < 0 || bEnd < 0) return false;
  return aStart < bEnd && bStart < aEnd;
}

/**
 * Finds the first non-cancelled session on the same date that overlaps candidate.
 * Pass excludeSessionId when editing an existing session to avoid self-conflict.
 */
export function findConflictingSession(
  sessions: StudySessionRecord[],
  candidate: {
    date: string;
    startTime: string;
    endTime: string;
    status?: StudySessionStatus;
  },
  excludeSessionId?: string,
): StudySessionRecord | undefined {
  if (candidate.status === "Cancelled") {
    return undefined;
  }

  return sessions.find((session) => {
    if (excludeSessionId && session.id === excludeSessionId) return false;
    if (session.status === "Cancelled") return false;
    if (session.date !== candidate.date) return false;
    return hasTimeOverlap(
      session.startTime,
      session.endTime,
      candidate.startTime,
      candidate.endTime,
    );
  });
}

export interface SessionValidationOptions {
  excludeSessionId?: string;
  validCourseIds?: Set<string>;
  validTaskIds?: Set<string>;
  allowedOrphanCourseId?: string;
  allowedOrphanTaskId?: string;
}

export function validateStudySessionInput(
  input: {
    title: string;
    date: string;
    startTime: string;
    endTime: string;
    status: StudySessionStatus;
    courseId?: string;
    taskId?: string;
  },
  existingSessions: StudySessionRecord[],
  options: SessionValidationOptions = {},
): StudySessionFieldErrors {
  const errors: StudySessionFieldErrors = {};

  if (!input.title.trim()) {
    errors.title = "Session title is required.";
  }

  if (!input.date.trim() || !isValidDateString(input.date)) {
    errors.date = "Please choose a valid date (YYYY-MM-DD).";
  }

  if (!isValidTimeString(input.startTime)) {
    errors.startTime = "Please enter a valid start time (HH:mm).";
  }

  if (!isValidTimeString(input.endTime)) {
    errors.endTime = "Please enter a valid end time (HH:mm).";
  }

  if (!errors.startTime && !errors.endTime) {
    if (timeToMinutes(input.endTime) <= timeToMinutes(input.startTime)) {
      errors.endTime = "End time must be later than start time.";
    }
  }

  if (
    input.courseId &&
    options.validCourseIds &&
    !options.validCourseIds.has(input.courseId) &&
    input.courseId !== options.allowedOrphanCourseId
  ) {
    errors.courseId = "Selected course no longer exists.";
  }

  if (
    input.taskId &&
    options.validTaskIds &&
    !options.validTaskIds.has(input.taskId) &&
    input.taskId !== options.allowedOrphanTaskId
  ) {
    errors.taskId = "Selected task no longer exists.";
  }

  if (!errors.date && !errors.startTime && !errors.endTime) {
    const conflict = findConflictingSession(
      existingSessions,
      {
        date: input.date,
        startTime: input.startTime,
        endTime: input.endTime,
        status: input.status,
      },
      options.excludeSessionId,
    );
    if (conflict) {
      errors.conflict = `Conflicts with "${conflict.title}" (${conflict.startTime} – ${conflict.endTime}). Choose a different time slot.`;
    }
  }

  return errors;
}

export function sortSessionsChronologically(
  sessions: StudySessionRecord[],
): StudySessionRecord[] {
  return [...sessions].sort((a, b) => {
    const dateDiff = a.date.localeCompare(b.date);
    if (dateDiff !== 0) return dateDiff;
    const startDiff = a.startTime.localeCompare(b.startTime);
    if (startDiff !== 0) return startDiff;
    return a.endTime.localeCompare(b.endTime);
  });
}

export function getSessionsForDate(
  sessions: StudySessionRecord[],
  date: string,
): StudySessionRecord[] {
  return sortSessionsChronologically(
    sessions.filter((session) => session.date === date),
  );
}

export function getSessionsForWeek(
  sessions: StudySessionRecord[],
  weekDates: string[],
): StudySessionRecord[] {
  const dateSet = new Set(weekDates);
  return sortSessionsChronologically(
    sessions.filter((session) => dateSet.has(session.date)),
  );
}

export function computeWeekSummary(
  sessions: StudySessionRecord[],
  weekDates: string[],
): StudySessionWeekSummary {
  const weekSessions = getSessionsForWeek(sessions, weekDates);

  let totalPlannedMinutes = 0;
  let completedMinutes = 0;
  let remainingMinutes = 0;
  let scheduledCount = 0;
  let completedCount = 0;
  let cancelledCount = 0;

  for (const session of weekSessions) {
    const duration = getDurationMinutes(session.startTime, session.endTime);
    if (session.status === "Cancelled") {
      cancelledCount += 1;
      continue;
    }

    totalPlannedMinutes += duration;
    if (session.status === "Completed") {
      completedMinutes += duration;
      completedCount += 1;
    } else {
      remainingMinutes += duration;
      scheduledCount += 1;
    }
  }

  return {
    totalPlannedMinutes,
    completedMinutes,
    remainingMinutes,
    scheduledCount,
    completedCount,
    cancelledCount,
  };
}

export function createStudySessionRecord(
  input: CreateStudySessionInput,
): StudySessionRecord {
  const now = new Date().toISOString();
  const status: StudySessionStatus = input.status ?? "Scheduled";

  return {
    id: createStudySessionId(),
    title: input.title.trim(),
    description: input.description?.trim() || undefined,
    courseId: input.courseId?.trim() || undefined,
    taskId: input.taskId?.trim() || undefined,
    date: input.date,
    startTime: input.startTime,
    endTime: input.endTime,
    status,
    createdAt: now,
    updatedAt: now,
    completedAt: status === "Completed" ? now : undefined,
  };
}

export function updateStudySessionInList(
  sessions: StudySessionRecord[],
  sessionId: string,
  patch: UpdateStudySessionInput,
): StudySessionRecord[] {
  const now = new Date().toISOString();

  return sessions.map((session) => {
    if (session.id !== sessionId) return session;

    const nextStatus: StudySessionStatus = patch.status ?? session.status;
    let nextCompletedAt = session.completedAt;
    if (nextStatus === "Completed" && !nextCompletedAt) {
      nextCompletedAt = now;
    } else if (nextStatus !== "Completed") {
      nextCompletedAt = undefined;
    }

    const nextDescription =
      patch.description === null
        ? undefined
        : patch.description !== undefined
          ? patch.description.trim() || undefined
          : session.description;

    const nextCourseId =
      patch.courseId === null
        ? undefined
        : patch.courseId !== undefined
          ? patch.courseId.trim() || undefined
          : session.courseId;

    const nextTaskId =
      patch.taskId === null
        ? undefined
        : patch.taskId !== undefined
          ? patch.taskId.trim() || undefined
          : session.taskId;

    return {
      ...session,
      title: patch.title !== undefined ? patch.title.trim() : session.title,
      description: nextDescription,
      courseId: nextCourseId,
      taskId: nextTaskId,
      date: patch.date ?? session.date,
      startTime: patch.startTime ?? session.startTime,
      endTime: patch.endTime ?? session.endTime,
      status: nextStatus,
      updatedAt: now,
      completedAt: nextCompletedAt,
    };
  });
}

export function deleteStudySessionFromList(
  sessions: StudySessionRecord[],
  sessionId: string,
): StudySessionRecord[] {
  return sessions.filter((session) => session.id !== sessionId);
}
