import "server-only";
import { z } from "zod";

const databaseUrlSchema = z
  .string()
  .trim()
  .min(1, "DATABASE_URL is required")
  .refine(
    (value) =>
      value.startsWith("postgresql://") || value.startsWith("postgres://"),
    "DATABASE_URL must use the postgresql:// or postgres:// scheme",
  );

export type StorageMode = "local" | "database";

const storageModeSchema = z.enum(["local", "database"]);

const serverEnvSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  STORAGE_MODE: storageModeSchema.default("database"),
  DATABASE_URL: databaseUrlSchema.optional(),
  DIRECT_URL: databaseUrlSchema.optional(),
  BETTER_AUTH_SECRET: z.string().trim().min(32).optional(),
  BETTER_AUTH_URL: z.string().trim().url().optional(),
  ALLOW_PUBLIC_SIGNUP: z.boolean().default(false),
  ALLOW_GOOGLE_SIGNUP: z.boolean().default(false),
  MAX_USERS: z.coerce.number().int().positive().optional(),
  MAX_COURSES_PER_USER: z.coerce.number().int().positive().optional(),
  MAX_TASKS_PER_USER: z.coerce.number().int().positive().optional(),
  MAX_STUDY_SESSIONS_PER_USER: z.coerce.number().int().positive().optional(),
  MAX_COMMITMENTS_PER_USER: z.coerce.number().int().positive().optional(),
  IMPORT_MAX_BYTES: z.coerce.number().int().positive().optional(),
  YOUTUBE_DAILY_IMPORT_LIMIT: z.coerce.number().int().positive().optional(),
  UPSTASH_REDIS_REST_URL: z.string().trim().url().optional(),
  UPSTASH_REDIS_REST_TOKEN: z.string().trim().min(1).optional(),
  GOOGLE_CLIENT_ID: z.string().trim().min(1).optional(),
  GOOGLE_CLIENT_SECRET: z.string().trim().min(1).optional(),
  YOUTUBE_API_KEY: z.string().trim().min(1).optional(),
  OPENAI_API_KEY: z.string().trim().min(1).optional(),
  OPENAI_MODEL: z.string().trim().min(1).optional(),
  AUTH_RATE_LIMIT_PER_MIN: z.coerce.number().int().positive().optional(),
  ASSISTANT_RATE_LIMIT_PER_MIN: z.coerce.number().int().positive().optional(),
  YOUTUBE_IMPORT_RATE_LIMIT_PER_MIN: z.coerce
    .number()
    .int()
    .positive()
    .optional(),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

function emptyToUndefined(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function parseBooleanFlag(value: string | undefined): boolean {
  return value?.trim().toLowerCase() === "true";
}

/**
 * Parses server environment variables safely without throwing when DATABASE_URL
 * is unset, so the app continues to build and run in local-first mode.
 */
export function getServerEnv(): ServerEnv {
  return serverEnvSchema.parse({
    NODE_ENV: process.env.NODE_ENV,
    STORAGE_MODE: emptyToUndefined(process.env.STORAGE_MODE),
    DATABASE_URL: emptyToUndefined(process.env.DATABASE_URL),
    DIRECT_URL: emptyToUndefined(process.env.DIRECT_URL),
    BETTER_AUTH_SECRET: emptyToUndefined(process.env.BETTER_AUTH_SECRET),
    BETTER_AUTH_URL: emptyToUndefined(process.env.BETTER_AUTH_URL),
    ALLOW_PUBLIC_SIGNUP: parseBooleanFlag(process.env.ALLOW_PUBLIC_SIGNUP),
    ALLOW_GOOGLE_SIGNUP: parseBooleanFlag(process.env.ALLOW_GOOGLE_SIGNUP),
    MAX_USERS: emptyToUndefined(process.env.MAX_USERS),
    MAX_COURSES_PER_USER: emptyToUndefined(process.env.MAX_COURSES_PER_USER),
    MAX_TASKS_PER_USER: emptyToUndefined(process.env.MAX_TASKS_PER_USER),
    MAX_STUDY_SESSIONS_PER_USER: emptyToUndefined(
      process.env.MAX_STUDY_SESSIONS_PER_USER,
    ),
    MAX_COMMITMENTS_PER_USER: emptyToUndefined(
      process.env.MAX_COMMITMENTS_PER_USER,
    ),
    IMPORT_MAX_BYTES: emptyToUndefined(process.env.IMPORT_MAX_BYTES),
    YOUTUBE_DAILY_IMPORT_LIMIT: emptyToUndefined(
      process.env.YOUTUBE_DAILY_IMPORT_LIMIT,
    ),
    UPSTASH_REDIS_REST_URL: emptyToUndefined(process.env.UPSTASH_REDIS_REST_URL),
    UPSTASH_REDIS_REST_TOKEN: emptyToUndefined(
      process.env.UPSTASH_REDIS_REST_TOKEN,
    ),
    GOOGLE_CLIENT_ID: emptyToUndefined(process.env.GOOGLE_CLIENT_ID),
    GOOGLE_CLIENT_SECRET: emptyToUndefined(process.env.GOOGLE_CLIENT_SECRET),
    YOUTUBE_API_KEY: emptyToUndefined(process.env.YOUTUBE_API_KEY),
    OPENAI_API_KEY: emptyToUndefined(process.env.OPENAI_API_KEY),
    OPENAI_MODEL: emptyToUndefined(process.env.OPENAI_MODEL),
    AUTH_RATE_LIMIT_PER_MIN: emptyToUndefined(
      process.env.AUTH_RATE_LIMIT_PER_MIN,
    ),
    ASSISTANT_RATE_LIMIT_PER_MIN: emptyToUndefined(
      process.env.ASSISTANT_RATE_LIMIT_PER_MIN,
    ),
    YOUTUBE_IMPORT_RATE_LIMIT_PER_MIN: emptyToUndefined(
      process.env.YOUTUBE_IMPORT_RATE_LIMIT_PER_MIN,
    ),
  });
}

export function isPublicSignupEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return parseBooleanFlag(env.ALLOW_PUBLIC_SIGNUP);
}

