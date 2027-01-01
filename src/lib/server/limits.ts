import "server-only";

export const DEFAULT_MAX_USERS = 100;
export const DEFAULT_MAX_COURSES_PER_USER = 50;
export const DEFAULT_MAX_MODULES_PER_COURSE = 40;
export const DEFAULT_MAX_LESSONS_PER_COURSE = 500;
export const DEFAULT_MAX_TASKS_PER_USER = 500;
export const DEFAULT_MAX_STUDY_SESSIONS_PER_USER = 2000;
export const DEFAULT_MAX_COMMITMENTS_PER_USER = 100;
export const DEFAULT_IMPORT_MAX_BYTES = 4 * 1024 * 1024; // 4 MB (fits under Vercel Hobby 4.5 MB limit)
export const HARD_MAX_IMPORT_BYTES = 16 * 1024 * 1024; // 16 MB absolute ceiling even if overridden
export const DEFAULT_YOUTUBE_DAILY_IMPORT_LIMIT = 200; // App-wide per UTC day

export interface AccountLimits {
  maxUsers: number;
  maxCoursesPerUser: number;
  maxModulesPerCourse: number;
  maxLessonsPerCourse: number;
  maxTasksPerUser: number;
  maxStudySessionsPerUser: number;
  maxCommitmentsPerUser: number;
  importMaxBytes: number;
  youtubeDailyImportLimit: number;
}

function parsePositiveInt(
  raw: string | undefined,
  fallback: number,
  maxAllowed?: number,
): number {
  if (!raw) return fallback;
  const parsed = Number(raw.trim());
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  const value = Math.floor(parsed);
  return maxAllowed !== undefined ? Math.min(value, maxAllowed) : value;
}

export function getAccountLimits(
  env: Record<string, string | undefined> = process.env,
): AccountLimits {
  return {
    maxUsers: parsePositiveInt(env.MAX_USERS, DEFAULT_MAX_USERS),
    maxCoursesPerUser: parsePositiveInt(
      env.MAX_COURSES_PER_USER,
      DEFAULT_MAX_COURSES_PER_USER,
    ),
    maxModulesPerCourse: parsePositiveInt(
      env.MAX_MODULES_PER_COURSE,
      DEFAULT_MAX_MODULES_PER_COURSE,
    ),
    maxLessonsPerCourse: parsePositiveInt(
      env.MAX_LESSONS_PER_COURSE,
      DEFAULT_MAX_LESSONS_PER_COURSE,
    ),
    maxTasksPerUser: parsePositiveInt(
      env.MAX_TASKS_PER_USER,
      DEFAULT_MAX_TASKS_PER_USER,
    ),
    maxStudySessionsPerUser: parsePositiveInt(
      env.MAX_STUDY_SESSIONS_PER_USER,
      DEFAULT_MAX_STUDY_SESSIONS_PER_USER,
    ),
    maxCommitmentsPerUser: parsePositiveInt(
      env.MAX_COMMITMENTS_PER_USER,
      DEFAULT_MAX_COMMITMENTS_PER_USER,
    ),
    importMaxBytes: parsePositiveInt(
      env.IMPORT_MAX_BYTES,
      DEFAULT_IMPORT_MAX_BYTES,
      HARD_MAX_IMPORT_BYTES,
    ),
    youtubeDailyImportLimit: parsePositiveInt(
      env.YOUTUBE_DAILY_IMPORT_LIMIT,
      DEFAULT_YOUTUBE_DAILY_IMPORT_LIMIT,
    ),
  };
}

export function formatLimitMb(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return Number.isInteger(mb) ? `${mb} MB` : `${mb.toFixed(1)} MB`;
}

export function getUtcDateKey(now: Date = new Date()): string {
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  const day = String(now.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
