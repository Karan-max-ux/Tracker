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
  BETTER_AUTH_SECRET: z.string().trim().min(32).optional(),
  BETTER_AUTH_URL: z.string().trim().url().optional(),
  ALLOW_PUBLIC_SIGNUP: z.boolean().default(false),
  YOUTUBE_API_KEY: z.string().trim().min(1).optional(),
  OPENAI_API_KEY: z.string().trim().min(1).optional(),
  OPENAI_MODEL: z.string().trim().min(1).optional(),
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
    BETTER_AUTH_SECRET: emptyToUndefined(process.env.BETTER_AUTH_SECRET),
    BETTER_AUTH_URL: emptyToUndefined(process.env.BETTER_AUTH_URL),
    ALLOW_PUBLIC_SIGNUP: parseBooleanFlag(process.env.ALLOW_PUBLIC_SIGNUP),
    YOUTUBE_API_KEY: emptyToUndefined(process.env.YOUTUBE_API_KEY),
    OPENAI_API_KEY: emptyToUndefined(process.env.OPENAI_API_KEY),
    OPENAI_MODEL: emptyToUndefined(process.env.OPENAI_MODEL),
    ASSISTANT_RATE_LIMIT_PER_MIN: emptyToUndefined(
      process.env.ASSISTANT_RATE_LIMIT_PER_MIN,
    ),
    YOUTUBE_IMPORT_RATE_LIMIT_PER_MIN: emptyToUndefined(
      process.env.YOUTUBE_IMPORT_RATE_LIMIT_PER_MIN,
    ),
  });
}

export function isPublicSignupEnabled(): boolean {
  return parseBooleanFlag(process.env.ALLOW_PUBLIC_SIGNUP);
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
