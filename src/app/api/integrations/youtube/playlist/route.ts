import { NextResponse } from "next/server";
import { z } from "zod";
import {
  MAX_YOUTUBE_PLAYLIST_ITEMS,
  YouTubeImportError,
  fetchYouTubePlaylistMetadata,
  isYouTubeApiConfigured,
  validateYouTubePlaylistUrl,
} from "@/lib/integrations/youtube-api";
import { getAccountLimits, getUtcDateKey } from "@/lib/server/limits";
import {
  checkRateLimit,
  createRateLimitErrorResponse,
  parsePositiveRateLimit,
} from "@/lib/server/rate-limit";
import {
  assertSameOrigin,
  requireApiSession,
} from "@/lib/server/request-security";

export const runtime = "nodejs";

const MAX_REQUEST_BYTES = 8 * 1024;
const MAX_RESPONSE_BYTES = 512 * 1024;
const DEFAULT_RATE_LIMIT_PER_MIN = 15;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

const requestSchema = z.object({
  url: z.string().trim().min(1).max(2048),
});

export async function GET() {
  return NextResponse.json({
    configured: isYouTubeApiConfigured(),
    maxItems: MAX_YOUTUBE_PLAYLIST_ITEMS,
  });
}

export async function POST(req: Request) {
  const originError = assertSameOrigin(req);
  if (originError) {
    return originError;
  }

  const sessionCheck = await requireApiSession(req);
  if (!sessionCheck.ok) {
    return sessionCheck.response;
  }

  const limit = parsePositiveRateLimit(
    process.env.YOUTUBE_IMPORT_RATE_LIMIT_PER_MIN,
    DEFAULT_RATE_LIMIT_PER_MIN,
  );
  const rateLimit = await checkRateLimit({
    namespace: "youtube-import",
    identifier: `user:${sessionCheck.user.id}`,
    limit,
  });
  if (!rateLimit.allowed) {
    return createRateLimitErrorResponse(rateLimit);
  }

  let rawText = "";
  try {
    rawText = await req.text();
  } catch {
    return NextResponse.json(
      {
        ok: false,
        code: "INVALID_BODY",
        error: "Unable to read request body.",
        retryable: false,
      },
      { status: 400 },
    );
  }

  if (Buffer.byteLength(rawText, "utf8") > MAX_REQUEST_BYTES) {
    return NextResponse.json(
      {
        ok: false,
        code: "PAYLOAD_TOO_LARGE",
        error: "Request payload exceeds the maximum allowed size.",
        retryable: false,
      },
      { status: 413 },
    );
  }

  let json: unknown;
  try {
    json = JSON.parse(rawText);
  } catch {
    return NextResponse.json(
      {
        ok: false,
        code: "INVALID_JSON",
        error: "Invalid JSON request payload.",
        retryable: false,
      },
      { status: 400 },
    );
  }

  const parsed = requestSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        code: "VALIDATION_ERROR",
        error: "Provide a valid YouTube playlist URL (maximum 2,048 characters).",
        retryable: false,
      },
      { status: 400 },
    );
  }

  let detected;
  try {
    detected = validateYouTubePlaylistUrl(parsed.data.url);
  } catch (error) {
    if (error instanceof YouTubeImportError) {
      return NextResponse.json(
        {
          ok: false,
          code: error.code,
          error: error.message,
          retryable: error.retryable,
        },
        { status: error.status },
      );
    }
    return NextResponse.json(
      {
        ok: false,
        code: "INVALID_URL",
        error: "Invalid YouTube playlist URL.",
        retryable: false,
      },
      { status: 400 },
    );
  }

  if (!isYouTubeApiConfigured()) {
    return NextResponse.json(
      {
        ok: false,
        code: "API_NOT_CONFIGURED",
        error:
          "Automatic YouTube playlist import is unavailable because YOUTUBE_API_KEY is not configured on the server.",
        retryable: false,
      },
      { status: 503 },
    );
  }

  // Enforce app-wide daily YouTube import quota (UTC day) across all users.
  const dailyLimit = getAccountLimits().youtubeDailyImportLimit;
  const dailyQuota = await checkRateLimit({
    namespace: "youtube-import-daily",
    identifier: `global:${getUtcDateKey()}`,
    limit: dailyLimit,
    windowMs: ONE_DAY_MS,
  });
  if (!dailyQuota.allowed) {
    if (dailyQuota.unavailable) {
      return createRateLimitErrorResponse(dailyQuota);
    }
    return NextResponse.json(
      {
        ok: false,
        code: "YOUTUBE_DAILY_LIMIT_REACHED",
        error: `CourseTrack has reached today's app-wide YouTube import limit (${dailyLimit} imports/day). Please try again after 00:00 UTC or add the course manually.`,
        retryable: true,
      },
      {
        status: 429,
        headers: {
          "Cache-Control": "no-store",
          "Retry-After": String(dailyQuota.retryAfterSeconds),
          "X-RateLimit-Limit": String(dailyQuota.limit),
          "X-RateLimit-Remaining": "0",
        },
      },
    );
  }

  try {
    const metadata = await fetchYouTubePlaylistMetadata(detected, {
      maxItems: MAX_YOUTUBE_PLAYLIST_ITEMS,
    });

    const payload = { ok: true as const, metadata };
    if (Buffer.byteLength(JSON.stringify(payload), "utf8") > MAX_RESPONSE_BYTES) {
      return NextResponse.json(
        {
          ok: false,
          code: "PAYLOAD_TOO_LARGE",
          error:
            "Imported playlist metadata exceeds the safe response size limit.",
          retryable: false,
        },
        { status: 413 },
      );
    }

    return NextResponse.json(payload);
  } catch (error) {
    if (error instanceof YouTubeImportError) {
      return NextResponse.json(
        {
          ok: false,
          code: error.code,
          error: error.message,
          retryable: error.retryable,
        },
        { status: error.status },
      );
    }

    return NextResponse.json(
      {
        ok: false,
        code: "UPSTREAM_ERROR",
        error: "Unable to retrieve playlist metadata from YouTube right now.",
        retryable: true,
      },
      { status: 502 },
    );
  }
}
