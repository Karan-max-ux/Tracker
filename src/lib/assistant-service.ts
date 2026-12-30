import {
  getWeekdayKeyForDate,
  sortWindowsChronologically,
} from "@/lib/availability-service";
import {
  addLocalDays,
  isValidDateString,
  isValidTimeString,
  timeToMinutes,
} from "@/lib/date";
import { findConflictingSession } from "@/lib/study-session-service";
import type {
  AssistantActionProposal,
  AssistantContextPayload,
  AssistantConversation,
  AssistantMessage,
} from "@/types/assistant";
import type { CourseRecord } from "@/types/course";
import type { StudySessionRecord } from "@/types/study-session";
import type { TaskRecord } from "@/types/task";

export const ASSISTANT_STORAGE_KEY = "coursetrack:assistant:v1";
export const MAX_CONVERSATIONS = 25;
export const MAX_MESSAGES_PER_CONVERSATION = 60;
export const MAX_CONTEXT_MESSAGES_FOR_API = 12;

const VALID_ROLES = new Set<string>(["user", "assistant"]);
const VALID_MSG_STATUSES = new Set<string>(["complete", "streaming", "error"]);
const VALID_ACTION_KINDS = new Set<string>([
  "create_session",
  "create_task",
  "reschedule_session",
]);
const VALID_ACTION_STATUSES = new Set<string>([
  "pending",
  "confirmed",
  "cancelled",
  "failed",
]);
const VALID_PRIORITIES = new Set<string>(["Low", "Medium", "High"]);

