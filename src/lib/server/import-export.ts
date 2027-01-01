import "server-only";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import {
  BACKUP_KEY_NAMES,
  computeSha256Hex,
  type BackupKeyName,
  type ConflictResolutionChoice,
  type CourseTrackBackupFile,
  type ImportCommitSummary,
  type ImportConflictItem,
  type ImportEntityCounts,
  type ImportInvalidRecord,
  type ImportPreviewReport,
  type ImportWarning,
} from "@/lib/backup-format";
import {
  WEEKDAY_ORDER,
  sortWindowsChronologically,
  validateCommitmentInput,
  validateWeeklyAvailability,
} from "@/lib/availability-service";
import {
  calculateCourseStats,
  generateCourseSlug,
  isValidCourseUrl,
} from "@/lib/course-service";
import { isValidDateString, isValidTimeString, timeToMinutes } from "@/lib/date";
import {
  isValidIntegrationPreferences,
  normalizeIntegrationPreferences,
} from "@/lib/integration-service";
import { detectCoursePlatformUrl } from "@/lib/integrations/url-detector";
import { validatePreferencesConfig } from "@/lib/preferences-service";
import { ApiServiceError } from "@/lib/server/api-utils";
import { getAccountLimits } from "@/lib/server/limits";
import type {
  CourseIconName,
  CoursePlatform,
  CourseStatus,
  LessonType,
  PriorityLevel,
} from "@/types";
import type {
  AssistantActionProposal,
  AssistantPlanCard,
} from "@/types/assistant";
import type {
  CommitmentCategory,
  CommitmentInput,
  DayAvailability,
  WeekdayKey,
} from "@/types/availability";
import type { PreferencesConfig } from "@/types/preferences";

export const IMPORT_MAX_BYTES = 4 * 1024 * 1024; // Default 4 MB (fits under Vercel Hobby 4.5 MB limit)
export const IMPORT_TX_OPTIONS = {
  maxWait: 10_000,
  timeout: 60_000,
} as const;

const VALID_PLATFORMS = new Set<string>([
  "Apna College",
  "Udemy",
  "Coursera",
  "YouTube",
  "Other",
]);
const VALID_COURSE_STATUSES = new Set<string>([
  "In Progress",
  "Not Started",
  "Completed",
  "Paused",
]);
const VALID_PRIORITIES = new Set<string>(["Urgent", "High", "Medium", "Low"]);
const VALID_TASK_STATUSES = new Set<string>(["Pending", "In Progress", "Completed"]);
const VALID_TASK_PRIORITIES = new Set<string>(["Low", "Medium", "High"]);
const VALID_SESSION_STATUSES = new Set<string>(["Scheduled", "Completed", "Cancelled"]);
const VALID_LESSON_TYPES = new Set<string>(["Video", "Exercise", "Project", "Reading"]);
const VALID_CATEGORIES = new Set<string>([
  "College",
  "Work",
  "Travel",
  "Sleep",
  "Meals",
  "Exercise",
  "Personal",
  "Other",
]);

function truncateRaw(val: unknown): string {
  try {
    const str = JSON.stringify(val);
    return str.length > 200 ? `${str.slice(0, 197)}...` : str;
  } catch {
    return String(val).slice(0, 200);
  }
}

function parseOptionalDate(val: unknown): Date | null {
  if (typeof val !== "string" || !val.trim()) return null;
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? null : d;
}

function canonicalUrlOrNull(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  const detected = detectCoursePlatformUrl(trimmed);
  return detected.valid ? detected.canonicalUrl : null;
}

function stableJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(stableJson).join(",")}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableJson(v)}`).join(",")}}`;
}

interface ParsedLesson {
  clientId: string;
  title: string;
  chapter: string | null;
  order: number;
  duration: number;
  durationKnown: boolean;
  externalId: string | null;
  sourceUrl: string | null;
  type: LessonType;
  statusLabel: string | null;
  completed: boolean;
  completedAt: Date | null;
}

interface ParsedModule {
  clientId: string;
  title: string;
  order: number;
  defaultOpen: boolean;
  lessons: ParsedLesson[];
}

interface ParsedCourse {
  clientId: string;
  preferredSlug: string;
  title: string;
  shortTitle: string;
  description: string;
  category: string;
  platform: CoursePlatform;
  courseUrl: string;
  canonicalUrl: string | null;
  thumbnail: string;
  instructor: string;
  totalDuration: number;
  completedDuration: number;
  progress: number;
  status: CourseStatus;
  priority: PriorityLevel;
  isUrgent: boolean;
  targetDate: string;
  icon: CourseIconName;
  legacyScheduleJson: unknown;
  legacyAssignmentsJson: unknown;
  modules: ParsedModule[];
}

interface ParsedTask {
  clientId: string;
  title: string;
  description: string;
  status: string;
  priority: string;
  dueDate: string;
  oldCourseId: string | null;
  durationMinutes: number | null;
  completedAt: Date | null;
}

interface ParsedSession {
  clientId: string;
  title: string;
  description: string | null;
  oldCourseId: string | null;
  oldTaskId: string | null;
  date: string;
  startTime: string;
  endTime: string;
  status: string;
  completedAt: Date | null;
}

interface ParsedCommitment {
  clientId: string;
  input: CommitmentInput;
}

interface ParsedMessage {
  clientId: string;
  role: "user" | "assistant";
  content: string;
  status: "complete" | "error";
  sourceMode: string | null;
  errorMessage: string | null;
  planCard: AssistantPlanCard | null;
  actionProposals: AssistantActionProposal[] | null;
  createdAt: Date | null;
  wasStreaming: boolean;
}

interface ParsedConversation {
  clientId: string;
  title: string;
  messages: ParsedMessage[];
}

interface ParsedBundle {
  courses: ParsedCourse[];
  tasks: ParsedTask[];
  sessions: ParsedSession[];
  weekly: DayAvailability[] | null;
  commitments: ParsedCommitment[];
  preferences: Omit<PreferencesConfig, "updatedAt"> | null;
  integrations: {
    preferredImportPlatform: CoursePlatform;
    autoDetectPlatformFromUrl: boolean;
    showManualFallbackTips: boolean;
    dismissedNotices: string[];
  } | null;
  conversations: ParsedConversation[];
  invalidRecords: ImportInvalidRecord[];
  warnings: ImportWarning[];
}

