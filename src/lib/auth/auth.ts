import "server-only";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "@better-auth/prisma-adapter";
import { nextCookies } from "better-auth/next-js";
import type { PrismaClient } from "@/generated/prisma/client";
import {
  getAuthBaseUrl,
  getAuthSecret,
  getGoogleOAuthConfig,
  isPublicSignupEnabled,
} from "@/lib/env";
import { getPrisma } from "@/lib/server/db";

export const DEFAULT_SESSION_EXPIRES_IN_SECONDS = 60 * 60 * 24 * 7; // 7 days
export const DEFAULT_SESSION_UPDATE_AGE_SECONDS = 60 * 60 * 24; // 1 day

export interface GoogleProviderCredentials {
  clientId: string;
  clientSecret: string;
}

export interface CreateCourseTrackAuthOptions {
  secret?: string;
  baseURL?: string;
  disableSignUp?: boolean;
  sessionExpiresIn?: number;
  includeNextCookies?: boolean;
  google?: GoogleProviderCredentials | null;
}

/**
 * Creates a Better Auth instance bound to the given PrismaClient.
 * Parameterized so integration tests can verify disableSignUp, expiry,
 * sign-out, invalid credentials, and Google OAuth linking against coursetrack_test.
 */
export function createCourseTrackAuth(
  prisma: PrismaClient,
  options: CreateCourseTrackAuthOptions = {},
) {
  const baseURL = options.baseURL ?? getAuthBaseUrl();
  const disableSignUp = options.disableSignUp ?? !isPublicSignupEnabled();
  const googleCredentials =
    options.google === undefined ? getGoogleOAuthConfig() : options.google;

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
    ...(googleCredentials
      ? {
          socialProviders: {
            google: {
              clientId: googleCredentials.clientId,
              clientSecret: googleCredentials.clientSecret,
              // Never create a new account via Google when public signup is off.
              disableImplicitSignUp: disableSignUp,
              disableSignUp,
              // Request only basic profile and email access (no duplicates).
              disableDefaultScope: true,
              scope: ["openid", "email", "profile"],
              includeGrantedScopes: false,
            },
          },
        }
      : {}),
    account: {
      accountLinking: {
        enabled: true,
        // Never auto-link by email during OAuth sign-in; users explicitly connect
        // Google from Preferences while signed in, and both sides must be verified
        // before any email-based linking rule applies.
        disableImplicitLinking: true,
        requireLocalEmailVerified: true,
        allowDifferentEmails: false,
      },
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
