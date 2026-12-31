import { getSessionCookie } from "better-auth/cookies";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const PROTECTED_PREFIXES = [
  "/dashboard",
  "/courses",
  "/calendar",
  "/tasks",
  "/analytics",
  "/assistant",
  "/settings",
];

function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/**
 * Next.js 16 optimistic proxy redirect only.
 *
 * IMPORTANT:
 * - Cookie presence does NOT validate session revocation or expiry.
 * - Real DB-backed session verification runs in src/app/(app)/layout.tsx via
 *   getServerSessionState().
 * - /login and /signup are never redirected away here so stale cookies or a
 *   database outage cannot trigger a redirect loop.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (!isProtectedPath(pathname)) {
    return NextResponse.next();
  }

  const sessionCookie = getSessionCookie(request);
  if (!sessionCookie) {
    const loginUrl = new URL("/login", request.url);
    const nextPath = `${pathname}${search}`;
    if (nextPath !== "/dashboard") {
      loginUrl.searchParams.set("next", nextPath);
    }
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/courses/:path*",
    "/calendar/:path*",
    "/tasks/:path*",
    "/analytics/:path*",
    "/assistant/:path*",
    "/settings/:path*",
  ],
};
