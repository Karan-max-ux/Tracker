import { z } from "zod";
import { isValidDateString, isValidTimeString } from "@/lib/date";

const COURSE_PLATFORMS = [
  "Apna College",
  "Udemy",
  "Coursera",
  "YouTube",
  "Other",
] as const;

const COURSE_STATUSES = [
  "In Progress",
  "Not Started",
  "Completed",
  "Paused",
] as const;

const COURSE_PRIORITIES = ["Urgent", "High", "Medium", "Low"] as const;
const LESSON_TYPES = ["Video", "Exercise", "Project", "Reading"] as const;

const TASK_STATUSES = ["Pending", "In Progress", "Completed"] as const;
const TASK_PRIORITIES = ["Low", "Medium", "High"] as const;

const SESSION_STATUSES = ["Scheduled", "Completed", "Cancelled"] as const;

function isSafeOptionalUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }
    if (parsed.username || parsed.password) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export const isoDateSchema = z
  .string()
  .trim()
  .refine(isValidDateString, "Date must be a valid YYYY-MM-DD value.");

export const clockTimeSchema = z
  .string()
  .trim()
  .refine(isValidTimeString, "Time must be a valid 24-hour HH:mm value.");

export const optionalSafeUrlSchema = z
  .string()
  .trim()
  .max(2048)
  .refine(
    isSafeOptionalUrl,
    "URL must use http:// or https:// without embedded credentials.",
  );

// ---------------------------------------------------------------------------
// Courses, Modules & Lessons (.strict() rejects userId & unexpected fields)
// ---------------------------------------------------------------------------

export const createLessonSchema = z
  .object({
    title: z.string().trim().min(1, "Lesson title is required.").max(300),
    chapter: z.string().trim().max(200).optional(),
    duration: z.number().finite().min(0).max(10_000).optional().default(0),
    durationKnown: z.boolean().optional(),
    externalId: z.string().trim().max(200).optional(),
    sourceUrl: optionalSafeUrlSchema.optional(),
    type: z.enum(LESSON_TYPES).optional(),
  })
  .strict();

export const updateLessonSchema = z
  .object({
    title: z.string().trim().min(1).max(300).optional(),
    chapter: z.string().trim().max(200).nullable().optional(),
    duration: z.number().finite().min(0).max(10_000).optional(),
    durationKnown: z.boolean().optional(),
    type: z.enum(LESSON_TYPES).optional(),
    sourceUrl: optionalSafeUrlSchema.nullable().optional(),
    externalId: z.string().trim().max(200).nullable().optional(),
    completed: z.boolean().optional(),
  })
  .strict();

export const createModuleSchema = z
  .object({
    title: z.string().trim().min(1, "Module title is required.").max(300),
    lessons: z.array(createLessonSchema).max(500).optional(),
  })
  .strict();

export const createCourseSchema = z
  .object({
    title: z.string().trim().min(1, "Course title is required.").max(300),
    description: z.string().trim().max(4000).optional().default(""),
    platform: z.enum(COURSE_PLATFORMS),
    courseUrl: optionalSafeUrlSchema.optional(),
    thumbnail: optionalSafeUrlSchema.optional(),
    instructor: z.string().trim().max(200).optional(),
    category: z.string().trim().max(120).optional(),
    estimatedHours: z.number().finite().min(0).max(10_000).optional(),
    targetDate: isoDateSchema.optional(),
    priority: z.enum(COURSE_PRIORITIES).optional(),
    modules: z.array(createModuleSchema).max(100).optional(),
    allowDuplicateUrl: z.boolean().optional().default(false),
  })
  .strict();

export const updateCourseSchema = z
  .object({
    title: z.string().trim().min(1).max(300).optional(),
    description: z.string().trim().max(4000).optional(),
    platform: z.enum(COURSE_PLATFORMS).optional(),
    courseUrl: optionalSafeUrlSchema.optional(),
    instructor: z.string().trim().max(200).optional(),
    category: z.string().trim().max(120).optional(),
    priority: z.enum(COURSE_PRIORITIES).optional(),
    targetDate: isoDateSchema.optional(),
    status: z.enum(COURSE_STATUSES).optional(),
    totalDuration: z.number().finite().min(0).max(600_000).optional(),
  })
  .strict();