/**
 * Allows brand-new users to register through Google OAuth ONLY while keeping
 * email/password signup disabled (unless ALLOW_PUBLIC_SIGNUP is also true).
 * Defaults to false.
 */
export function isGoogleSignupEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return parseBooleanFlag(env.ALLOW_GOOGLE_SIGNUP);
}

export function getAuthBaseUrl(): string {
  return (
    emptyToUndefined(process.env.BETTER_AUTH_URL) ?? "http://localhost:3000"
  );
}

export function getAuthSecret(): string {
  const secret = emptyToUndefined(process.env.BETTER_AUTH_SECRET);
  if (!secret || secret.length < 32) {
    throw new Error(
      "BETTER_AUTH_SECRET must be configured with at least 32 characters.",
    );
  }
  return secret;
}

export function getGoogleOAuthConfig(
  env: Record<string, string | undefined> = process.env,
): { clientId: string; clientSecret: string } | null {
  const clientId = emptyToUndefined(env.GOOGLE_CLIENT_ID);
  const clientSecret = emptyToUndefined(env.GOOGLE_CLIENT_SECRET);
  if (!clientId || !clientSecret) {
    return null;
  }
  return { clientId, clientSecret };
}

export function isGoogleAuthConfigured(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return getGoogleOAuthConfig(env) !== null;
}

/**
 * Validates and returns DATABASE_URL for server-side database operations.
 * Throws a safe error message that never includes connection credentials.
 */
export function getDatabaseUrl(): string {
  const parsed = databaseUrlSchema.safeParse(process.env.DATABASE_URL);
  if (!parsed.success) {
    throw new Error("Database connection is not configured.");
  }
  return parsed.data;
}

export function isDatabaseConfigured(): boolean {
  return databaseUrlSchema.safeParse(process.env.DATABASE_URL).success;
}

/**
 * Authoritative server-side storage backend selector for rollback control.
 * Defaults to "database". Set STORAGE_MODE=local on the server to roll back
 * to browser localStorage without rebuilding client code.
 */
export function getStorageMode(): StorageMode {
  const raw = emptyToUndefined(process.env.STORAGE_MODE);
  if (!raw) return "database";
  const parsed = storageModeSchema.safeParse(raw.toLowerCase());
  if (!parsed.success) {
    throw new Error(
      `Invalid STORAGE_MODE "${raw}". Expected "database" or "local".`,
    );
  }
  return parsed.data;
}

export interface ProductionEnvValidationResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
}

function isLocalhostUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return (
      parsed.hostname === "localhost" ||
      parsed.hostname === "127.0.0.1" ||
      parsed.hostname === "::1"
    );
  } catch {
    return false;
  }
}

/**
 * Validates required production environment variables and returns clear,
 * secret-free error and warning messages for deployment checks.
 */
