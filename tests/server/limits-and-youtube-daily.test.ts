import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

let currentUser: { id: string; email: string; name: string } | null = {
  id: "user-1",
  email: "u1@example.com",
  name: "User One",
};

vi.mock("@/lib/server/request-security", () => ({
  assertSameOrigin: () => null,
  requireApiSession: async () =>
    currentUser
      ? { ok: true, user: currentUser, sessionId: `sess-${currentUser.id}` }
      : { ok: false, response: new Response(null, { status: 401 }) },
}));

const mockFetchMetadata = vi.fn();
vi.mock("@/lib/integrations/youtube-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/integrations/youtube-api")>(
    "@/lib/integrations/youtube-api",
  );
  return {
    ...actual,
    isYouTubeApiConfigured: () => true,
    fetchYouTubePlaylistMetadata: (...args: unknown[]) => mockFetchMetadata(...args),
  };
});

import * as youtubeRoute from "@/app/api/integrations/youtube/playlist/route";
import { getGoogleAuthErrorMessage } from "@/lib/auth/oauth-errors";
import { isGoogleSignupEnabled, validateProductionEnv } from "@/lib/env";
import {
  formatLimitMb,
  getAccountLimits,
  HARD_MAX_IMPORT_BYTES,
} from "@/lib/server/limits";
import { resetInMemoryRateLimitsForTests } from "@/lib/server/rate-limit";

describe("public signup config, limits & daily YouTube cap", () => {
  const originalDailyLimit = process.env.YOUTUBE_DAILY_IMPORT_LIMIT;

  beforeEach(() => {
    resetInMemoryRateLimitsForTests();
    mockFetchMetadata.mockReset();
    mockFetchMetadata.mockResolvedValue({
      playlistId: "PL1234567890",
      title: "Demo Playlist",
      channelTitle: "Demo Channel",
      description: "",
      itemCount: 1,
      lessons: [],
      warnings: [],
    });
    currentUser = { id: "user-1", email: "u1@example.com", name: "User One" };
  });

  afterEach(() => {
    if (originalDailyLimit === undefined) delete process.env.YOUTUBE_DAILY_IMPORT_LIMIT;
    else process.env.YOUTUBE_DAILY_IMPORT_LIMIT = originalDailyLimit;
  });

  it("defaults ALLOW_GOOGLE_SIGNUP to false and validates credentials when enabled", () => {
    expect(isGoogleSignupEnabled({})).toBe(false);
    expect(isGoogleSignupEnabled({ ALLOW_GOOGLE_SIGNUP: "false" })).toBe(false);
    expect(isGoogleSignupEnabled({ ALLOW_GOOGLE_SIGNUP: "TRUE" })).toBe(true);

    const baseEnv = {
      VERCEL: "1",
      DATABASE_URL:
        "postgresql://user:pass@ep-demo-pooler.ap-southeast-1.aws.neon.tech/coursetrack?sslmode=require",
      DIRECT_URL:
        "postgresql://user:pass@ep-demo.ap-southeast-1.aws.neon.tech/coursetrack?sslmode=require",
      BETTER_AUTH_SECRET: "a".repeat(40),
      BETTER_AUTH_URL: "https://coursetrack.example.com",
      UPSTASH_REDIS_REST_URL: "https://demo.upstash.io",
      UPSTASH_REDIS_REST_TOKEN: "tok",
    };

    const missingGoogle = validateProductionEnv({
      ...baseEnv,
      ALLOW_GOOGLE_SIGNUP: "true",
    });
    expect(missingGoogle.ok).toBe(false);
    expect(
      missingGoogle.errors.some((e) => e.includes("ALLOW_GOOGLE_SIGNUP")),
    ).toBe(true);

    const validGoogle = validateProductionEnv({
      ...baseEnv,
      ALLOW_GOOGLE_SIGNUP: "true",
      GOOGLE_CLIENT_ID: "cid",
      GOOGLE_CLIENT_SECRET: "sec",
    });
    expect(validGoogle.ok).toBe(true);
  });

  it("returns safe default limits and clamps IMPORT_MAX_BYTES ceiling", () => {
    const defaults = getAccountLimits({});
    expect(defaults.maxUsers).toBe(100);
    expect(defaults.maxCoursesPerUser).toBe(50);
    expect(defaults.maxModulesPerCourse).toBe(40);
    expect(defaults.maxLessonsPerCourse).toBe(500);
    expect(defaults.maxTasksPerUser).toBe(500);
    expect(defaults.maxStudySessionsPerUser).toBe(2000);
    expect(defaults.maxCommitmentsPerUser).toBe(100);
    expect(defaults.importMaxBytes).toBe(4 * 1024 * 1024);
    expect(defaults.youtubeDailyImportLimit).toBe(200);
    expect(formatLimitMb(defaults.importMaxBytes)).toBe("4 MB");

    const clamped = getAccountLimits({
      MAX_USERS: "25",
      IMPORT_MAX_BYTES: String(999 * 1024 * 1024),
      YOUTUBE_DAILY_IMPORT_LIMIT: "0",
    });
    expect(clamped.maxUsers).toBe(25);
    expect(clamped.importMaxBytes).toBe(HARD_MAX_IMPORT_BYTES);
    expect(clamped.youtubeDailyImportLimit).toBe(200);
  });

  it("maps user_limit_reached to a clear user-facing error message", () => {
    expect(getGoogleAuthErrorMessage("user_limit_reached")).toMatch(
      /maximum number of user accounts/i,
    );
  });

  it("enforces the app-wide daily YouTube import limit across different users", async () => {
    process.env.YOUTUBE_DAILY_IMPORT_LIMIT = "2";
    const makeReq = () =>
      new Request("http://localhost:3000/api/integrations/youtube/playlist", {
        method: "POST",
        headers: {
          Origin: "http://localhost:3000",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          url: "https://www.youtube.com/playlist?list=PL1234567890abcdef",
        }),
      });

    // User 1 succeeds
    currentUser = { id: "user-1", email: "u1@example.com", name: "User One" };
    const r1 = await youtubeRoute.POST(makeReq());
    expect(r1.status).toBe(200);

    // User 2 succeeds (2/2 app-wide)
    currentUser = { id: "user-2", email: "u2@example.com", name: "User Two" };
    const r2 = await youtubeRoute.POST(makeReq());
    expect(r2.status).toBe(200);

    // User 3 is blocked by the app-wide daily limit (does not call YouTube API)
    currentUser = { id: "user-3", email: "u3@example.com", name: "User Three" };
    const r3 = await youtubeRoute.POST(makeReq());
    expect(r3.status).toBe(429);
    const body = (await r3.json()) as { code: string; error: string };
    expect(body.code).toBe("YOUTUBE_DAILY_LIMIT_REACHED");
    expect(body.error).toMatch(/2 imports\/day/i);
    expect(mockFetchMetadata).toHaveBeenCalledTimes(2);
  });
});