async function parseRawBackupKeys(
  rawKeys: Record<BackupKeyName, string | null>,
  checksums: Record<BackupKeyName, string | null>,
): Promise<ParsedBundle> {
  const invalidRecords: ImportInvalidRecord[] = [];
  const warnings: ImportWarning[] = [];

  const parseJsonKey = async (key: BackupKeyName): Promise<unknown> => {
    const raw = rawKeys[key];
    if (raw === null) return null;

    const expected = checksums[key];
    if (expected) {
      const actual = await computeSha256Hex(raw);
      if (actual !== expected) {
        warnings.push({
          code: "CHECKSUM_MISMATCH",
          key,
          message: `Checksum mismatch detected for ${key}; raw payload was still inspected.`,
        });
      }
    }

    try {
      return JSON.parse(raw);
    } catch {
      warnings.push({
        code: "INVALID_KEY_JSON",
        key,
        message: `Key "${key}" contains malformed JSON and cannot be imported.`,
      });
      invalidRecords.push({
        key,
        index: null,
        reason: "Malformed JSON",
        rawPreview: raw.slice(0, 200),
      });
      return null;
    }
  };

  // 1. Courses
  const courses: ParsedCourse[] = [];
  const rawCourses = await parseJsonKey("courses");
  if (rawCourses !== null) {
    if (!Array.isArray(rawCourses)) {
      invalidRecords.push({
        key: "courses",
        index: null,
        reason: "Expected an array of courses.",
        rawPreview: truncateRaw(rawCourses),
      });
    } else {
      rawCourses.forEach((item, index) => {
        if (!item || typeof item !== "object") {
          invalidRecords.push({
            key: "courses",
            index,
            reason: "Course entry is not an object.",
            rawPreview: truncateRaw(item),
          });
          return;
        }
        const c = item as Record<string, unknown>;
        const clientId = typeof c.id === "string" && c.id.trim() ? c.id.trim() : "";
        const title = typeof c.title === "string" ? c.title.trim() : "";
        const platform = typeof c.platform === "string" ? c.platform : "";
        const targetDate = typeof c.targetDate === "string" ? c.targetDate.trim() : "";

        if (!clientId || !title || !VALID_PLATFORMS.has(platform) || !isValidDateString(targetDate)) {
          invalidRecords.push({
            key: "courses",
            index,
            recordId: clientId || undefined,
            reason: "Course is missing a valid id, title, platform, or targetDate (YYYY-MM-DD).",
            rawPreview: truncateRaw(item),
          });
          return;
        }

        const rawModules = Array.isArray(c.modules) ? c.modules : [];
        const modules: ParsedModule[] = [];
        rawModules.forEach((mItem, mIdx) => {
          if (!mItem || typeof mItem !== "object") {
            invalidRecords.push({
              key: "courses",
              index: mIdx,
              recordId: clientId,
              reason: "Module entry is not an object.",
              rawPreview: truncateRaw(mItem),
            });
            return;
          }
          const m = mItem as Record<string, unknown>;
          const mId = typeof m.id === "string" && m.id.trim() ? m.id.trim() : `mod-${mIdx}`;
          const mTitle = typeof m.title === "string" ? m.title.trim() : "";
          if (!mTitle) {
            invalidRecords.push({
              key: "courses",
              index: mIdx,
              recordId: mId,
              reason: "Module is missing a title.",
              rawPreview: truncateRaw(mItem),
            });
            return;
          }

          const rawLessons = Array.isArray(m.lessons) ? m.lessons : [];
          const lessons: ParsedLesson[] = [];
          rawLessons.forEach((lItem, lIdx) => {
            if (!lItem || typeof lItem !== "object") {
              invalidRecords.push({
                key: "courses",
                index: lIdx,
                recordId: mId,
                reason: "Lesson entry is not an object.",
                rawPreview: truncateRaw(lItem),
              });
              return;
            }
            const l = lItem as Record<string, unknown>;
            const lId = typeof l.id === "string" && l.id.trim() ? l.id.trim() : `les-${mIdx}-${lIdx}`;
            const lTitle = typeof l.title === "string" ? l.title.trim() : "";
            if (!lTitle) {
              invalidRecords.push({
                key: "courses",
                index: lIdx,
                recordId: lId,
                reason: "Lesson is missing a title.",
                rawPreview: truncateRaw(lItem),
              });
              return;
            }
            const durationKnown = l.durationKnown !== false;
            const rawDur = typeof l.duration === "number" && Number.isFinite(l.duration) ? Math.max(0, Math.round(l.duration)) : 0;
            lessons.push({
              clientId: lId,
              title: lTitle,
              chapter: typeof l.chapter === "string" && l.chapter.trim() ? l.chapter.trim() : null,
              order: lIdx,
              duration: durationKnown ? rawDur : 0,
              durationKnown,
              externalId: typeof l.externalId === "string" && l.externalId.trim() ? l.externalId.trim() : null,
              sourceUrl:
                typeof l.sourceUrl === "string" && l.sourceUrl.trim() && isValidCourseUrl(l.sourceUrl)
                  ? l.sourceUrl.trim()
                  : null,
              type: (typeof l.type === "string" && VALID_LESSON_TYPES.has(l.type) ? l.type : "Video") as LessonType,
              statusLabel: typeof l.statusLabel === "string" ? l.statusLabel : null,
              completed: Boolean(l.completed),
              completedAt: parseOptionalDate(l.completedAt),
            });
          });

          modules.push({
            clientId: mId,
            title: mTitle,
            order: typeof m.order === "number" && Number.isFinite(m.order) ? Math.max(0, Math.floor(m.order)) : mIdx,
            defaultOpen: Boolean(m.defaultOpen),
            lessons,
          });
        });

        const courseUrl = typeof c.courseUrl === "string" ? c.courseUrl.trim() : "";
        const rawStatus = typeof c.status === "string" && VALID_COURSE_STATUSES.has(c.status) ? (c.status as CourseStatus) : "Not Started";
        const stats = calculateCourseStats(
          modules.map((m) => ({
            id: m.clientId,
            title: m.title,
            order: m.order,
            lessons: m.lessons.map((l) => ({
              id: l.clientId,
              title: l.title,
              duration: l.duration,
              durationKnown: l.durationKnown,
              completed: l.completed,
              completedAt: l.completedAt ? l.completedAt.toISOString() : null,
              type: l.type,
            })),
          })),
          typeof c.totalDuration === "number" && Number.isFinite(c.totalDuration) ? Math.max(0, Math.round(c.totalDuration)) : 0,
          rawStatus === "Paused" ? "Paused" : undefined,
        );

        courses.push({
          clientId,
          preferredSlug: clientId,
          title,
          shortTitle: typeof c.shortTitle === "string" && c.shortTitle.trim() ? c.shortTitle.trim() : title,
          description: typeof c.description === "string" ? c.description.trim() : "",
          category: typeof c.category === "string" && c.category.trim() ? c.category.trim() : "General",
          platform: platform as CoursePlatform,
          courseUrl,
          canonicalUrl: canonicalUrlOrNull(courseUrl),
          thumbnail:
            typeof c.thumbnail === "string" && c.thumbnail.trim() && isValidCourseUrl(c.thumbnail)
              ? c.thumbnail.trim()
              : "",
          instructor: typeof c.instructor === "string" && c.instructor.trim() ? c.instructor.trim() : "Self-paced",
          totalDuration: stats.totalDuration,
          completedDuration: stats.completedDuration,
          progress: stats.progress,
          status: stats.status,
          priority: (typeof c.priority === "string" && VALID_PRIORITIES.has(c.priority) ? c.priority : "Medium") as PriorityLevel,
          isUrgent: Boolean(c.isUrgent),
          targetDate,
          icon: (typeof c.icon === "string" && c.icon.trim() ? c.icon.trim() : "code-2") as CourseIconName,
          legacyScheduleJson: c.schedule && typeof c.schedule === "object" ? c.schedule : null,
          legacyAssignmentsJson: Array.isArray(c.assignments) ? c.assignments : null,
          modules,
        });
      });
    }
  }

  // 2. Tasks
  const tasks: ParsedTask[] = [];
  const rawTasks = await parseJsonKey("tasks");
  if (rawTasks !== null) {
    if (!Array.isArray(rawTasks)) {
      invalidRecords.push({
        key: "tasks",
        index: null,
        reason: "Expected an array of tasks.",
        rawPreview: truncateRaw(rawTasks),
      });
    } else {
      rawTasks.forEach((item, index) => {
        if (!item || typeof item !== "object") {
          invalidRecords.push({ key: "tasks", index, reason: "Task entry is not an object.", rawPreview: truncateRaw(item) });
          return;
        }
        const t = item as Record<string, unknown>;
        const clientId = typeof t.id === "string" && t.id.trim() ? t.id.trim() : "";
        const title = typeof t.title === "string" ? t.title.trim() : "";
        const status = typeof t.status === "string" ? t.status : "";
        const priority = typeof t.priority === "string" ? t.priority : "";
        const dueDate = typeof t.dueDate === "string" ? t.dueDate.trim() : "";

        if (!clientId || !title || !VALID_TASK_STATUSES.has(status) || !VALID_TASK_PRIORITIES.has(priority) || !isValidDateString(dueDate)) {
          invalidRecords.push({
            key: "tasks",
            index,
            recordId: clientId || undefined,
            reason: "Task is missing a valid id, title, status, priority, or dueDate (YYYY-MM-DD).",
            rawPreview: truncateRaw(item),
          });
          return;
        }

        tasks.push({
          clientId,
          title,
          description: typeof t.description === "string" ? t.description.trim() : "",
          status,
          priority,
          dueDate,
          oldCourseId: typeof t.courseId === "string" && t.courseId.trim() ? t.courseId.trim() : null,
          durationMinutes:
            typeof t.durationMinutes === "number" && Number.isFinite(t.durationMinutes) && t.durationMinutes > 0
              ? Math.round(t.durationMinutes)
              : null,
          completedAt: status === "Completed" ? parseOptionalDate(t.completedAt) : null,
        });
      });
    }
  }

  // 3. Study Sessions
  const sessions: ParsedSession[] = [];
  const rawSessions = await parseJsonKey("studySessions");
  if (rawSessions !== null) {
    if (!Array.isArray(rawSessions)) {
      invalidRecords.push({
        key: "studySessions",
        index: null,
        reason: "Expected an array of study sessions.",
        rawPreview: truncateRaw(rawSessions),
      });
    } else {
      rawSessions.forEach((item, index) => {
        if (!item || typeof item !== "object") {
          invalidRecords.push({ key: "studySessions", index, reason: "Study session entry is not an object.", rawPreview: truncateRaw(item) });
          return;
        }
        const s = item as Record<string, unknown>;
        const clientId = typeof s.id === "string" && s.id.trim() ? s.id.trim() : "";
        const title = typeof s.title === "string" ? s.title.trim() : "";
        const date = typeof s.date === "string" ? s.date.trim() : "";
        const startTime = typeof s.startTime === "string" ? s.startTime.trim() : "";
        const endTime = typeof s.endTime === "string" ? s.endTime.trim() : "";
        const status = typeof s.status === "string" ? s.status : "";

        if (
          !clientId ||
          !title ||
          !isValidDateString(date) ||
          !isValidTimeString(startTime) ||
          !isValidTimeString(endTime) ||
          timeToMinutes(endTime) <= timeToMinutes(startTime) ||
          !VALID_SESSION_STATUSES.has(status)
        ) {
          invalidRecords.push({
            key: "studySessions",
            index,
            recordId: clientId || undefined,
            reason: "Study session has invalid id, title, date, status, or endTime <= startTime.",
            rawPreview: truncateRaw(item),
          });
          return;
        }

        sessions.push({
          clientId,
          title,
          description: typeof s.description === "string" && s.description.trim() ? s.description.trim() : null,
          oldCourseId: typeof s.courseId === "string" && s.courseId.trim() ? s.courseId.trim() : null,
          oldTaskId: typeof s.taskId === "string" && s.taskId.trim() ? s.taskId.trim() : null,
          date,
          startTime,
          endTime,
          status,
          completedAt: status === "Completed" ? parseOptionalDate(s.completedAt) : null,
        });
      });
    }
  }

  // 4. Availability & Commitments
  let weekly: DayAvailability[] | null = null;
  const commitments: ParsedCommitment[] = [];
  const rawAvail = await parseJsonKey("availability");
  if (rawAvail !== null) {
    if (!rawAvail || typeof rawAvail !== "object" || Array.isArray(rawAvail)) {
      invalidRecords.push({
        key: "availability",
        index: null,
        reason: "Availability payload must be an object.",
        rawPreview: truncateRaw(rawAvail),
      });
    } else {
      const a = rawAvail as Record<string, unknown>;
      if (Array.isArray(a.weekly)) {
        const candidateWeekly: DayAvailability[] = [];
        for (const dItem of a.weekly) {
          if (!dItem || typeof dItem !== "object") continue;
          const d = dItem as Record<string, unknown>;
          if (typeof d.day !== "string" || typeof d.enabled !== "boolean" || !Array.isArray(d.windows)) continue;
          candidateWeekly.push({
            day: d.day as WeekdayKey,
            enabled: d.enabled,
            windows: d.windows
              .filter((w): w is Record<string, unknown> => Boolean(w && typeof w === "object"))
              .map((w, idx) => ({
                id: typeof w.id === "string" ? w.id : `w-${idx}`,
                startTime: typeof w.startTime === "string" ? w.startTime : "",
                endTime: typeof w.endTime === "string" ? w.endTime : "",
              })),
          });
        }
        const dayErrors = validateWeeklyAvailability(candidateWeekly);
        if (Object.keys(dayErrors).length === 0) {
          weekly = candidateWeekly;
        } else {
          invalidRecords.push({
            key: "availability",
            index: null,
            reason: Object.values(dayErrors)[0] ?? "Invalid weekly availability.",
            rawPreview: truncateRaw(a.weekly),
          });
        }
      }

      if (Array.isArray(a.commitments)) {
        a.commitments.forEach((cItem, index) => {
          if (!cItem || typeof cItem !== "object") {
            invalidRecords.push({ key: "availability", index, reason: "Commitment entry is not an object.", rawPreview: truncateRaw(cItem) });
            return;
          }
          const cm = cItem as Record<string, unknown>;
          const clientId = typeof cm.id === "string" && cm.id.trim() ? cm.id.trim() : "";
          const category = typeof cm.category === "string" && VALID_CATEGORIES.has(cm.category) ? (cm.category as CommitmentCategory) : "Other";
          const recurrence = cm.recurrence === "one-time" ? "one-time" : cm.recurrence === "recurring" ? "recurring" : null;
          if (!clientId || !recurrence || typeof cm.title !== "string" || typeof cm.startTime !== "string" || typeof cm.endTime !== "string") {
            invalidRecords.push({
              key: "availability",
              index,
              recordId: clientId || undefined,
              reason: "Commitment missing valid id, title, recurrence, startTime, or endTime.",
              rawPreview: truncateRaw(cItem),
            });
            return;
          }

          const input: CommitmentInput = {
            title: cm.title.trim(),
            category,
            description: typeof cm.description === "string" && cm.description.trim() ? cm.description.trim() : undefined,
            enabled: cm.enabled !== false,
            startTime: cm.startTime.trim(),
            endTime: cm.endTime.trim(),
            recurrence,
            weekdays: Array.isArray(cm.weekdays)
              ? WEEKDAY_ORDER.filter((d) => (cm.weekdays as unknown[]).includes(d))
              : [],
            startDate: typeof cm.startDate === "string" && cm.startDate.trim() ? cm.startDate.trim() : undefined,
            endDate: typeof cm.endDate === "string" && cm.endDate.trim() ? cm.endDate.trim() : undefined,
            specificDate: typeof cm.specificDate === "string" && cm.specificDate.trim() ? cm.specificDate.trim() : undefined,
          };

          // Validate shape/time (overnight allowed; start === end rejected)
          const fieldErrors = validateCommitmentInput(input, []);
          if (Object.keys(fieldErrors).length > 0) {
            invalidRecords.push({
              key: "availability",
              index,
              recordId: clientId,
              reason: Object.values(fieldErrors)[0] ?? "Invalid commitment.",
              rawPreview: truncateRaw(cItem),
            });
            return;
          }

          commitments.push({ clientId, input });
        });
      }
    }
  }

  // 5. Preferences
  let preferences: Omit<PreferencesConfig, "updatedAt"> | null = null;
  const rawPrefs = await parseJsonKey("preferences");
  if (rawPrefs !== null) {
    if (!rawPrefs || typeof rawPrefs !== "object" || Array.isArray(rawPrefs)) {
      invalidRecords.push({ key: "preferences", index: null, reason: "Preferences payload must be an object.", rawPreview: truncateRaw(rawPrefs) });
    } else {
      const candidate = {
        ...(rawPrefs as Record<string, unknown>),
        version: 1,
        updatedAt: new Date().toISOString(),
      } as PreferencesConfig;
      const errs = validatePreferencesConfig(candidate);
      if (Object.keys(errs).length > 0) {
        invalidRecords.push({
          key: "preferences",
          index: null,
          reason: Object.values(errs)[0] ?? "Invalid preferences.",
          rawPreview: truncateRaw(rawPrefs),
        });
      } else {
        const { updatedAt: _u, ...rest } = candidate;
        void _u;
        preferences = rest;
      }
    }
  }

  // 6. Integration Preferences (reject secrets/tokens/unknown keys)
  let integrations: ParsedBundle["integrations"] = null;
  const rawInt = await parseJsonKey("integrations");
  if (rawInt !== null) {
    if (!isValidIntegrationPreferences(rawInt)) {
      invalidRecords.push({
        key: "integrations",
        index: null,
        reason: "Integration preferences contain invalid or forbidden fields.",
        rawPreview: truncateRaw(rawInt),
      });
    } else {
      const normalized = normalizeIntegrationPreferences(rawInt);
      integrations = {
        preferredImportPlatform: normalized.preferredImportPlatform,
        autoDetectPlatformFromUrl: normalized.autoDetectPlatformFromUrl,
        showManualFallbackTips: normalized.showManualFallbackTips,
        dismissedNotices: normalized.dismissedNotices,
      };
    }
  }

  // 7. Assistant Conversations
  const conversations: ParsedConversation[] = [];
  const rawConvs = await parseJsonKey("assistant");
  if (rawConvs !== null) {
    if (!Array.isArray(rawConvs)) {
      invalidRecords.push({
        key: "assistant",
        index: null,
        reason: "Expected an array of assistant conversations.",
        rawPreview: truncateRaw(rawConvs),
      });
    } else {
      rawConvs.forEach((cItem, index) => {
        if (!cItem || typeof cItem !== "object") {
          invalidRecords.push({ key: "assistant", index, reason: "Conversation entry is not an object.", rawPreview: truncateRaw(cItem) });
          return;
        }
        const conv = cItem as Record<string, unknown>;
        const clientId = typeof conv.id === "string" && conv.id.trim() ? conv.id.trim() : "";
        const title = typeof conv.title === "string" && conv.title.trim() ? conv.title.trim() : "New conversation";
        if (!clientId) {
          invalidRecords.push({ key: "assistant", index, reason: "Conversation is missing id.", rawPreview: truncateRaw(cItem) });
          return;
        }

        const messages: ParsedMessage[] = [];
        const rawMsgs = Array.isArray(conv.messages) ? conv.messages : [];
        rawMsgs.forEach((mItem, mIdx) => {
          if (!mItem || typeof mItem !== "object") {
            invalidRecords.push({ key: "assistant", index: mIdx, recordId: clientId, reason: "Message entry is not an object.", rawPreview: truncateRaw(mItem) });
            return;
          }
          const m = mItem as Record<string, unknown>;
          const mId = typeof m.id === "string" && m.id.trim() ? m.id.trim() : `msg-${mIdx}`;
          const role = m.role === "user" ? "user" : m.role === "assistant" ? "assistant" : null;
          const content = typeof m.content === "string" ? m.content : "";
          if (!role || !content.trim()) {
            invalidRecords.push({ key: "assistant", index: mIdx, recordId: mId, reason: "Message missing role or content.", rawPreview: truncateRaw(mItem) });
            return;
          }

          const wasStreaming = m.status === "streaming";
          if (wasStreaming) {
            warnings.push({
              code: "STREAMING_RECOVERED",
              key: "assistant",
              recordId: mId,
              message: `Message "${mId}" was stuck in streaming state and will be imported as interrupted.`,
            });
          }

          messages.push({
            clientId: mId,
            role,
            content: content.trim(),
            status: wasStreaming || m.status === "error" ? "error" : "complete",
            sourceMode: typeof m.sourceMode === "string" ? m.sourceMode : null,
            errorMessage: wasStreaming
              ? "Response was interrupted. Click Retry to try again."
              : typeof m.errorMessage === "string"
                ? m.errorMessage
                : null,
            planCard: m.planCard && typeof m.planCard === "object" ? (m.planCard as AssistantPlanCard) : null,
            actionProposals: Array.isArray(m.actionProposals) ? (m.actionProposals as AssistantActionProposal[]) : null,
            createdAt: parseOptionalDate(m.createdAt),
            wasStreaming,
          });
        });

        conversations.push({ clientId, title, messages });
      });
    }
  }

  return {
    courses,
    tasks,
    sessions,
    weekly,
    commitments,
    preferences,
    integrations,
    conversations,
    invalidRecords,
    warnings,
  };
}