export function validateProductionEnv(
  env: Record<string, string | undefined> = process.env,
): ProductionEnvValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const isVercel = env.VERCEL === "1" || Boolean(env.VERCEL_ENV);

  const dbUrl = emptyToUndefined(env.DATABASE_URL);
  if (!dbUrl) {
    errors.push("DATABASE_URL is missing. Set your Neon pooled connection string.");
  } else if (!databaseUrlSchema.safeParse(dbUrl).success) {
    errors.push("DATABASE_URL must use the postgresql:// or postgres:// scheme.");
  } else if (isVercel && isLocalhostUrl(dbUrl)) {
    errors.push("DATABASE_URL cannot point to localhost when deployed on Vercel.");
  } else if (isVercel && !dbUrl.includes("-pooler")) {
    warnings.push(
      "DATABASE_URL does not appear to be a Neon pooled endpoint (-pooler). Use the pooled URL for serverless traffic.",
    );
  }

  const directUrl = emptyToUndefined(env.DIRECT_URL);
  if (isVercel && !directUrl) {
    errors.push(
      "DIRECT_URL is missing. Set your Neon unpooled direct URL for running migrations manually.",
    );
  } else if (directUrl && !databaseUrlSchema.safeParse(directUrl).success) {
    errors.push("DIRECT_URL must use the postgresql:// or postgres:// scheme.");
  } else if (directUrl && directUrl.includes("-pooler")) {
    warnings.push(
      "DIRECT_URL points to a pooled endpoint (-pooler). Prisma migrations should use the direct unpooled Neon endpoint.",
    );
  }

  const secret = emptyToUndefined(env.BETTER_AUTH_SECRET);
  if (!secret || secret.length < 32) {
    errors.push(
      "BETTER_AUTH_SECRET must be set to a random string of at least 32 characters.",
    );
  }

  const authUrl = emptyToUndefined(env.BETTER_AUTH_URL);
  if (!authUrl) {
    errors.push("BETTER_AUTH_URL is missing. Set your canonical https:// app URL.");
  } else {
    try {
      const parsed = new URL(authUrl);
      if (isVercel && parsed.protocol !== "https:") {
        errors.push(
          "BETTER_AUTH_URL must use https:// in hosted deployments so session cookies are marked Secure.",
        );
      } else if (!isLocalhostUrl(authUrl) && parsed.protocol !== "https:") {
        errors.push(
          "BETTER_AUTH_URL must use https:// for non-localhost deployments so cookies remain Secure.",
        );
      }
    } catch {
      errors.push("BETTER_AUTH_URL is not a valid URL.");
    }
  }

  const upstashUrl = emptyToUndefined(env.UPSTASH_REDIS_REST_URL);
  const upstashToken = emptyToUndefined(env.UPSTASH_REDIS_REST_TOKEN);
  if (!upstashUrl || !upstashToken) {
    errors.push(
      "UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are required in production for shared serverless rate limiting.",
    );
  } else {
    try {
      const parsed = new URL(upstashUrl);
      if (parsed.protocol !== "https:") {
        errors.push("UPSTASH_REDIS_REST_URL must use https://.");
      }
    } catch {
      errors.push("UPSTASH_REDIS_REST_URL is not a valid URL.");
    }
  }

  const storageMode = emptyToUndefined(env.STORAGE_MODE);
  if (storageMode && !storageModeSchema.safeParse(storageMode.toLowerCase()).success) {
    errors.push(
      `Invalid STORAGE_MODE "${storageMode}". Expected "database" or "local".`,
    );
  }

  const googleClientId = emptyToUndefined(env.GOOGLE_CLIENT_ID);
  const googleClientSecret = emptyToUndefined(env.GOOGLE_CLIENT_SECRET);
  if (Boolean(googleClientId) !== Boolean(googleClientSecret)) {
    errors.push(
      "GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must both be set together, or leave both empty to disable Google login.",
    );
  }

  if (parseBooleanFlag(env.ALLOW_PUBLIC_SIGNUP)) {
    warnings.push(
      "ALLOW_PUBLIC_SIGNUP is enabled (true). Keep it false unless you intentionally want email/password registration.",
    );
  }

  if (parseBooleanFlag(env.ALLOW_GOOGLE_SIGNUP) && (!googleClientId || !googleClientSecret)) {
    errors.push(
      "ALLOW_GOOGLE_SIGNUP is enabled (true), but GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are missing.",
    );
  }

  return { ok: errors.length === 0, errors, warnings };
}
