import { z } from "zod";
import type { CourseTrackBackupFile } from "@/lib/backup-format";
import {
  apiJson,
  errorToResponse,
  guardWriteRequest,
  readAndValidateJson,
} from "@/lib/server/api-utils";
import { getPrisma } from "@/lib/server/db";
import {
  commitLocalDataImport,
  previewLocalDataImport,
} from "@/lib/server/import-export";
import { formatLimitMb, getAccountLimits } from "@/lib/server/limits";
import {
  checkRateLimit,
  createRateLimitErrorResponse,
  parsePositiveRateLimit,
} from "@/lib/server/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DEFAULT_IMPORT_RATE_LIMIT_PER_MIN = 10;

const nullableString = z.string().nullable();

const backupFileSchema = z
  .object({
    schemaVersion: z.literal(1),
    source: z.enum(["browser-local-storage", "database"]),
    exportedAt: z.string().min(1).max(64),
    rawKeys: z
      .object({
        courses: nullableString,
        tasks: nullableString,
        studySessions: nullableString,
        availability: nullableString,
        preferences: nullableString,
        assistant: nullableString,
        integrations: nullableString,
      })
      .strict(),
    checksums: z
      .object({
        courses: nullableString,
        tasks: nullableString,
        studySessions: nullableString,
        availability: nullableString,
        preferences: nullableString,
        assistant: nullableString,
        integrations: nullableString,
      })
      .strict(),
  })
  .strict();

const importRequestSchema = z
  .object({
    backup: backupFileSchema,
    dryRun: z.boolean(),
    backupDownloadedConfirmed: z.boolean().optional().default(false),
    conflictResolutions: z
      .record(z.string(), z.enum(["keep", "overwrite", "copy"]))
      .optional()
      .default({}),
    idempotencyKey: z.string().trim().min(8).max(128).optional(),
  })
  .strict();

export async function POST(req: Request) {
  const auth = await guardWriteRequest(req);
  if (!auth.ok) return auth.response;

  const limit = parsePositiveRateLimit(
    process.env.IMPORT_RATE_LIMIT_PER_MIN,
    DEFAULT_IMPORT_RATE_LIMIT_PER_MIN,
  );
  const rateLimit = await checkRateLimit({
    namespace: "local-import",
    identifier: `user:${auth.user.id}`,
    limit,
  });
  if (!rateLimit.allowed) {
    return createRateLimitErrorResponse(rateLimit);
  }

  const importMaxBytes = getAccountLimits().importMaxBytes;
  const body = await readAndValidateJson(
    req,
    importRequestSchema,
    importMaxBytes,
  );
  if (!body.ok) {
    if (body.response.status === 413) {
      return apiJson(
        {
          ok: false,
          code: "PAYLOAD_TOO_LARGE",
          error: `Import payload exceeds the maximum allowed size (${formatLimitMb(importMaxBytes)}). Nothing was imported.`,
        },
        413,
      );
    }
    return body.response;
  }

  const backup = body.data.backup as CourseTrackBackupFile;

  try {
    if (body.data.dryRun) {
      const preview = await previewLocalDataImport(
        getPrisma(),
        auth.user.id,
        backup,
      );
      return apiJson({ ok: true, dryRun: true, preview });
    }

    if (!body.data.backupDownloadedConfirmed) {
      return apiJson(
        {
          ok: false,
          code: "BACKUP_REQUIRED",
          error:
            "Download a backup JSON file first before importing into the database.",
        },
        400,
      );
    }

    const summary = await commitLocalDataImport(
      getPrisma(),
      auth.user.id,
      backup,
      body.data.conflictResolutions,
      body.data.idempotencyKey,
    );
    return apiJson({ ok: true, dryRun: false, summary });
  } catch (error) {
    return errorToResponse(error);
  }
}