function courseFingerprint(c: {
  title: string;
  platform: string;
  courseUrl: string;
  targetDate: string;
  priority: string;
  status: string;
  description: string;
  category: string;
  instructor: string;
  lessonCount: number;
  completedCount: number;
}): string {
  return stableJson(c);
}

function countRemappableRefs(conversations: ParsedConversation[]): number {
  let count = 0;
  for (const conv of conversations) {
    for (const msg of conv.messages) {
      if (msg.planCard) {
        count += msg.planCard.items.filter((i) => Boolean(i.courseId)).length;
      }
      if (msg.actionProposals) {
        for (const p of msg.actionProposals) {
          if (p.kind === "create_session") {
            if (p.payload.courseId) count += 1;
            if (p.payload.taskId) count += 1;
          } else if (p.kind === "create_task") {
            if (p.payload.courseId) count += 1;
          } else if (p.kind === "reschedule_session") {
            if (p.payload.sessionId) count += 1;
          }
        }
      }
    }
  }
  return count;
}

function buildEntityCounts(bundle: ParsedBundle): ImportEntityCounts {
  let modules = 0;
  let lessons = 0;
  let lessonsWithChapter = 0;
  let lessonsUnknownDuration = 0;
  for (const c of bundle.courses) {
    modules += c.modules.length;
    for (const m of c.modules) {
      lessons += m.lessons.length;
      for (const l of m.lessons) {
        if (l.chapter) lessonsWithChapter += 1;
        if (!l.durationKnown) lessonsUnknownDuration += 1;
      }
    }
  }

  return {
    courses: bundle.courses.length,
    modules,
    lessons,
    lessonsWithChapter,
    lessonsUnknownDuration,
    tasks: bundle.tasks.length,
    studySessions: bundle.sessions.length,
    availabilityDays: bundle.weekly ? bundle.weekly.length : 0,
    availabilityWindows: bundle.weekly
      ? bundle.weekly.reduce((sum, d) => sum + (d.enabled ? d.windows.length : 0), 0)
      : 0,
    commitments: bundle.commitments.length,
    overnightCommitments: bundle.commitments.filter(
      (cm) => timeToMinutes(cm.input.endTime) < timeToMinutes(cm.input.startTime),
    ).length,
    preferencesPresent: bundle.preferences !== null,
    integrationPreferencesPresent: bundle.integrations !== null,
    conversations: bundle.conversations.length,
    messages: bundle.conversations.reduce((sum, cv) => sum + cv.messages.length, 0),
    remappableRefs: countRemappableRefs(bundle.conversations),
  };
}

async function computeIdempotencyKey(
  rawKeys: Record<BackupKeyName, string | null>,
  resolutions: Record<string, ConflictResolutionChoice>,
): Promise<string> {
  const sortedRes = Object.entries(resolutions).sort(([a], [b]) => a.localeCompare(b));
  return computeSha256Hex(stableJson({ rawKeys, resolutions: sortedRes }));
}

function bumpCounter(map: Record<string, number>, key: string): void {
  map[key] = (map[key] ?? 0) + 1;
}

/**
 * Dry-run preview of importing browser data into the signed-in user's account.
 * Writes NOTHING to PostgreSQL.
 */
