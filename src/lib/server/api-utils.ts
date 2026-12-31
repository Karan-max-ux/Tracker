import "server-only";
import { NextResponse } from "next/server";
import type { z } from "zod";
import {
  checkRateLimit,
  createRateLimitErrorResponse,
  parsePositiveRateLimit,
} from "@/lib/server/rate-limit";
import {
  assertSameOrigin,
  requireApiSession,
  type ApiAuthenticatedUser,
} from "@/lib/server/request-security";

export const DEFAULT_MAX_JSON_BYTES = 8 * 1024;
export const COURSE_MAX_JSON_BYTES = 256 * 1024;
export const DEFAULT_WRITE_RATE_LIMIT_PER_MIN = 120;

export class ApiServiceError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fieldErrors?: Record<string, string>;
  readonly details?: Record<string, unknown>;

  constructor(
    status: number,
    code: string,
    message: string,
    options?: {
      fieldErrors?: Record<string, string>;
      details?: Record<string, unknown>;
    },
  ) {
    super(message);
    this.name = "ApiServiceError";
    this.status = status;
    this.code = code;
    this.fieldErrors = options?.fieldErrors;
    this.details = options?.details;
  }
}

export function apiJson(data: unknown, status = 200): NextResponse {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export function errorToResponse(error: unknown): NextResponse {
  if (error instanceof ApiServiceError) {
    return apiJson(
      {
        ok: false,
        code: error.code,
        error: error.message,
        ...(error.fieldErrors ? { fieldErrors: error.fieldErrors } : {}),
        ...(error.details ? { details: error.details } : {}),
      },
      error.status,
    );
  }

  return apiJson(
    {
      ok: false,
      code: "INTERNAL_ERROR",
      error: "Unable to process request right now.",
    },
    500,
  );
}

export type AuthGuardResult =
  | { ok: true; user: ApiAuthenticatedUser; sessionId: string }
  | { ok: false; response: NextResponse };

export async function guardReadRequest(req: Request): Promise<AuthGuardResult> {
  return requireApiSession(req);
}

export async function guardWriteRequest(req: Request): Promise<AuthGuardResult> {
  const originError = assertSameOrigin(req);
  if (originError) {
    return { ok: false, response: originError };
  }

  const sessionCheck = await requireApiSession(req);
  if (!sessionCheck.ok) {
    return sessionCheck;
  }

  const limit = parsePositiveRateLimit(
    process.env.WRITE_RATE_LIMIT_PER_MIN,
    DEFAULT_WRITE_RATE_LIMIT_PER_MIN,
  );
  const rateLimit = await checkRateLimit({
    namespace: "write",
    identifier: `user:${sessionCheck.user.id}`,
    limit,
  });
  if (!rateLimit.allowed) {
    return { ok: false, response: createRateLimitErrorResponse(rateLimit) };
  }

  return sessionCheck;
}

export async function readAndValidateJson<T extends z.ZodTypeAny>(
  req: Request,
  schema: T,
  maxBytes = DEFAULT_MAX_JSON_BYTES,
): Promise<
  { ok: true; data: z.infer<T> } | { ok: false; response: NextResponse }
> {
  let rawText = "";
  try {
    rawText = await req.text();
  } catch {
    return {
      ok: false,
      response: apiJson(
        {
          ok: false,
          code: "INVALID_BODY",
          error: "Unable to read request body.",
        },
        400,
      ),
    };
  }

  if (Buffer.byteLength(rawText, "utf8") > maxBytes) {
    return {
      ok: false,
      response: apiJson(
        {
          ok: false,
          code: "PAYLOAD_TOO_LARGE",
          error: "Request payload exceeds the maximum allowed size.",
        },
        413,
      ),
    };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      response: apiJson(
        { ok: false, code: "INVALID_JSON", error: "Invalid JSON payload." },
        400,
      ),
    };
  }

  const parsed = schema.safeParse(parsedJson);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path.length > 0 ? issue.path.join(".") : "_root";
      if (!fieldErrors[key]) {
        fieldErrors[key] = issue.message;
      }
    }
    return {
      ok: false,
      response: apiJson(
        {
          ok: false,
          code: "VALIDATION_ERROR",
          error: "Validation failed.",
          fieldErrors,
        },
        400,
      ),
    };
  }

  return { ok: true, data: parsed.data };
}
