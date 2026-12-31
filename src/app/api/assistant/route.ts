import { NextResponse } from "next/server";
import { z } from "zod";
import { isOpenAIConfigured, openAIProvider } from "@/lib/ai/openai-provider";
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

const MAX_REQUEST_BYTES = 64 * 1024;
const DEFAULT_RATE_LIMIT_PER_MIN = 20;

const messageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().trim().min(1).max(2000),
});

const requestSchema = z.object({
  messages: z.array(messageSchema).min(1).max(12),
  includeContext: z.boolean(),
  context: z.record(z.string(), z.unknown()).nullable().optional(),
});

export async function GET() {
  const openaiConfigured = isOpenAIConfigured();
  return NextResponse.json({
    openaiConfigured,
    activeMode: openaiConfigured ? "openai" : "local-fallback",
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
    process.env.ASSISTANT_RATE_LIMIT_PER_MIN,
    DEFAULT_RATE_LIMIT_PER_MIN,
  );
  const rateLimit = await checkRateLimit({
    namespace: "assistant",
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
      { ok: false, code: "INVALID_BODY", error: "Unable to read request body." },
      { status: 400 },
    );
  }

  if (Buffer.byteLength(rawText, "utf8") > MAX_REQUEST_BYTES) {
    return NextResponse.json(
      { ok: false, code: "PAYLOAD_TOO_LARGE", error: "Request payload exceeds limit." },
      { status: 413 },
    );
  }

  let json: unknown;
  try {
    json = JSON.parse(rawText);
  } catch {
    return NextResponse.json(
      { ok: false, code: "INVALID_JSON", error: "Invalid JSON payload." },
      { status: 400 },
    );
  }

  const parsed = requestSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, code: "VALIDATION_ERROR", error: "Invalid assistant request format." },
      { status: 400 },
    );
  }

  if (!isOpenAIConfigured()) {
    return NextResponse.json(
      {
        ok: false,
        code: "AI_NOT_CONFIGURED",
        error: "External AI provider is not configured.",
      },
      { status: 503 },
    );
  }

  try {
    const reply = await openAIProvider.generateReply({
      messages: parsed.data.messages,
      includeContext: parsed.data.includeContext,
      context: parsed.data.includeContext
        ? ((parsed.data.context as unknown as import("@/types/assistant").AssistantContextPayload) ??
          null)
        : null,
    });

    return NextResponse.json({ ok: true, reply });
  } catch {
    return NextResponse.json(
      {
        ok: false,
        code: "PROVIDER_ERROR",
        error: "The external AI provider could not complete this request.",
      },
      { status: 502 },
    );
  }
}