export async function previewLocalDataImport(
  prisma: PrismaClient,
  userId: string,
  backup: CourseTrackBackupFile,
): Promise<ImportPreviewReport> {
  const bundle = await parseRawBackupKeys(backup.rawKeys, backup.checksums);
  const warnings = [...bundle.warnings];
  const conflicts: ImportConflictItem[] = [];
  const willCreate: Record<string, number> = {};
  const willSkipIdentical: Record<string, number> = {};

  const [
    dbCourses,
    dbTasks,
    dbSessions,
    dbDays,
    dbCommitments,
    dbPref,
    dbIntPref,
    dbConvs,
  ] = await Promise.all([
    prisma.course.findMany({
      where: { userId },
      include: { modules: { include: { lessons: true } } },
    }),
    prisma.task.findMany({ where: { userId } }),
    prisma.studySession.findMany({ where: { userId } }),
    prisma.availabilityDay.findMany({ where: { userId }, include: { windows: true } }),
    prisma.commitment.findMany({ where: { userId } }),
    prisma.userPreference.findUnique({ where: { userId } }),
    prisma.integrationPreference.findUnique({ where: { userId } }),
    prisma.assistantConversation.findMany({ where: { userId }, include: { messages: true } }),
  ]);

  // Shared URL warnings (NEVER skip or merge!)
  const seenUrls = new Map<string, string[]>();
  for (const dc of dbCourses) {
    if (dc.canonicalUrl) {
      seenUrls.set(dc.canonicalUrl, [...(seenUrls.get(dc.canonicalUrl) ?? []), dc.title]);
    }
  }
  for (const lc of bundle.courses) {
    if (lc.canonicalUrl) {
      const prior = seenUrls.get(lc.canonicalUrl) ?? [];
      if (prior.length > 0) {
        warnings.push({
          code: "SHARED_URL",
          key: "courses",
          recordId: lc.clientId,
          message: `"${lc.title}" shares its URL with: ${prior.join(", ")}. It will still be imported as a separate course.`,
        });
      }
      seenUrls.set(lc.canonicalUrl, [...prior, lc.title]);
    }
  }

  // Slug collision warnings
  const usedSlugs = new Set(dbCourses.map((c) => c.slug));
  const dbCourseByClientId = new Map(
    dbCourses.filter((c) => c.clientId).map((c) => [c.clientId!, c]),
  );

  for (const lc of bundle.courses) {
    const existing = dbCourseByClientId.get(lc.clientId);
    if (!existing) {
      if (usedSlugs.has(lc.preferredSlug)) {
        warnings.push({
          code: "SLUG_COLLISION",
          key: "courses",
          recordId: lc.clientId,
          message: `Slug "${lc.preferredSlug}" is already in use; a unique suffix will be assigned.`,
        });
      }
      usedSlugs.add(lc.preferredSlug);
      bumpCounter(willCreate, "courses");
      continue;
    }

    const dbLessons = existing.modules.flatMap((m) => m.lessons);
    const localLessons = lc.modules.flatMap((m) => m.lessons);
    const localFp = courseFingerprint({
      title: lc.title,
      platform: lc.platform,
      courseUrl: lc.courseUrl,
      targetDate: lc.targetDate,
      priority: lc.priority,
      status: lc.status,
      description: lc.description,
      category: lc.category,
      instructor: lc.instructor,
      lessonCount: localLessons.length,
      completedCount: localLessons.filter((l) => l.completed).length,
    });
    const dbFp = courseFingerprint({
      title: existing.title,
      platform: existing.platform,
      courseUrl: existing.courseUrl,
      targetDate: existing.targetDate,
      priority: existing.priority,
      status: existing.status,
      description: existing.description,
      category: existing.category,
      instructor: existing.instructor,
      lessonCount: dbLessons.length,
      completedCount: dbLessons.filter((l) => l.completed).length,
    });
    if (localFp === dbFp) {
      bumpCounter(willSkipIdentical, "courses");
    } else {
      conflicts.push({
        conflictKey: `courses:${lc.clientId}`,
        key: "courses",
        clientId: lc.clientId,
        label: lc.title,
        allowedChoices: ["keep", "overwrite", "copy"],
        existingSummary: `${existing.title} · ${existing.platform} · ${dbLessons.length} lessons · ${existing.status}`,
        incomingSummary: `${lc.title} · ${lc.platform} · ${localLessons.length} lessons · ${lc.status}`,
      });
    }
  }

  // Tasks
  const dbTaskByClientId = new Map(
    dbTasks.filter((t) => t.clientId).map((t) => [t.clientId!, t]),
  );
  for (const lt of bundle.tasks) {
    const existing = dbTaskByClientId.get(lt.clientId);
    if (!existing) {
      bumpCounter(willCreate, "tasks");
      continue;
    }
    const localFp = stableJson({
      title: lt.title,
      description: lt.description,
      status: lt.status,
      priority: lt.priority,
      dueDate: lt.dueDate,
      durationMinutes: lt.durationMinutes,
    });
    const dbFp = stableJson({
      title: existing.title,
      description: existing.description,
      status: existing.status,
      priority: existing.priority,
      dueDate: existing.dueDate,
      durationMinutes: existing.durationMinutes,
    });
    if (localFp === dbFp) {
      bumpCounter(willSkipIdentical, "tasks");
    } else {
      conflicts.push({
        conflictKey: `tasks:${lt.clientId}`,
        key: "tasks",
        clientId: lt.clientId,
        label: lt.title,
        allowedChoices: ["keep", "overwrite", "copy"],
        existingSummary: `${existing.title} · ${existing.status} · ${existing.priority} · due ${existing.dueDate}`,
        incomingSummary: `${lt.title} · ${lt.status} · ${lt.priority} · due ${lt.dueDate}`,
      });
    }
  }

  // Study Sessions
  const dbSessionByClientId = new Map(
    dbSessions.filter((s) => s.clientId).map((s) => [s.clientId!, s]),
  );
  for (const ls of bundle.sessions) {
    const existing = dbSessionByClientId.get(ls.clientId);
    if (!existing) {
      bumpCounter(willCreate, "studySessions");
      continue;
    }
    const localFp = stableJson({
      title: ls.title,
      date: ls.date,
      startTime: ls.startTime,
      endTime: ls.endTime,
      status: ls.status,
      description: ls.description,
    });
    const dbFp = stableJson({
      title: existing.title,
      date: existing.date,
      startTime: existing.startTime,
      endTime: existing.endTime,
      status: existing.status,
      description: existing.description,
    });
    if (localFp === dbFp) {
      bumpCounter(willSkipIdentical, "studySessions");
    } else {
      conflicts.push({
        conflictKey: `studySessions:${ls.clientId}`,
        key: "studySessions",
        clientId: ls.clientId,
        label: ls.title,
        allowedChoices: ["keep", "overwrite", "copy"],
        existingSummary: `${existing.title} · ${existing.date} ${existing.startTime}-${existing.endTime} · ${existing.status}`,
        incomingSummary: `${ls.title} · ${ls.date} ${ls.startTime}-${ls.endTime} · ${ls.status}`,
      });
    }
  }

  // Weekly availability (singleton)
  if (bundle.weekly) {
    if (dbDays.length === 0) {
      bumpCounter(willCreate, "availability");
    } else {
      const dbNorm = WEEKDAY_ORDER.map((day) => {
        const row = dbDays.find((d) => d.day === day);
        return {
          day,
          enabled: row ? row.enabled : false,
          windows: row
            ? sortWindowsChronologically(
                row.windows.map((w) => ({ id: "", startTime: w.startTime, endTime: w.endTime })),
              ).map((w) => ({ startTime: w.startTime, endTime: w.endTime }))
            : [],
        };
      });
      const localNorm = WEEKDAY_ORDER.map((day) => {
        const row = bundle.weekly!.find((d) => d.day === day);
        return {
          day,
          enabled: row ? row.enabled : false,
          windows: row && row.enabled
            ? sortWindowsChronologically(row.windows).map((w) => ({
                startTime: w.startTime,
                endTime: w.endTime,
              }))
            : [],
        };
      });
      if (stableJson(dbNorm) === stableJson(localNorm)) {
        bumpCounter(willSkipIdentical, "availability");
      } else {
        conflicts.push({
          conflictKey: "availability:singleton",
          key: "availability",
          clientId: "singleton",
          label: "Weekly availability schedule",
          allowedChoices: ["keep", "overwrite"],
          existingSummary: `${dbDays.filter((d) => d.enabled).length} enabled day(s) in DB`,
          incomingSummary: `${bundle.weekly.filter((d) => d.enabled).length} enabled day(s) in backup`,
        });
      }
    }
  }

  // Commitments
  const dbCommitByClientId = new Map(
    dbCommitments.filter((c) => c.clientId).map((c) => [c.clientId!, c]),
  );
  for (const lc of bundle.commitments) {
    const existing = dbCommitByClientId.get(lc.clientId);
    if (!existing) {
      bumpCounter(willCreate, "commitments");
      continue;
    }
    const localFp = stableJson({
      title: lc.input.title,
      category: lc.input.category,
      enabled: lc.input.enabled ?? true,
      startTime: lc.input.startTime,
      endTime: lc.input.endTime,
      recurrence: lc.input.recurrence,
      weekdays: lc.input.weekdays,
      startDate: lc.input.startDate ?? null,
      endDate: lc.input.endDate ?? null,
      specificDate: lc.input.specificDate ?? null,
    });
    const dbFp = stableJson({
      title: existing.title,
      category: existing.category,
      enabled: existing.enabled,
      startTime: existing.startTime,
      endTime: existing.endTime,
      recurrence: existing.recurrence,
      weekdays: WEEKDAY_ORDER.filter((d) => existing.weekdays.includes(d)),
      startDate: existing.startDate,
      endDate: existing.endDate,
      specificDate: existing.specificDate,
    });
    if (localFp === dbFp) {
      bumpCounter(willSkipIdentical, "commitments");
    } else {
      conflicts.push({
        conflictKey: `commitments:${lc.clientId}`,
        key: "availability",
        clientId: lc.clientId,
        label: lc.input.title,
        allowedChoices: ["keep", "overwrite", "copy"],
        existingSummary: `${existing.title} · ${existing.startTime}-${existing.endTime}`,
        incomingSummary: `${lc.input.title} · ${lc.input.startTime}-${lc.input.endTime}`,
      });
    }
  }

  // Preferences (singleton)
  if (bundle.preferences) {
    if (!dbPref) {
      bumpCounter(willCreate, "preferences");
    } else {
      const localFp = stableJson({
        displayName: bundle.preferences.displayName,
        timeZone: bundle.preferences.timeZone,
        dateFormat: bundle.preferences.dateFormat,
        weekStartDay: bundle.preferences.weekStartDay,
        dailyTargetMinutes: bundle.preferences.dailyTargetMinutes,
        weeklyTargetMinutes: bundle.preferences.weeklyTargetMinutes,
        density: bundle.preferences.density,
        defaultCoursePriority: bundle.preferences.defaultCoursePriority,
        notifications: bundle.preferences.notifications,
      });
      const dbFp = stableJson({
        displayName: dbPref.displayName,
        timeZone: dbPref.timeZone,
        dateFormat: dbPref.dateFormat,
        weekStartDay: dbPref.weekStartDay,
        dailyTargetMinutes: dbPref.dailyTargetMinutes,
        weeklyTargetMinutes: dbPref.weeklyTargetMinutes,
        density: dbPref.density,
        defaultCoursePriority: dbPref.defaultCoursePriority,
        notifications: dbPref.notifications,
      });
      if (localFp === dbFp) {
        bumpCounter(willSkipIdentical, "preferences");
      } else {
        conflicts.push({
          conflictKey: "preferences:singleton",
          key: "preferences",
          clientId: "singleton",
          label: "User Preferences",
          allowedChoices: ["keep", "overwrite"],
          existingSummary: `${dbPref.displayName} · ${dbPref.dateFormat} · ${dbPref.density}`,
          incomingSummary: `${bundle.preferences.displayName} · ${bundle.preferences.dateFormat} · ${bundle.preferences.density}`,
        });
      }
    }
  }

  // Integration Preferences (singleton)
  if (bundle.integrations) {
    if (!dbIntPref) {
      bumpCounter(willCreate, "integrations");
    } else {
      const localFp = stableJson(bundle.integrations);
      const dbFp = stableJson({
        preferredImportPlatform: dbIntPref.preferredImportPlatform,
        autoDetectPlatformFromUrl: dbIntPref.autoDetectPlatformFromUrl,
        showManualFallbackTips: dbIntPref.showManualFallbackTips,
        dismissedNotices: dbIntPref.dismissedNotices,
      });
      if (localFp === dbFp) {
        bumpCounter(willSkipIdentical, "integrations");
      } else {
        conflicts.push({
          conflictKey: "integrations:singleton",
          key: "integrations",
          clientId: "singleton",
          label: "Integration Preferences",
          allowedChoices: ["keep", "overwrite"],
          existingSummary: `Preferred: ${dbIntPref.preferredImportPlatform}`,
          incomingSummary: `Preferred: ${bundle.integrations.preferredImportPlatform}`,
        });
      }
    }
  }

  // Conversations
  const dbConvByClientId = new Map(
    dbConvs.filter((c) => c.clientId).map((c) => [c.clientId!, c]),
  );
  for (const cv of bundle.conversations) {
    const existing = dbConvByClientId.get(cv.clientId);
    if (!existing) {
      bumpCounter(willCreate, "conversations");
      continue;
    }
    if (
      existing.title === cv.title &&
      existing.messages.length === cv.messages.length
    ) {
      bumpCounter(willSkipIdentical, "conversations");
    } else {
      conflicts.push({
        conflictKey: `assistant:${cv.clientId}`,
        key: "assistant",
        clientId: cv.clientId,
        label: cv.title,
        allowedChoices: ["keep", "overwrite", "copy"],
        existingSummary: `${existing.title} · ${existing.messages.length} msg(s)`,
        incomingSummary: `${cv.title} · ${cv.messages.length} msg(s)`,
      });
    }
  }

  const idempotencyKey = await computeIdempotencyKey(backup.rawKeys, {});

  return {
    idempotencyKey,
    counts: buildEntityCounts(bundle),
    warnings,
    invalidRecords: bundle.invalidRecords,
    conflicts,
    willCreate,
    willSkipIdentical,
  };
}