// ---------------------------------------------------------------------------
// Tasks
// ---------------------------------------------------------------------------

export const createTaskSchema = z
  .object({
    title: z.string().trim().min(1, "Task title is required.").max(300),
    description: z.string().trim().max(4000).optional(),
    status: z.enum(TASK_STATUSES).optional(),
    priority: z.enum(TASK_PRIORITIES),
    dueDate: isoDateSchema,
    courseId: z.string().trim().min(1).max(200).optional(),
    durationMinutes: z.number().finite().min(1).max(10_000).optional(),
  })
  .strict();

export const updateTaskSchema = z
  .object({
    title: z.string().trim().min(1).max(300).optional(),
    description: z.string().trim().max(4000).optional(),
    status: z.enum(TASK_STATUSES).optional(),
    priority: z.enum(TASK_PRIORITIES).optional(),
    dueDate: isoDateSchema.optional(),
    courseId: z.string().trim().min(1).max(200).nullable().optional(),
    durationMinutes: z.number().finite().min(1).max(10_000).nullable().optional(),
  })
  .strict();

// ---------------------------------------------------------------------------
// Study Sessions
// ---------------------------------------------------------------------------

export const createStudySessionSchema = z
  .object({
    title: z.string().trim().min(1, "Session title is required.").max(300),
    description: z.string().trim().max(4000).optional(),
    courseId: z.string().trim().min(1).max(200).optional(),
    taskId: z.string().trim().min(1).max(200).optional(),
    date: isoDateSchema,
    startTime: clockTimeSchema,
    endTime: clockTimeSchema,
    status: z.enum(SESSION_STATUSES).optional(),
  })
  .strict();

export const updateStudySessionSchema = z
  .object({
    title: z.string().trim().min(1).max(300).optional(),
    description: z.string().trim().max(4000).nullable().optional(),
    courseId: z.string().trim().min(1).max(200).nullable().optional(),
    taskId: z.string().trim().min(1).max(200).nullable().optional(),
    date: isoDateSchema.optional(),
    startTime: clockTimeSchema.optional(),
    endTime: clockTimeSchema.optional(),
    status: z.enum(SESSION_STATUSES).optional(),
  })
  .strict();

// ---------------------------------------------------------------------------
// Availability & Commitments (Phase 7F)
// ---------------------------------------------------------------------------

const WEEKDAY_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

const COMMITMENT_CATEGORIES = [
  "College",
  "Work",
  "Travel",
  "Sleep",
  "Meals",
  "Exercise",
  "Personal",
  "Other",
] as const;

const COMMITMENT_RECURRENCES = ["recurring", "one-time"] as const;

export const availabilityWindowSchema = z
  .object({
    id: z.string().trim().min(1).max(120).optional(),
    startTime: clockTimeSchema,
    endTime: clockTimeSchema,
  })
  .strict();

export const availabilityDaySchema = z
  .object({
    day: z.enum(WEEKDAY_KEYS),
    enabled: z.boolean(),
    windows: z.array(availabilityWindowSchema).max(12),
  })
  .strict();

export const updateAvailabilitySchema = z
  .object({
    weekly: z.array(availabilityDaySchema).length(7),
  })
  .strict();

export const commitmentInputSchema = z
  .object({
    title: z.string().trim().min(1, "Commitment title is required.").max(200),
    category: z.enum(COMMITMENT_CATEGORIES),
    description: z.string().trim().max(2000).optional(),
    enabled: z.boolean().optional().default(true),
    startTime: clockTimeSchema,
    endTime: clockTimeSchema,
    recurrence: z.enum(COMMITMENT_RECURRENCES),
    weekdays: z.array(z.enum(WEEKDAY_KEYS)).max(7).default([]),
    startDate: isoDateSchema.optional(),
    endDate: isoDateSchema.optional(),
    specificDate: isoDateSchema.optional(),
  })
  .strict();

