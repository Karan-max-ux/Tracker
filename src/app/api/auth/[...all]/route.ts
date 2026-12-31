import { toNextJsHandler } from "better-auth/next-js";
import { NextResponse } from "next/server";
import { getAuth } from "@/lib/auth/auth";
import { checkDatabaseHealth } from "@/lib/server/db";
import {
  checkRateLimit,
  createRateLimitErrorResponse,
  parsePositiveRateLimit,
} from "@/lib/server/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DEFAULT_AUTH_RATE_LIMIT_PER_MIN = 10;

const RATE_LIMITED_AUTH_PATHS = [
  "/api/auth/sign-in",
  "/api/auth/sign-up",
  "/api/auth/forget-password",
  "/api/auth/request-password-reset",
  "/api/auth/reset-password",
];

function shouldRateLimitAuthPost(pathname: string): boolean {
  const normalized = pathname.toLowerCase();
  return RATE_LIMITED_AUTH_PATHS.some(
    (prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`),
  );
}

function getClientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const firstHop = forwarded.split(",")[0]?.trim();
    if (firstHop) return firstHop.slice(0, 64);
  }
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp.slice(0, 64);
  return "unknown";
}

async function handleAuthRequest(req: Request): Promise<Response> {
  if (req.method === "POST") {
    const url = new URL(req.url);
    if (shouldRateLimitAuthPost(url.pathname)) {
      const limit = parsePositiveRateLimit(
        process.env.AUTH_RATE_LIMIT_PER_MIN,
        DEFAULT_AUTH_RATE_LIMIT_PER_MIN,
      );
      const rateLimit = await checkRateLimit({
        namespace: "auth",
        identifier: `ip:${getClientIp(req)}`,
        limit,
      });
      if (!rateLimit.allowed) {
        return createRateLimitErrorResponse(rateLimit);
      }
    }
  }

  const health = await checkDatabaseHealth();
  if (!health.ok) {
    return NextResponse.json(
      {
        error: "Database is currently unavailable. Please try again later.",
        code: "DATABASE_UNAVAILABLE",
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const handlers = toNextJsHandler(getAuth().handler);
    if (req.method === "GET") {
      return await handlers.GET(req);
    }
    return await handlers.POST(req);
  } catch {
    return NextResponse.json(
      {
        error: "Authentication service is temporarily unavailable.",
        code: "AUTH_UNAVAILABLE",
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}

export async function GET(req: Request): Promise<Response> {
  return handleAuthRequest(req);
}

export async function POST(req: Request): Promise<Response> {
  return handleAuthRequest(req);
}