function makeUniqueCopyClientId(base: string, existingSet: Set<string>): string {
  let idx = 2;
  let candidate = `${base}-copy-${idx}`;
  while (existingSet.has(candidate)) {
    idx += 1;
    candidate = `${base}-copy-${idx}`;
  }
  existingSet.add(candidate);
  return candidate;
}

/**
 * Executes an atomic, idempotent browser-data import inside one Prisma
 * transaction (explicit timeout 60s, maxWait 10s). Never modifies browser data.
 */
export async function commitLocalDataImport(
  prisma: PrismaClient,
  userId: string,
  backup: CourseTrackBackupFile,
  conflictResolutions: Record<string, ConflictResolutionChoice> = {},
  clientIdempotencyKey?: string,
): Promise<ImportCommitSummary> {
  const bundle = await parseRawBackupKeys(backup.rawKeys, backup.checksums);
  const idempotencyKey =
    clientIdempotencyKey?.trim() ||
    (await computeIdempotencyKey(backup.rawKeys, conflictResolutions));

  // Verify unresolved conflicts BEFORE opening heavy writes
  const preview = await previewLocalDataImport(prisma, userId, backup);
  for (const conflict of preview.conflicts) {
    const choice = conflictResolutions[conflict.conflictKey];
    if (!choice || !conflict.allowedChoices.includes(choice)) {
      throw new ApiServiceError(
        409,
        "UNRESOLVED_CONFLICTS",
        `Choose how to handle conflict "${conflict.label}" (${conflict.conflictKey}) before importing.`,
        { details: { unresolvedConflictKey: conflict.conflictKey } },
      );
    }
  }

  return prisma.$transaction(async (tx) => {
    const existingRun = await tx.dataImportRun.findUnique({
      where: { userId_idempotencyKey: { userId, idempotencyKey } },
    });
    if (existingRun && existingRun.status === "completed") {
      const priorSummary = existingRun.summaryJson as unknown as ImportCommitSummary;
      return { ...priorSummary, alreadyImported: true };
    }

    const created: Record<string, number> = {};
    const updated: Record<string, number> = {};
    const copied: Record<string, number> = {};
    const skippedIdentical: Record<string, number> = {};
    const keptExisting: Record<string, number> = {};
    const warnings: ImportWarning[] = [...preview.warnings];
    let remappedRefs = 0;

    // Entity ID maps for relationship & assistant proposal remapping
    const courseIdMap = new Map<string, string>();
    const taskIdMap = new Map<string, string>();
    const sessionIdMap = new Map<string, string>();

    const dbCourses = await tx.course.findMany({
      where: { userId },
      include: { modules: { include: { lessons: true } } },
    });
    const usedSlugs = new Set(dbCourses.map((c) => c.slug));
    const usedCourseClientIds = new Set(
      dbCourses.filter((c) => c.clientId).map((c) => c.clientId!),
    );
    const dbCourseByClientId = new Map(
      dbCourses.filter((c) => c.clientId).map((c) => [c.clientId!, c]),
    );

    // Enforce per-user stored-record limits before mutating any rows.
    const limits = getAccountLimits();
    const projectedCourses =
      dbCourses.length +
      bundle.courses.filter((lc) => {
        const existing = dbCourseByClientId.get(lc.clientId);
        return !existing || conflictResolutions[`courses:${lc.clientId}`] === "copy";
      }).length;
    if (projectedCourses > limits.maxCoursesPerUser) {
      throw new ApiServiceError(
        403,
        "LIMIT_REACHED",
        `This import would exceed the limit of ${limits.maxCoursesPerUser} courses per account (projected: ${projectedCourses}). Nothing was imported.`,
      );
    }
    for (const lc of bundle.courses) {
      if (lc.modules.length > limits.maxModulesPerCourse) {
        throw new ApiServiceError(
          403,
          "LIMIT_REACHED",
          `Course "${lc.title}" has ${lc.modules.length} modules, exceeding the limit of ${limits.maxModulesPerCourse} per course. Nothing was imported.`,
        );
      }
      const lessonTotal = lc.modules.reduce((sum, m) => sum + m.lessons.length, 0);
      if (lessonTotal > limits.maxLessonsPerCourse) {
        throw new ApiServiceError(
          403,
          "LIMIT_REACHED",
          `Course "${lc.title}" has ${lessonTotal} lessons, exceeding the limit of ${limits.maxLessonsPerCourse} per course. Nothing was imported.`,
        );
      }
    }

    const [existingTaskRows, existingSessionRows, existingCommitmentRows] =
      await Promise.all([
        tx.task.findMany({ where: { userId }, select: { clientId: true } }),
        tx.studySession.findMany({ where: { userId }, select: { clientId: true } }),
        tx.commitment.findMany({ where: { userId }, select: { clientId: true } }),
      ]);
    const taskClientIds = new Set(
      existingTaskRows.filter((t) => t.clientId).map((t) => t.clientId!),
    );
    const projectedTasks =
      existingTaskRows.length +
      bundle.tasks.filter(
        (lt) =>
          !taskClientIds.has(lt.clientId) ||
          conflictResolutions[`tasks:${lt.clientId}`] === "copy",
      ).length;
    if (projectedTasks > limits.maxTasksPerUser) {
      throw new ApiServiceError(
        403,
        "LIMIT_REACHED",
        `This import would exceed the limit of ${limits.maxTasksPerUser} tasks per account (projected: ${projectedTasks}). Nothing was imported.`,
      );
    }

    const sessionClientIds = new Set(
      existingSessionRows.filter((s) => s.clientId).map((s) => s.clientId!),
    );
    const projectedSessions =
      existingSessionRows.length +
      bundle.sessions.filter(
        (ls) =>
          !sessionClientIds.has(ls.clientId) ||
          conflictResolutions[`studySessions:${ls.clientId}`] === "copy",
      ).length;
    if (projectedSessions > limits.maxStudySessionsPerUser) {
      throw new ApiServiceError(
        403,
        "LIMIT_REACHED",
        `This import would exceed the limit of ${limits.maxStudySessionsPerUser} study sessions per account (projected: ${projectedSessions}). Nothing was imported.`,
      );
    }

    const commitmentClientIds = new Set(
      existingCommitmentRows.filter((c) => c.clientId).map((c) => c.clientId!),
    );
    const projectedCommitments =
      existingCommitmentRows.length +
      bundle.commitments.filter(
        (lc) =>
          !commitmentClientIds.has(lc.clientId) ||
          conflictResolutions[`commitments:${lc.clientId}`] === "copy",
      ).length;
    if (projectedCommitments > limits.maxCommitmentsPerUser) {
      throw new ApiServiceError(
        403,
        "LIMIT_REACHED",
        `This import would exceed the limit of ${limits.maxCommitmentsPerUser} commitments per account (projected: ${projectedCommitments}). Nothing was imported.`,
      );
    }

    const createCourseTree = async (
      lc: ParsedCourse,
      assignedClientId: string,
    ): Promise<string> => {
      const slug = generateCourseSlug(lc.preferredSlug, Array.from(usedSlugs));
      usedSlugs.add(slug);
      const row = await tx.course.create({
        data: {
          userId,
          slug,
          clientId: assignedClientId,
          title: lc.title,
          shortTitle: lc.shortTitle,
          description: lc.description,
          category: lc.category,
          platform: lc.platform,
          courseUrl: lc.courseUrl,
          canonicalUrl: lc.canonicalUrl,
          thumbnail: lc.thumbnail,
          instructor: lc.instructor,
          totalDuration: lc.totalDuration,
          completedDuration: lc.completedDuration,
          progress: lc.progress,
          status: lc.status,
          priority: lc.priority,
          isUrgent: lc.isUrgent,
          targetDate: lc.targetDate,
          icon: lc.icon,
          legacyScheduleJson: (lc.legacyScheduleJson ?? undefined) as Prisma.InputJsonValue | undefined,
          legacyAssignmentsJson: (lc.legacyAssignmentsJson ?? undefined) as Prisma.InputJsonValue | undefined,
          modules: {
            create: lc.modules.map((m) => ({
              userId,
              clientId: m.clientId,
              title: m.title,
              order: m.order,
              defaultOpen: m.defaultOpen,
              lessons: {
                create: m.lessons.map((l) => ({
                  userId,
                  clientId: l.clientId,
                  title: l.title,
                  chapter: l.chapter,
                  order: l.order,
                  duration: l.duration,
                  durationKnown: l.durationKnown,
                  externalId: l.externalId,
                  sourceUrl: l.sourceUrl,
                  type: l.type,
                  statusLabel: l.statusLabel,
                  completed: l.completed,
                  completedAt: l.completedAt,
                })),
              },
            })),
          },
        },
        select: { id: true },
      });
      return row.id;
    };

    // 1. Courses -> Modules -> Lessons
    for (const lc of bundle.courses) {
      const existing = dbCourseByClientId.get(lc.clientId);
      const choice = conflictResolutions[`courses:${lc.clientId}`];

      if (!existing) {
        const newId = await createCourseTree(lc, lc.clientId);
        courseIdMap.set(lc.clientId, newId);
        bumpCounter(created, "courses");
        continue;
      }

      if (choice === "overwrite") {
        await tx.courseModule.deleteMany({
          where: { courseId: existing.id, userId },
        });
        await tx.course.update({
          where: { id: existing.id },
          data: {
            title: lc.title,
            shortTitle: lc.shortTitle,
            description: lc.description,
            category: lc.category,
            platform: lc.platform,
            courseUrl: lc.courseUrl,
            canonicalUrl: lc.canonicalUrl,
            thumbnail: lc.thumbnail,
            instructor: lc.instructor,
            totalDuration: lc.totalDuration,
            completedDuration: lc.completedDuration,
            progress: lc.progress,
            status: lc.status,
            priority: lc.priority,
            isUrgent: lc.isUrgent,
            targetDate: lc.targetDate,
            icon: lc.icon,
            legacyScheduleJson: (lc.legacyScheduleJson ?? undefined) as Prisma.InputJsonValue | undefined,
            legacyAssignmentsJson: (lc.legacyAssignmentsJson ?? undefined) as Prisma.InputJsonValue | undefined,
            modules: {
              create: lc.modules.map((m) => ({
                userId,
                clientId: m.clientId,
                title: m.title,
                order: m.order,
                defaultOpen: m.defaultOpen,
                lessons: {
                  create: m.lessons.map((l) => ({
                    userId,
                    clientId: l.clientId,
                    title: l.title,
                    chapter: l.chapter,
                    order: l.order,
                    duration: l.duration,
                    durationKnown: l.durationKnown,
                    externalId: l.externalId,
                    sourceUrl: l.sourceUrl,
                    type: l.type,
                    statusLabel: l.statusLabel,
                    completed: l.completed,
                    completedAt: l.completedAt,
                  })),
                },
              })),
            },
          },
        });
        courseIdMap.set(lc.clientId, existing.id);
        bumpCounter(updated, "courses");
      } else if (choice === "copy") {
        const copyClientId = makeUniqueCopyClientId(lc.clientId, usedCourseClientIds);
        const newId = await createCourseTree(lc, copyClientId);
        courseIdMap.set(lc.clientId, newId);
        bumpCounter(copied, "courses");
      } else {
        courseIdMap.set(lc.clientId, existing.id);
        bumpCounter(choice === "keep" ? keptExisting : skippedIdentical, "courses");
      }
    }

    // 2. Tasks
    const dbTasks = await tx.task.findMany({ where: { userId } });
    const usedTaskClientIds = new Set(dbTasks.filter((t) => t.clientId).map((t) => t.clientId!));
    const dbTaskByClientId = new Map(dbTasks.filter((t) => t.clientId).map((t) => [t.clientId!, t]));

    for (const lt of bundle.tasks) {
      let resolvedCourseId: string | null = null;
      if (lt.oldCourseId) {
        resolvedCourseId = courseIdMap.get(lt.oldCourseId) ?? null;
        if (resolvedCourseId) {
          remappedRefs += 1;
        } else {
          warnings.push({
            code: "ORPHAN_REFERENCE",
            key: "tasks",
            recordId: lt.clientId,
            message: `Task "${lt.title}" referenced missing course "${lt.oldCourseId}"; imported unlinked.`,
          });
        }
      }

      const existing = dbTaskByClientId.get(lt.clientId);
      const choice = conflictResolutions[`tasks:${lt.clientId}`];
      if (!existing) {
        const createdTask = await tx.task.create({
          data: {
            userId,
            clientId: lt.clientId,
            title: lt.title,
            description: lt.description,
            status: lt.status,
            priority: lt.priority,
            dueDate: lt.dueDate,
            courseId: resolvedCourseId,
            durationMinutes: lt.durationMinutes,
            completedAt: lt.completedAt,
          },
          select: { id: true },
        });
        taskIdMap.set(lt.clientId, createdTask.id);
        bumpCounter(created, "tasks");
      } else if (choice === "overwrite") {
        await tx.task.update({
          where: { id: existing.id },
          data: {
            title: lt.title,
            description: lt.description,
            status: lt.status,
            priority: lt.priority,
            dueDate: lt.dueDate,
            courseId: resolvedCourseId,
            durationMinutes: lt.durationMinutes,
            completedAt: lt.completedAt,
          },
        });
        taskIdMap.set(lt.clientId, existing.id);
        bumpCounter(updated, "tasks");
      } else if (choice === "copy") {
        const copyId = makeUniqueCopyClientId(lt.clientId, usedTaskClientIds);
        const copiedTask = await tx.task.create({
          data: {
            userId,
            clientId: copyId,
            title: lt.title,
            description: lt.description,
            status: lt.status,
            priority: lt.priority,
            dueDate: lt.dueDate,
            courseId: resolvedCourseId,
            durationMinutes: lt.durationMinutes,
            completedAt: lt.completedAt,
          },
          select: { id: true },
        });
        taskIdMap.set(lt.clientId, copiedTask.id);
        bumpCounter(copied, "tasks");
      } else {
        taskIdMap.set(lt.clientId, existing.id);
        bumpCounter(choice === "keep" ? keptExisting : skippedIdentical, "tasks");
      }
    }

    // 3. Study Sessions
    const dbSessions = await tx.studySession.findMany({ where: { userId } });
    const usedSessionClientIds = new Set(dbSessions.filter((s) => s.clientId).map((s) => s.clientId!));
    const dbSessionByClientId = new Map(dbSessions.filter((s) => s.clientId).map((s) => [s.clientId!, s]));

    for (const ls of bundle.sessions) {
      let resolvedCourseId: string | null = null;
      if (ls.oldCourseId) {
        resolvedCourseId = courseIdMap.get(ls.oldCourseId) ?? null;
        if (resolvedCourseId) remappedRefs += 1;
        else {
          warnings.push({
            code: "ORPHAN_REFERENCE",
            key: "studySessions",
            recordId: ls.clientId,
            message: `Session "${ls.title}" referenced missing course "${ls.oldCourseId}"; imported unlinked.`,
          });
        }
      }
      let resolvedTaskId: string | null = null;
      if (ls.oldTaskId) {
        resolvedTaskId = taskIdMap.get(ls.oldTaskId) ?? null;
        if (resolvedTaskId) remappedRefs += 1;
        else {
          warnings.push({
            code: "ORPHAN_REFERENCE",
            key: "studySessions",
            recordId: ls.clientId,
            message: `Session "${ls.title}" referenced missing task "${ls.oldTaskId}"; imported unlinked.`,
          });
        }
      }

      const existing = dbSessionByClientId.get(ls.clientId);
      const choice = conflictResolutions[`studySessions:${ls.clientId}`];
      if (!existing) {
        const createdSess = await tx.studySession.create({
          data: {
            userId,
            clientId: ls.clientId,
            title: ls.title,
            description: ls.description,
            courseId: resolvedCourseId,
            taskId: resolvedTaskId,
            date: ls.date,
            startTime: ls.startTime,
            endTime: ls.endTime,
            status: ls.status,
            completedAt: ls.completedAt,
          },
          select: { id: true },
        });
        sessionIdMap.set(ls.clientId, createdSess.id);
        bumpCounter(created, "studySessions");
      } else if (choice === "overwrite") {
        await tx.studySession.update({
          where: { id: existing.id },
          data: {
            title: ls.title,
            description: ls.description,
            courseId: resolvedCourseId,
            taskId: resolvedTaskId,
            date: ls.date,
            startTime: ls.startTime,
            endTime: ls.endTime,
            status: ls.status,
            completedAt: ls.completedAt,
          },
        });
        sessionIdMap.set(ls.clientId, existing.id);
        bumpCounter(updated, "studySessions");
      } else if (choice === "copy") {
        const copyId = makeUniqueCopyClientId(ls.clientId, usedSessionClientIds);
        const copiedSess = await tx.studySession.create({
          data: {
            userId,
            clientId: copyId,
            title: ls.title,
            description: ls.description,
            courseId: resolvedCourseId,
            taskId: resolvedTaskId,
            date: ls.date,
            startTime: ls.startTime,
            endTime: ls.endTime,
            status: ls.status,
            completedAt: ls.completedAt,
          },
          select: { id: true },
        });
        sessionIdMap.set(ls.clientId, copiedSess.id);
        bumpCounter(copied, "studySessions");
      } else {
        sessionIdMap.set(ls.clientId, existing.id);
        bumpCounter(choice === "keep" ? keptExisting : skippedIdentical, "studySessions");
      }
    }

    // 4. Weekly Availability
    if (bundle.weekly) {
      const dbDayCount = await tx.availabilityDay.count({ where: { userId } });
      const choice = conflictResolutions["availability:singleton"];
      if (dbDayCount === 0 || choice === "overwrite") {
        for (const dayKey of WEEKDAY_ORDER) {
          const entry = bundle.weekly.find((d) => d.day === dayKey)!;
          const dayRow = await tx.availabilityDay.upsert({
            where: { userId_day: { userId, day: dayKey } },
            update: { enabled: entry.enabled },
            create: { userId, day: dayKey, enabled: entry.enabled },
          });
          await tx.availabilityWindow.deleteMany({
            where: { availabilityDayId: dayRow.id, userId },
          });
          if (entry.enabled && entry.windows.length > 0) {
            await tx.availabilityWindow.createMany({
              data: sortWindowsChronologically(entry.windows).map((w) => ({
                availabilityDayId: dayRow.id,
                userId,
                startTime: w.startTime,
                endTime: w.endTime,
              })),
            });
          }
        }
        bumpCounter(dbDayCount === 0 ? created : updated, "availability");
      } else {
        bumpCounter(choice === "keep" ? keptExisting : skippedIdentical, "availability");
      }
    }

    // 5. Commitments (overnight preserved)
    const dbCommits = await tx.commitment.findMany({ where: { userId } });
    const usedCommitIds = new Set(dbCommits.filter((c) => c.clientId).map((c) => c.clientId!));
    const dbCommitByClientId = new Map(dbCommits.filter((c) => c.clientId).map((c) => [c.clientId!, c]));
    for (const lc of bundle.commitments) {
      const existing = dbCommitByClientId.get(lc.clientId);
      const choice = conflictResolutions[`commitments:${lc.clientId}`];
      const dataPayload = {
        title: lc.input.title,
        category: lc.input.category,
        description: lc.input.description ?? null,
        enabled: lc.input.enabled ?? true,
        startTime: lc.input.startTime,
        endTime: lc.input.endTime,
        recurrence: lc.input.recurrence,
        weekdays: lc.input.recurrence === "recurring" ? lc.input.weekdays : [],
        startDate: lc.input.recurrence === "recurring" ? (lc.input.startDate ?? null) : null,
        endDate: lc.input.recurrence === "recurring" ? (lc.input.endDate ?? null) : null,
        specificDate: lc.input.recurrence === "one-time" ? (lc.input.specificDate ?? null) : null,
      };
      if (!existing) {
        await tx.commitment.create({ data: { userId, clientId: lc.clientId, ...dataPayload } });
        bumpCounter(created, "commitments");
      } else if (choice === "overwrite") {
        await tx.commitment.update({ where: { id: existing.id }, data: dataPayload });
        bumpCounter(updated, "commitments");
      } else if (choice === "copy") {
        const copyId = makeUniqueCopyClientId(lc.clientId, usedCommitIds);
        await tx.commitment.create({ data: { userId, clientId: copyId, ...dataPayload } });
        bumpCounter(copied, "commitments");
      } else {
        bumpCounter(choice === "keep" ? keptExisting : skippedIdentical, "commitments");
      }
    }

    // 6. Preferences
    if (bundle.preferences) {
      const dbPref = await tx.userPreference.findUnique({ where: { userId } });
      const choice = conflictResolutions["preferences:singleton"];
      if (!dbPref || choice === "overwrite") {
        await tx.userPreference.upsert({
          where: { userId },
          update: {
            displayName: bundle.preferences.displayName,
            timeZone: bundle.preferences.timeZone,
            dateFormat: bundle.preferences.dateFormat,
            weekStartDay: bundle.preferences.weekStartDay,
            dailyTargetMinutes: bundle.preferences.dailyTargetMinutes,
            weeklyTargetMinutes: bundle.preferences.weeklyTargetMinutes,
            preferredStudyDays: bundle.preferences.preferredStudyDays,
            minSessionMinutes: bundle.preferences.minSessionMinutes,
            preferredSessionMinutes: bundle.preferences.preferredSessionMinutes,
            maxSessionMinutes: bundle.preferences.maxSessionMinutes,
            shortBreakMinutes: bundle.preferences.shortBreakMinutes,
            longBreakMinutes: bundle.preferences.longBreakMinutes,
            longBreakFrequency: bundle.preferences.longBreakFrequency,
            preferredStartTime: bundle.preferences.preferredStartTime,
            preferredEndTime: bundle.preferences.preferredEndTime,
            studyTimePreference: bundle.preferences.studyTimePreference,
            focusPreference: bundle.preferences.focusPreference,
            schedulingStrategy: bundle.preferences.schedulingStrategy,
            allowMultipleSessionsPerDay: bundle.preferences.allowMultipleSessionsPerDay,
            allowWeekendStudy: bundle.preferences.allowWeekendStudy,
            defaultCoursePriority: bundle.preferences.defaultCoursePriority,
            notifications: bundle.preferences.notifications,
            theme: "light",
            density: bundle.preferences.density,
          },
          create: {
            userId,
            displayName: bundle.preferences.displayName,
            timeZone: bundle.preferences.timeZone,
            dateFormat: bundle.preferences.dateFormat,
            weekStartDay: bundle.preferences.weekStartDay,
            dailyTargetMinutes: bundle.preferences.dailyTargetMinutes,
            weeklyTargetMinutes: bundle.preferences.weeklyTargetMinutes,
            preferredStudyDays: bundle.preferences.preferredStudyDays,
            minSessionMinutes: bundle.preferences.minSessionMinutes,
            preferredSessionMinutes: bundle.preferences.preferredSessionMinutes,
            maxSessionMinutes: bundle.preferences.maxSessionMinutes,
            shortBreakMinutes: bundle.preferences.shortBreakMinutes,
            longBreakMinutes: bundle.preferences.longBreakMinutes,
            longBreakFrequency: bundle.preferences.longBreakFrequency,
            preferredStartTime: bundle.preferences.preferredStartTime,
            preferredEndTime: bundle.preferences.preferredEndTime,
            studyTimePreference: bundle.preferences.studyTimePreference,
            focusPreference: bundle.preferences.focusPreference,
            schedulingStrategy: bundle.preferences.schedulingStrategy,
            allowMultipleSessionsPerDay: bundle.preferences.allowMultipleSessionsPerDay,
            allowWeekendStudy: bundle.preferences.allowWeekendStudy,
            defaultCoursePriority: bundle.preferences.defaultCoursePriority,
            notifications: bundle.preferences.notifications,
            theme: "light",
            density: bundle.preferences.density,
          },
        });
        bumpCounter(!dbPref ? created : updated, "preferences");
      } else {
        bumpCounter(choice === "keep" ? keptExisting : skippedIdentical, "preferences");
      }
    }

    // 7. Integration Preferences
    if (bundle.integrations) {
      const dbInt = await tx.integrationPreference.findUnique({ where: { userId } });
      const choice = conflictResolutions["integrations:singleton"];
      if (!dbInt || choice === "overwrite") {
        await tx.integrationPreference.upsert({
          where: { userId },
          update: bundle.integrations,
          create: { userId, ...bundle.integrations },
        });
        bumpCounter(!dbInt ? created : updated, "integrations");
      } else {
        bumpCounter(choice === "keep" ? keptExisting : skippedIdentical, "integrations");
      }
    }

    // 8. Assistant Conversations & Messages (remap IDs inside proposals & plan cards!)
    const remapPlanCard = (card: AssistantPlanCard | null): AssistantPlanCard | null => {
      if (!card) return null;
      return {
        ...card,
        items: card.items.map((item) => {
          if (!item.courseId) return item;
          const mapped = courseIdMap.get(item.courseId);
          if (mapped) {
            remappedRefs += 1;
            return { ...item, courseId: mapped };
          }
          const copy = { ...item };
          delete copy.courseId;
          return copy;
        }),
      };
    };

    const remapProposals = (
      proposals: AssistantActionProposal[] | null,
    ): AssistantActionProposal[] | null => {
      if (!proposals) return null;
      return proposals.map((prop) => {
        if (prop.kind === "create_session") {
          const nextPayload = { ...prop.payload };
          if (nextPayload.courseId) {
            const mapped = courseIdMap.get(nextPayload.courseId);
            if (mapped) {
              nextPayload.courseId = mapped;
              remappedRefs += 1;
            } else {
              delete nextPayload.courseId;
            }
          }
          if (nextPayload.taskId) {
            const mapped = taskIdMap.get(nextPayload.taskId);
            if (mapped) {
              nextPayload.taskId = mapped;
              remappedRefs += 1;
            } else {
              delete nextPayload.taskId;
            }
          }
          return { ...prop, payload: nextPayload };
        }
        if (prop.kind === "create_task") {
          const nextPayload = { ...prop.payload };
          if (nextPayload.courseId) {
            const mapped = courseIdMap.get(nextPayload.courseId);
            if (mapped) {
              nextPayload.courseId = mapped;
              remappedRefs += 1;
            } else {
              delete nextPayload.courseId;
            }
          }
          return { ...prop, payload: nextPayload };
        }
        // reschedule_session
        const mappedSession = sessionIdMap.get(prop.payload.sessionId);
        if (mappedSession) {
          remappedRefs += 1;
          return {
            ...prop,
            payload: { ...prop.payload, sessionId: mappedSession },
          };
        }
        warnings.push({
          code: "ORPHAN_REFERENCE",
          key: "assistant",
          recordId: prop.id,
          message: `Reschedule proposal "${prop.payload.sessionTitle}" referenced missing session "${prop.payload.sessionId}".`,
        });
        return prop;
      });
    };

    const dbConvs = await tx.assistantConversation.findMany({ where: { userId } });
    const usedConvClientIds = new Set(dbConvs.filter((c) => c.clientId).map((c) => c.clientId!));
    const dbConvByClientId = new Map(dbConvs.filter((c) => c.clientId).map((c) => [c.clientId!, c]));

    const writeConvMessages = async (convId: string, messages: ParsedMessage[]) => {
      for (const m of messages) {
        const mappedCard = remapPlanCard(m.planCard);
        const mappedProps = remapProposals(m.actionProposals);
        await tx.assistantMessage.create({
          data: {
            conversationId: convId,
            userId,
            clientId: m.clientId,
            role: m.role,
            content: m.content,
            status: m.status,
            sourceMode: m.sourceMode,
            errorMessage: m.errorMessage,
            planCardJson: mappedCard
              ? (mappedCard as unknown as Prisma.InputJsonValue)
              : undefined,
            actionProposalsJson: mappedProps
              ? (mappedProps as unknown as Prisma.InputJsonValue)
              : undefined,
            ...(m.createdAt ? { createdAt: m.createdAt } : {}),
          },
        });
      }
    };

    for (const cv of bundle.conversations) {
      const existing = dbConvByClientId.get(cv.clientId);
      const choice = conflictResolutions[`assistant:${cv.clientId}`];
      if (!existing) {
        const createdConv = await tx.assistantConversation.create({
          data: { userId, clientId: cv.clientId, title: cv.title },
          select: { id: true },
        });
        await writeConvMessages(createdConv.id, cv.messages);
        bumpCounter(created, "conversations");
      } else if (choice === "overwrite") {
        await tx.assistantMessage.deleteMany({
          where: { conversationId: existing.id, userId },
        });
        await tx.assistantConversation.update({
          where: { id: existing.id },
          data: { title: cv.title },
        });
        await writeConvMessages(existing.id, cv.messages);
        bumpCounter(updated, "conversations");
      } else if (choice === "copy") {
        const copyId = makeUniqueCopyClientId(cv.clientId, usedConvClientIds);
        const copiedConv = await tx.assistantConversation.create({
          data: { userId, clientId: copyId, title: cv.title },
          select: { id: true },
        });
        await writeConvMessages(copiedConv.id, cv.messages);
        bumpCounter(copied, "conversations");
      } else {
        bumpCounter(choice === "keep" ? keptExisting : skippedIdentical, "conversations");
      }
    }

    const summary: ImportCommitSummary = {
      idempotencyKey,
      alreadyImported: false,
      created,
      updated,
      copied,
      skippedIdentical,
      keptExisting,
      remappedRefs,
      invalidCount: bundle.invalidRecords.length,
      warnings,
      invalidRecords: bundle.invalidRecords,
    };

    await tx.dataImportRun.upsert({
      where: { userId_idempotencyKey: { userId, idempotencyKey } },
      update: {
        status: "completed",
        summaryJson: summary as unknown as Prisma.InputJsonValue,
        completedAt: new Date(),
      },
      create: {
        userId,
        idempotencyKey,
        status: "completed",
        summaryJson: summary as unknown as Prisma.InputJsonValue,
        completedAt: new Date(),
      },
    });

    return summary;
  }, IMPORT_TX_OPTIONS);
}

