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

const serverEnvSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  DATABASE_URL: databaseUrlSchema.optional(),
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

/**
 * Parses server environment variables safely without throwing when DATABASE_URL
 * is unset, so the app continues to build and run in local-first mode.
 */
export function getServerEnv(): ServerEnv {
  return serverEnvSchema.parse({
    NODE_ENV: process.env.NODE_ENV,
    DATABASE_URL: emptyToUndefined(process.env.DATABASE_URL),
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
