import { NextResponse } from "next/server";
import { z } from "zod";
import {
  MAX_YOUTUBE_PLAYLIST_ITEMS,
  YouTubeImportError,
  fetchYouTubePlaylistMetadata,
  isYouTubeApiConfigured,
  validateYouTubePlaylistUrl,
} from "@/lib/integrations/youtube-api";

export const runtime = "nodejs";

const MAX_REQUEST_BYTES = 8 * 1024;
const MAX_RESPONSE_BYTES = 512 * 1024;
const RATE_LIMIT_WINDOW_MS = 60_000;
const DEFAULT_RATE_LIMIT_PER_MIN = 15;

const requestSchema = z.object({
  url: z.string().trim().min(1).max(2048),
});

/**
 * Simple single-instance sliding-window rate limiter matching /api/assistant.
 * Limitation: state is stored in process memory and is not shared across
 * serverless or multi-instance deployments. Replace with Redis/Upstash in Phase 7.
 */
const requestBuckets = new Map<string, number[]>();

function isRateLimited(clientKey: string): boolean {
  const limitRaw = Number(process.env.YOUTUBE_IMPORT_RATE_LIMIT_PER_MIN);
  const limit =
    Number.isFinite(limitRaw) && limitRaw > 0
      ? Math.floor(limitRaw)
      : DEFAULT_RATE_LIMIT_PER_MIN;
  const now = Date.now();
  const windowStart = now - RATE_LIMIT_WINDOW_MS;
  const existing = (requestBuckets.get(clientKey) ?? []).filter(
    (timestamp) => timestamp > windowStart,
  );
  if (existing.length >= limit) {
    requestBuckets.set(clientKey, existing);
    return true;
  }
  existing.push(now);
  requestBuckets.set(clientKey, existing);
  return false;
}

export async function GET() {
  return NextResponse.json({
    configured: isYouTubeApiConfigured(),
    maxItems: MAX_YOUTUBE_PLAYLIST_ITEMS,
  });
}

export async function POST(req: Request) {
  const forwarded = req.headers.get("x-forwarded-for");
  const clientKey = forwarded?.split(",")[0]?.trim() || "local";

  if (isRateLimited(clientKey)) {
    return NextResponse.json(
      {
        ok: false,
        code: "RATE_LIMITED",
        error: "Too many import requests. Please wait a moment and try again.",
        retryable: true,
      },
      { status: 429 },
    );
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