// ---------------------------------------------------------------------------
// User Preferences (Phase 7F)
// ---------------------------------------------------------------------------

const DATE_FORMATS = ["mmm", "iso", "dmy"] as const;
const WEEK_START_DAYS = ["mon", "sun"] as const;
const STUDY_TIME_PREFS = ["morning", "afternoon", "evening", "flexible"] as const;
const FOCUS_PREFS = ["pomodoro", "deep-work", "balanced"] as const;
const SCHEDULING_STRATEGIES = [
  "balanced",
  "deadline-first",
  "shortest-first",
  "high-priority-first",
] as const;
const DEFAULT_COURSE_PRIORITIES = ["low", "medium", "high"] as const;
const DENSITIES = ["comfortable", "compact"] as const;

export const notificationsMapSchema = z
  .object({
    "daily-reminders": z.boolean(),
    "deadline-reminders": z.boolean(),
    "missed-task-reminders": z.boolean(),
    "revision-reminders": z.boolean(),
    "weekly-summary": z.boolean(),
  })
  .strict();

export const updatePreferencesSchema = z
  .object({
    version: z.literal(1).optional().default(1),
    displayName: z.string().trim().min(1, "Display name is required.").max(120),
    timeZone: z.string().trim().min(1).max(100),
    dateFormat: z.enum(DATE_FORMATS),
    weekStartDay: z.enum(WEEK_START_DAYS),
    dailyTargetMinutes: z.number().int().min(15).max(960),
    weeklyTargetMinutes: z.number().int().min(15).max(6720),
    preferredStudyDays: z.array(z.enum(WEEKDAY_KEYS)).min(1).max(7),
    minSessionMinutes: z.number().int().min(5).max(240),
    preferredSessionMinutes: z.number().int().min(5).max(360),
    maxSessionMinutes: z.number().int().min(5).max(480),
    shortBreakMinutes: z.number().int().min(0).max(120),
    longBreakMinutes: z.number().int().min(0).max(180),
    longBreakFrequency: z.number().int().min(1).max(12),
    preferredStartTime: clockTimeSchema,
    preferredEndTime: clockTimeSchema,
    studyTimePreference: z.enum(STUDY_TIME_PREFS),
    focusPreference: z.enum(FOCUS_PREFS),
    schedulingStrategy: z.enum(SCHEDULING_STRATEGIES),
    allowMultipleSessionsPerDay: z.boolean(),
    allowWeekendStudy: z.boolean(),
    defaultCoursePriority: z.enum(DEFAULT_COURSE_PRIORITIES),
    notifications: notificationsMapSchema,
    theme: z.literal("light"),
    density: z.enum(DENSITIES),
  })
  .strict();

// ---------------------------------------------------------------------------
// Integration UI Preferences ONLY (Phase 7F)
// Strictly rejects tokens, keys, passwords, credentials, and unknown fields.
// ---------------------------------------------------------------------------

const NOTICE_ID_REGEX = /^[a-z0-9][a-z0-9._:-]{0,63}$/i;

export const updateIntegrationPreferencesSchema = z
  .object({
    version: z.literal(1).optional().default(1),
    preferredImportPlatform: z.enum(COURSE_PLATFORMS),
    autoDetectPlatformFromUrl: z.boolean(),
    showManualFallbackTips: z.boolean(),
    dismissedNotices: z
      .array(
        z
          .string()
          .trim()
          .regex(NOTICE_ID_REGEX, "Invalid notice identifier."),
      )
      .max(20),
  })
  .strict();

// ---------------------------------------------------------------------------
// Assistant Conversations & Messages (Phase 7F)
// Workspace context snapshots are strictly rejected and never persisted.
// ---------------------------------------------------------------------------