export function createAssistantId(prefix: string): string {
  const randomPart = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${randomPart}`;
}

export function generateConversationTitle(firstMessage: string): string {
  const cleaned = firstMessage.replace(/\s+/g, " ").trim();
  if (!cleaned) return "New conversation";
  return cleaned.length > 48 ? `${cleaned.slice(0, 45).trimEnd()}...` : cleaned;
}

export function createConversationRecord(
  firstMessage?: AssistantMessage,
): AssistantConversation {
  const now = new Date().toISOString();
  return {
    id: createAssistantId("conv"),
    title: firstMessage
      ? generateConversationTitle(firstMessage.content)
      : "New conversation",
    createdAt: now,
    updatedAt: now,
    messages: firstMessage ? [firstMessage] : [],
  };
}

export function clampConversations(
  conversations: AssistantConversation[],
): AssistantConversation[] {
  return [...conversations]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, MAX_CONVERSATIONS)
    .map((conv) => ({
      ...conv,
      messages: conv.messages.slice(-MAX_MESSAGES_PER_CONVERSATION),
    }));
}

/**
 * Resets any message left in "streaming" status (e.g. interrupted by page reload)
 * so the UI never appears permanently stuck waiting for a reply.
 */
export function normalizeLoadedConversations(
  conversations: AssistantConversation[],
): AssistantConversation[] {
  return clampConversations(conversations).map((conv) => ({
    ...conv,
    messages: conv.messages.map((msg) =>
      msg.status === "streaming"
        ? {
            ...msg,
            status: "error",
            errorMessage:
              msg.errorMessage ??
              "Response was interrupted. Click Retry to try again.",
          }
        : msg,
    ),
  }));
}

function isValidActionProposal(value: unknown): value is AssistantActionProposal {
  if (!value || typeof value !== "object") return false;
  const c = value as Record<string, unknown>;
  if (
    typeof c.id !== "string" ||
    typeof c.kind !== "string" ||
    !VALID_ACTION_KINDS.has(c.kind) ||
    typeof c.summary !== "string" ||
    typeof c.status !== "string" ||
    !VALID_ACTION_STATUSES.has(c.status) ||
    !c.payload ||
    typeof c.payload !== "object"
  ) {
    return false;
  }

  const p = c.payload as Record<string, unknown>;
  if (c.kind === "create_session") {
    return (
      typeof p.title === "string" &&
      p.title.trim().length > 0 &&
      typeof p.date === "string" &&
      isValidDateString(p.date) &&
      typeof p.startTime === "string" &&
      isValidTimeString(p.startTime) &&
      typeof p.endTime === "string" &&
      isValidTimeString(p.endTime) &&
      timeToMinutes(p.endTime) > timeToMinutes(p.startTime)
    );
  }

  if (c.kind === "create_task") {
    return (
      typeof p.title === "string" &&
      p.title.trim().length > 0 &&
      typeof p.dueDate === "string" &&
      isValidDateString(p.dueDate) &&
      typeof p.priority === "string" &&
      VALID_PRIORITIES.has(p.priority)
    );
  }

  // reschedule_session
  return (
    typeof p.sessionId === "string" &&
    p.sessionId.trim().length > 0 &&
    typeof p.sessionTitle === "string" &&
    typeof p.date === "string" &&
    isValidDateString(p.date) &&
    typeof p.startTime === "string" &&
    isValidTimeString(p.startTime) &&
    typeof p.endTime === "string" &&
    isValidTimeString(p.endTime) &&
    timeToMinutes(p.endTime) > timeToMinutes(p.startTime)
  );
}

function isValidMessage(value: unknown): value is AssistantMessage {
  if (!value || typeof value !== "object") return false;
  const c = value as Record<string, unknown>;
  if (
    typeof c.id !== "string" ||
    typeof c.role !== "string" ||
    !VALID_ROLES.has(c.role) ||
    typeof c.content !== "string" ||
    typeof c.createdAt !== "string" ||
    typeof c.status !== "string" ||
    !VALID_MSG_STATUSES.has(c.status)
  ) {
    return false;
  }

  if (
    c.actionProposals !== undefined &&
    (!Array.isArray(c.actionProposals) ||
      !c.actionProposals.every(isValidActionProposal))
  ) {
    return false;
  }

  return true;
}

export function isAssistantConversationArray(
  value: unknown,
): value is AssistantConversation[] {
  if (!Array.isArray(value)) return false;
  return value.every((item) => {
    if (!item || typeof item !== "object") return false;
    const c = item as Record<string, unknown>;
    return (
      typeof c.id === "string" &&
      typeof c.title === "string" &&
      typeof c.createdAt === "string" &&
      typeof c.updatedAt === "string" &&
      Array.isArray(c.messages) &&
      c.messages.every(isValidMessage)
    );
  });
}

export interface LiveActionValidationContext {
  courses: CourseRecord[];
  tasks: TaskRecord[];
  sessions: StudySessionRecord[];
}

export function validateProposalAgainstStores(
  proposal: AssistantActionProposal,
  live: LiveActionValidationContext,
): string | null {
  if (!isValidActionProposal(proposal)) {
    return "Proposal contains invalid fields.";
  }

  const courseIds = new Set(live.courses.map((c) => c.id));
  const taskIds = new Set(live.tasks.map((t) => t.id));

  if (proposal.kind === "create_session") {
    const p = proposal.payload;
    if (p.courseId && !courseIds.has(p.courseId)) {
      return "Referenced course no longer exists.";
    }
    if (p.taskId && !taskIds.has(p.taskId)) {
      return "Referenced task no longer exists.";
    }
    const conflict = findConflictingSession(live.sessions, {
      date: p.date,
      startTime: p.startTime,
      endTime: p.endTime,
      status: "Scheduled",
    });
    if (conflict) {
      return `Conflicts with "${conflict.title}" (${conflict.startTime} – ${conflict.endTime}).`;
    }
    return null;
  }

  if (proposal.kind === "create_task") {
    const p = proposal.payload;
    if (p.courseId && !courseIds.has(p.courseId)) {
      return "Referenced course no longer exists.";
    }
    if (
      p.durationMinutes !== undefined &&
      (!Number.isFinite(p.durationMinutes) || p.durationMinutes <= 0)
    ) {
      return "Task duration must be greater than 0 minutes.";
    }
    return null;
  }

  // reschedule_session
  const p = proposal.payload;
  const target = live.sessions.find((s) => s.id === p.sessionId);
  if (!target) {
    return "Referenced study session no longer exists.";
  }
  const conflict = findConflictingSession(
    live.sessions,
    {
      date: p.date,
      startTime: p.startTime,
      endTime: p.endTime,
      status: "Scheduled",
    },
    p.sessionId,
  );
  if (conflict) {
    return `Conflicts with "${conflict.title}" (${conflict.startTime} – ${conflict.endTime}).`;
  }
  return null;
}

export function sanitizeProposals(
  raw: unknown,
  live: LiveActionValidationContext,
): AssistantActionProposal[] {
  if (!Array.isArray(raw)) return [];
  const valid: AssistantActionProposal[] = [];
  for (const item of raw) {
    if (!isValidActionProposal(item)) continue;
    const error = validateProposalAgainstStores(item, live);
    if (!error) {
      valid.push({ ...item, status: "pending", error: undefined });
    }
  }
  return valid.slice(0, 3);
}

function minutesToHHMM(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(totalMinutes, 23 * 60 + 59));
  const hh = String(Math.floor(clamped / 60)).padStart(2, "0");
  const mm = String(clamped % 60).padStart(2, "0");
  return `${hh}:${mm}`;
}

export interface AvailableSlot {
  date: string;
  startTime: string;
  endTime: string;
  usedFallbackPreferenceWindow: boolean;
}

/**
 * Finds the first conflict-free local study slot across the next 7 days that respects:
 * 1. Enabled availability windows (or preferredStartTime..preferredEndTime if none configured)
 * 2. Active recurring & one-time commitment segments (including overnight continuations)
 * 3. Existing non-cancelled study sessions (optionally excluding one session when rescheduling)
 */
export function findNextAvailableSlot(
  context: AssistantContextPayload,
  desiredDurationMinutes: number,
  options?: { excludeSessionId?: string; startOffsetDays?: number; maxDays?: number },
): AvailableSlot | null {
  if (!isValidDateString(context.todayDate)) return null;

  const duration = Math.max(
    15,
    Math.min(Math.round(desiredDurationMinutes), 240),
  );
  const startOffset = options?.startOffsetDays ?? 0;
  const maxDays = options?.maxDays ?? 7;

  for (let offset = startOffset; offset < startOffset + maxDays; offset += 1) {
    const date = addLocalDays(context.todayDate, offset);
    const weekday = getWeekdayKeyForDate(date);
    const dayConfig = context.availability.weekly.find((d) => d.day === weekday);

    let candidateWindows: Array<{ startTime: string; endTime: string }> = [];
    let usedFallback = false;

    if (context.availability.hasAnyEnabledWindow) {
      if (!dayConfig || !dayConfig.enabled || dayConfig.windows.length === 0) {
        continue;
      }
      candidateWindows = sortWindowsChronologically(
        dayConfig.windows.map((w, idx) => ({ id: `w-${idx}`, ...w })),
      );
    } else {
      usedFallback = true;
      candidateWindows = [
        {
          startTime: context.preferences.preferredStartTime,
          endTime: context.preferences.preferredEndTime,
        },
      ];
    }

    // Collect all busy [startMin, endMin) intervals on this date (commitments + non-cancelled sessions)
    const busy: Array<[number, number]> = [];
    for (const seg of context.availability.blockedSegmentsNext7Days) {
      if (seg.date === date) {
        busy.push([seg.startMinutes, seg.endMinutes]);
      }
    }
    for (const session of context.sessions.upcomingAndToday) {
      if (session.id === options?.excludeSessionId) continue;
      if (session.date === date && session.status !== "Cancelled") {
        const s = timeToMinutes(session.startTime);
        const e = timeToMinutes(session.endTime);
        if (s >= 0 && e > s) busy.push([s, e]);
      }
    }

    for (const win of candidateWindows) {
      const winStart = timeToMinutes(win.startTime);
      const winEnd = timeToMinutes(win.endTime);
      if (winStart < 0 || winEnd - winStart < duration) continue;

      // Scan in 15-minute increments for a clean slot
      for (let cursor = winStart; cursor + duration <= winEnd; cursor += 15) {
        const slotEnd = cursor + duration;
        const collides = busy.some(
          ([busyStart, busyEnd]) => cursor < busyEnd && busyStart < slotEnd,
        );
        if (!collides) {
          return {
            date,
            startTime: minutesToHHMM(cursor),
            endTime: minutesToHHMM(slotEnd),
            usedFallbackPreferenceWindow: usedFallback,
          };
        }
      }
    }
  }

  return null;
}

export function formatAssistantMessageTime(isoTimestamp: string): string {
  try {
    const date = new Date(isoTimestamp);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}