/**
 * Exports all seven domains of the signed-in user's PostgreSQL data as a
 * versioned CourseTrackBackupFile JSON for verification and rollback safety.
 */
export async function exportUserWorkspaceFromDb(
  prisma: PrismaClient,
  userId: string,
): Promise<CourseTrackBackupFile> {
  const [
    courses,
    tasks,
    sessions,
    days,
    commitments,
    pref,
    intPref,
    conversations,
  ] = await Promise.all([
    prisma.course.findMany({
      where: { userId },
      include: {
        modules: {
          orderBy: { order: "asc" },
          include: { lessons: { orderBy: { order: "asc" } } },
        },
      },
      orderBy: { createdAt: "asc" },
    }),
    prisma.task.findMany({ where: { userId }, orderBy: { createdAt: "asc" } }),
    prisma.studySession.findMany({ where: { userId }, orderBy: [{ date: "asc" }, { startTime: "asc" }] }),
    prisma.availabilityDay.findMany({ where: { userId }, include: { windows: true } }),
    prisma.commitment.findMany({ where: { userId }, orderBy: { createdAt: "asc" } }),
    prisma.userPreference.findUnique({ where: { userId } }),
    prisma.integrationPreference.findUnique({ where: { userId } }),
    prisma.assistantConversation.findMany({
      where: { userId },
      include: { messages: { orderBy: { createdAt: "asc" } } },
      orderBy: { updatedAt: "desc" },
    }),
  ]);

  const rawMap: Record<BackupKeyName, string | null> = {
    courses: JSON.stringify(
      courses.map((c) => ({
        id: c.id,
        clientId: c.clientId,
        slug: c.slug,
        title: c.title,
        shortTitle: c.shortTitle,
        description: c.description,
        category: c.category,
        platform: c.platform,
        courseUrl: c.courseUrl,
        thumbnail: c.thumbnail,
        instructor: c.instructor,
        totalDuration: c.totalDuration,
        completedDuration: c.completedDuration,
        progress: c.progress,
        status: c.status,
        priority: c.priority,
        isUrgent: c.isUrgent,
        targetDate: c.targetDate,
        icon: c.icon,
        createdAt: c.createdAt.toISOString(),
        modules: c.modules.map((m) => ({
          id: m.id,
          clientId: m.clientId,
          title: m.title,
          order: m.order,
          defaultOpen: m.defaultOpen,
          lessons: m.lessons.map((l) => ({
            id: l.id,
            clientId: l.clientId,
            title: l.title,
            order: l.order,
            ...(l.chapter ? { chapter: l.chapter } : {}),
            duration: l.durationKnown ? l.duration : 0,
            ...(l.durationKnown ? {} : { durationKnown: false }),
            ...(l.externalId ? { externalId: l.externalId } : {}),
            ...(l.sourceUrl ? { sourceUrl: l.sourceUrl } : {}),
            type: l.type,
            ...(l.statusLabel ? { statusLabel: l.statusLabel } : {}),
            completed: l.completed,
            completedAt: l.completedAt ? l.completedAt.toISOString() : null,
          })),
        })),
      })),
    ),
    tasks: JSON.stringify(
      tasks.map((t) => ({
        id: t.id,
        clientId: t.clientId,
        title: t.title,
        description: t.description,
        status: t.status,
        priority: t.priority,
        dueDate: t.dueDate,
        courseId: t.courseId ?? undefined,
        durationMinutes: t.durationMinutes ?? undefined,
        createdAt: t.createdAt.toISOString(),
        updatedAt: t.updatedAt.toISOString(),
        completedAt: t.completedAt ? t.completedAt.toISOString() : undefined,
      })),
    ),
    studySessions: JSON.stringify(
      sessions.map((s) => ({
        id: s.id,
        clientId: s.clientId,
        title: s.title,
        description: s.description ?? undefined,
        courseId: s.courseId ?? undefined,
        taskId: s.taskId ?? undefined,
        date: s.date,
        startTime: s.startTime,
        endTime: s.endTime,
        status: s.status,
        createdAt: s.createdAt.toISOString(),
        updatedAt: s.updatedAt.toISOString(),
        completedAt: s.completedAt ? s.completedAt.toISOString() : undefined,
      })),
    ),
    availability:
      days.length === 0 && commitments.length === 0
        ? null
        : JSON.stringify({
            version: 1,
            weekly: WEEKDAY_ORDER.map((day) => {
              const row = days.find((d) => d.day === day);
              return {
                day,
                enabled: row ? row.enabled : false,
                windows: row
                  ? sortWindowsChronologically(
                      row.windows.map((w) => ({
                        id: w.id,
                        startTime: w.startTime,
                        endTime: w.endTime,
                      })),
                    )
                  : [],
              };
            }),
            commitments: commitments.map((cm) => ({
              id: cm.id,
              clientId: cm.clientId,
              title: cm.title,
              category: cm.category,
              description: cm.description ?? undefined,
              enabled: cm.enabled,
              startTime: cm.startTime,
              endTime: cm.endTime,
              recurrence: cm.recurrence,
              weekdays: cm.weekdays,
              startDate: cm.startDate ?? undefined,
              endDate: cm.endDate ?? undefined,
              specificDate: cm.specificDate ?? undefined,
              createdAt: cm.createdAt.toISOString(),
              updatedAt: cm.updatedAt.toISOString(),
            })),
            updatedAt: new Date().toISOString(),
          }),
    preferences: pref
      ? JSON.stringify({
          version: 1,
          displayName: pref.displayName,
          timeZone: pref.timeZone,
          dateFormat: pref.dateFormat,
          weekStartDay: pref.weekStartDay,
          dailyTargetMinutes: pref.dailyTargetMinutes,
          weeklyTargetMinutes: pref.weeklyTargetMinutes,
          preferredStudyDays: pref.preferredStudyDays,
          minSessionMinutes: pref.minSessionMinutes,
          preferredSessionMinutes: pref.preferredSessionMinutes,
          maxSessionMinutes: pref.maxSessionMinutes,
          shortBreakMinutes: pref.shortBreakMinutes,
          longBreakMinutes: pref.longBreakMinutes,
          longBreakFrequency: pref.longBreakFrequency,
          preferredStartTime: pref.preferredStartTime,
          preferredEndTime: pref.preferredEndTime,
          studyTimePreference: pref.studyTimePreference,
          focusPreference: pref.focusPreference,
          schedulingStrategy: pref.schedulingStrategy,
          allowMultipleSessionsPerDay: pref.allowMultipleSessionsPerDay,
          allowWeekendStudy: pref.allowWeekendStudy,
          defaultCoursePriority: pref.defaultCoursePriority,
          notifications: pref.notifications,
          theme: pref.theme,
          density: pref.density,
          updatedAt: pref.updatedAt.toISOString(),
        })
      : null,
    assistant: JSON.stringify(
      conversations.map((cv) => ({
        id: cv.id,
        clientId: cv.clientId,
        title: cv.title,
        createdAt: cv.createdAt.toISOString(),
        updatedAt: cv.updatedAt.toISOString(),
        messages: cv.messages.map((m) => ({
          id: m.id,
          clientId: m.clientId,
          role: m.role,
          content: m.content,
          createdAt: m.createdAt.toISOString(),
          status: m.status,
          sourceMode: m.sourceMode ?? undefined,
          errorMessage: m.errorMessage ?? undefined,
          planCard: m.planCardJson ?? undefined,
          actionProposals: m.actionProposalsJson ?? undefined,
        })),
      })),
    ),
    integrations: intPref
      ? JSON.stringify({
          version: 1,
          preferredImportPlatform: intPref.preferredImportPlatform,
          autoDetectPlatformFromUrl: intPref.autoDetectPlatformFromUrl,
          showManualFallbackTips: intPref.showManualFallbackTips,
          dismissedNotices: intPref.dismissedNotices,
          updatedAt: intPref.updatedAt.toISOString(),
        })
      : null,
  };

  const checksums = {} as Record<BackupKeyName, string | null>;
  for (const key of BACKUP_KEY_NAMES) {
    checksums[key] = rawMap[key] === null ? null : await computeSha256Hex(rawMap[key]!);
  }

  return {
    schemaVersion: 1,
    source: "database",
    exportedAt: new Date().toISOString(),
    rawKeys: rawMap,
    checksums,
  };
}
