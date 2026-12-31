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
