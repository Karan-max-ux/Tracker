import "server-only";
import { NextResponse } from "next/server";
import { getAuth } from "@/lib/auth/auth";
import { getAuthBaseUrl } from "@/lib/env";
import { checkDatabaseHealth } from "@/lib/server/db";

export interface ApiAuthenticatedUser {
  id: string;
  email: string;
  name: string;
}

export type ApiSessionCheckResult =
  | { ok: true; user: ApiAuthenticatedUser; sessionId: string }
  | { ok: false; response: NextResponse };

function normalizeOrigin(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

/**
 * Verifies that a state-changing or cost-bearing request originates from the
 * configured app origin (BETTER_AUTH_URL). Rejects cross-origin requests and
 * requests with neither a valid Origin nor Referer header with HTTP 403.
 */
export function assertSameOrigin(req: Request): NextResponse | null {
  const allowedOrigin = normalizeOrigin(getAuthBaseUrl());
  if (!allowedOrigin) {
    return NextResponse.json(
      {
        ok: false,
        code: "FORBIDDEN_ORIGIN",
        error: "Server origin configuration is invalid.",
        retryable: false,
      },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  const originHeader = req.headers.get("origin");
  if (originHeader !== null) {
    const requestOrigin = normalizeOrigin(originHeader);
    if (!requestOrigin || requestOrigin !== allowedOrigin) {
      return NextResponse.json(
        {
          ok: false,
          code: "FORBIDDEN_ORIGIN",
          error: "Cross-origin requests are not allowed.",
          retryable: false,
        },
        { status: 403, headers: { "Cache-Control": "no-store" } },
      );
    }
    return null;
  }

  const refererHeader = req.headers.get("referer");
  if (refererHeader !== null) {
    const refererOrigin = normalizeOrigin(refererHeader);
    if (!refererOrigin || refererOrigin !== allowedOrigin) {
      return NextResponse.json(
        {
          ok: false,
          code: "FORBIDDEN_ORIGIN",
          error: "Cross-origin requests are not allowed.",
          retryable: false,
        },
        { status: 403, headers: { "Cache-Control": "no-store" } },
      );
    }
    return null;
  }

  return NextResponse.json(
    {
      ok: false,
      code: "FORBIDDEN_ORIGIN",
      error: "Request origin could not be verified.",
      retryable: false,
    },
    { status: 403, headers: { "Cache-Control": "no-store" } },
  );
}

/**
 * Authoritative DB-backed session check for API route handlers.
 * Returns 503 when PostgreSQL is unavailable and 401 when unauthenticated.
 */
export async function requireApiSession(
  req: Request,
): Promise<ApiSessionCheckResult> {
  const health = await checkDatabaseHealth();
  if (!health.ok) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          ok: false,
          code: "DATABASE_UNAVAILABLE",
          error: "Database is currently unavailable. Please try again later.",
          retryable: true,
        },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      ),
    };
  }

  try {
    const session = await getAuth().api.getSession({ headers: req.headers });
    if (!session?.user || !session.session) {
      return {
        ok: false,
        response: NextResponse.json(
          {
            ok: false,
            code: "UNAUTHORIZED",
            error: "Please sign in to continue.",
            retryable: false,
          },
          { status: 401, headers: { "Cache-Control": "no-store" } },
        ),
      };
    }

    return {
      ok: true,
      user: {
        id: session.user.id,
        email: session.user.email,
        name: session.user.name,
      },
      sessionId: session.session.id,
    };
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        {
          ok: false,
          code: "DATABASE_UNAVAILABLE",
          error: "Authentication service is temporarily unavailable.",
          retryable: true,
        },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      ),
    };
  }
}
