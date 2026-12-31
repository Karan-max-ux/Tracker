import "server-only";
import { headers } from "next/headers";
import { getAuth } from "@/lib/auth/auth";
import { checkDatabaseHealth } from "@/lib/server/db";

export interface AuthenticatedSessionUser {
  id: string;
  name: string;
  email: string;
  image: string | null;
}

export type ServerSessionState =
  | {
      status: "authenticated";
      user: AuthenticatedSessionUser;
      sessionId: string;
      expiresAt: string;
    }
  | { status: "unauthenticated" }
  | { status: "db-unavailable" };

/**
 * Authoritative server-side session verification for Server Components and
 * layouts. Distinguishes a database outage from an unauthenticated visitor so
 * the app renders a clear error screen instead of a login redirect loop.
 */
export async function getServerSessionState(): Promise<ServerSessionState> {
  const health = await checkDatabaseHealth();
  if (!health.ok) {
    return { status: "db-unavailable" };
  }

  try {
    const auth = getAuth();
    const result = await auth.api.getSession({
      headers: await headers(),
    });

    if (!result?.user || !result.session) {
      return { status: "unauthenticated" };
    }

    return {
      status: "authenticated",
      user: {
        id: result.user.id,
        name: result.user.name,
        email: result.user.email,
        image: result.user.image ?? null,
      },
      sessionId: result.session.id,
      expiresAt:
        result.session.expiresAt instanceof Date
          ? result.session.expiresAt.toISOString()
          : String(result.session.expiresAt),
    };
  } catch {
    return { status: "db-unavailable" };
  }
}

/**
 * Validates that a post-login redirect target is a safe relative app path.
 */
export function sanitizeNextPath(raw: string | null | undefined): string {
  if (!raw) return "/dashboard";
  const trimmed = raw.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/login") ||
    trimmed.startsWith("/signup")
  ) {
    return "/dashboard";
  }
  return trimmed;
}
