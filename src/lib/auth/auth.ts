import "server-only";
import { APIError, betterAuth } from "better-auth";
import { prismaAdapter } from "@better-auth/prisma-adapter";
import { nextCookies } from "better-auth/next-js";
import type { PrismaClient } from "@/generated/prisma/client";
import {
  getAuthBaseUrl,
  getAuthSecret,
  getGoogleOAuthConfig,
  isGoogleSignupEnabled,
  isPublicSignupEnabled,
} from "@/lib/env";
import { getPrisma } from "@/lib/server/db";
import { getAccountLimits } from "@/lib/server/limits";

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
  allowGoogleSignUp?: boolean;
  maxUsers?: number;
  sessionExpiresIn?: number;
  includeNextCookies?: boolean;
  google?: GoogleProviderCredentials | null;
}

/**
 * Creates a Better Auth instance bound to the given PrismaClient.
 * Parameterized so integration tests can verify disableSignUp, Google-only
 * signup, MAX_USERS enforcement, expiry, sign-out, invalid credentials, and
 * Google OAuth linking against coursetrack_test.
 */
export function createCourseTrackAuth(
  prisma: PrismaClient,
  options: CreateCourseTrackAuthOptions = {},
) {
  const baseURL = options.baseURL ?? getAuthBaseUrl();
  const disableEmailSignUp = options.disableSignUp ?? !isPublicSignupEnabled();
  const allowGoogleSignUp = options.allowGoogleSignUp ?? isGoogleSignupEnabled();
  const disableGoogleSignUp = disableEmailSignUp && !allowGoogleSignUp;
  const maxUsers = options.maxUsers ?? getAccountLimits().maxUsers;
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
      // Email/password signup stays off unless ALLOW_PUBLIC_SIGNUP=true.
      disableSignUp: disableEmailSignUp,
      minPasswordLength: 8,
      maxPasswordLength: 128,
    },
    ...(googleCredentials
      ? {
          socialProviders: {
            google: {
              clientId: googleCredentials.clientId,
              clientSecret: googleCredentials.clientSecret,
              // Allow new accounts through Google only when ALLOW_GOOGLE_SIGNUP=true
              // (or ALLOW_PUBLIC_SIGNUP=true).
              disableImplicitSignUp: disableGoogleSignUp,
              disableSignUp: disableGoogleSignUp,
              // Request only basic profile and email access (no duplicates).
              disableDefaultScope: true,
              scope: ["openid", "email", "profile"],
              includeGrantedScopes: false,
            },
          },
        }
      : {}),
    databaseHooks: {
      user: {
        create: {
          before: async () => {
            const currentUserCount = await prisma.user.count();
            if (currentUserCount >= maxUsers) {
              throw new APIError("FORBIDDEN", {
                code: "user_limit_reached",
                message: `CourseTrack has reached its maximum capacity of ${maxUsers} user accounts. New signups are currently paused.`,
              });
            }
          },
        },
      },
    },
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
