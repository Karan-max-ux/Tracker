import "server-only";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "@better-auth/prisma-adapter";
import { nextCookies } from "better-auth/next-js";
import type { PrismaClient } from "@/generated/prisma/client";
import {
  getAuthBaseUrl,
  getAuthSecret,
  isPublicSignupEnabled,
} from "@/lib/env";
import { getPrisma } from "@/lib/server/db";

export const DEFAULT_SESSION_EXPIRES_IN_SECONDS = 60 * 60 * 24 * 7; // 7 days
export const DEFAULT_SESSION_UPDATE_AGE_SECONDS = 60 * 60 * 24; // 1 day

export interface CreateCourseTrackAuthOptions {
  secret?: string;
  baseURL?: string;
  disableSignUp?: boolean;
  sessionExpiresIn?: number;
  includeNextCookies?: boolean;
}

/**
 * Creates a Better Auth instance bound to the given PrismaClient.
 * Parameterized so integration tests can verify disableSignUp, expiry,
 * sign-out, and invalid credentials against coursetrack_test.
 */
export function createCourseTrackAuth(
  prisma: PrismaClient,
  options: CreateCourseTrackAuthOptions = {},
) {
  const baseURL = options.baseURL ?? getAuthBaseUrl();
  const disableSignUp = options.disableSignUp ?? !isPublicSignupEnabled();

  return betterAuth({
    database: prismaAdapter(prisma, {
      provider: "postgresql",
    }),
    secret: options.secret ?? getAuthSecret(),
    baseURL,
    trustedOrigins: [baseURL],
    emailAndPassword: {
      enabled: true,
      disableSignUp,
      minPasswordLength: 8,
      maxPasswordLength: 128,
    },
    session: {
      expiresIn:
        options.sessionExpiresIn ?? DEFAULT_SESSION_EXPIRES_IN_SECONDS,
      updateAge: DEFAULT_SESSION_UPDATE_AGE_SECONDS,
    },
    // Disable Better Auth's per-instance in-memory limiter; auth POST endpoints
    // are rate-limited through the shared Upstash Redis limiter in
    // src/app/api/auth/[...all]/route.ts (fail-closed 503 in prod without Redis).
    rateLimit: {
      enabled: false,
    },
    advanced: {
      // Enable Secure cookies whenever the configured baseURL uses HTTPS.
      // Using baseURL (not only NODE_ENV) keeps local `next start` on http://localhost working
      // while ensuring all HTTPS deployments set Secure cookies.
      useSecureCookies: baseURL.startsWith("https://"),
    },
    plugins: options.includeNextCookies === false ? [] : [nextCookies()],
  });
}

export type CourseTrackAuth = ReturnType<typeof createCourseTrackAuth>;

const globalForAuth = globalThis as unknown as {
  coursetrackAuth?: CourseTrackAuth;
};

/**
 * Returns a lazy singleton Better Auth instance for Next.js runtime routes and
 * Server Components. Never connects or throws during module import/build.
 */
export function getAuth(): CourseTrackAuth {
  if (!globalForAuth.coursetrackAuth) {
    globalForAuth.coursetrackAuth = createCourseTrackAuth(getPrisma());
  }
  return globalForAuth.coursetrackAuth;
}