const ASSISTANT_ROLES = ["user", "assistant"] as const;
const ASSISTANT_MESSAGE_STATUSES = ["complete", "streaming", "error"] as const;
const ASSISTANT_SOURCE_MODES = ["openai", "local-fallback"] as const;
const ASSISTANT_ACTION_STATUSES = [
  "pending",
  "confirmed",
  "cancelled",
  "failed",
] as const;

export const assistantPlanCardSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    totalLabel: z.string().trim().min(1).max(80),
    items: z
      .array(
        z
          .object({
            id: z.string().trim().min(1).max(120),
            title: z.string().trim().min(1).max(300),
            durationLabel: z.string().trim().min(1).max(80),
            courseId: z.string().trim().min(1).max(200).optional(),
          })
          .strict(),
      )
      .max(20),
  })
  .strict();

export const assistantActionProposalSchema = z.discriminatedUnion("kind", [
  z
    .object({
      id: z.string().trim().min(1).max(120),
      kind: z.literal("create_session"),
      summary: z.string().trim().min(1).max(400),
      status: z.enum(ASSISTANT_ACTION_STATUSES),
      error: z.string().trim().max(500).optional(),
      payload: z
        .object({
          title: z.string().trim().min(1).max(300),
          date: isoDateSchema,
          startTime: clockTimeSchema,
          endTime: clockTimeSchema,
          courseId: z.string().trim().min(1).max(200).optional(),
          taskId: z.string().trim().min(1).max(200).optional(),
          description: z.string().trim().max(2000).optional(),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      id: z.string().trim().min(1).max(120),
      kind: z.literal("create_task"),
      summary: z.string().trim().min(1).max(400),
      status: z.enum(ASSISTANT_ACTION_STATUSES),
      error: z.string().trim().max(500).optional(),
      payload: z
        .object({
          title: z.string().trim().min(1).max(300),
          dueDate: isoDateSchema,
          priority: z.enum(TASK_PRIORITIES),
          courseId: z.string().trim().min(1).max(200).optional(),
          durationMinutes: z.number().finite().min(1).max(10_000).optional(),
          description: z.string().trim().max(2000).optional(),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      id: z.string().trim().min(1).max(120),
      kind: z.literal("reschedule_session"),
      summary: z.string().trim().min(1).max(400),
      status: z.enum(ASSISTANT_ACTION_STATUSES),
      error: z.string().trim().max(500).optional(),
      payload: z
        .object({
          sessionId: z.string().trim().min(1).max(200),
          sessionTitle: z.string().trim().min(1).max(300),
          date: isoDateSchema,
          startTime: clockTimeSchema,
          endTime: clockTimeSchema,
        })
        .strict(),
    })
    .strict(),
]);

export const appendAssistantMessageSchema = z
  .object({
    role: z.enum(ASSISTANT_ROLES),
    content: z.string().trim().min(1, "Message content is required.").max(8000),
    status: z.enum(ASSISTANT_MESSAGE_STATUSES).optional().default("complete"),
    sourceMode: z.enum(ASSISTANT_SOURCE_MODES).optional(),
    errorMessage: z.string().trim().max(1000).optional(),
    planCard: assistantPlanCardSchema.optional(),
    actionProposals: z.array(assistantActionProposalSchema).max(5).optional(),
  })
  .strict();

export const createAssistantConversationSchema = z
  .object({
    title: z.string().trim().min(1).max(120).optional(),
    initialMessage: appendAssistantMessageSchema.optional(),
  })
  .strict();

export const updateAssistantConversationSchema = z
  .object({
    title: z.string().trim().min(1, "Conversation title is required.").max(120),
  })
  .strict();

export const updateAssistantMessageSchema = z
  .object({
    content: z.string().trim().max(8000).optional(),
    status: z.enum(ASSISTANT_MESSAGE_STATUSES).optional(),
    sourceMode: z.enum(ASSISTANT_SOURCE_MODES).nullable().optional(),
    errorMessage: z.string().trim().max(1000).nullable().optional(),
    planCard: assistantPlanCardSchema.nullable().optional(),
    actionProposals: z.array(assistantActionProposalSchema).max(5).nullable().optional(),
  })
  .strict();
