import { describe, expect, it } from "vitest";
import { vi } from "vitest";

vi.mock("server-only", () => ({}));

import { getGoogleAuthErrorMessage } from "@/lib/auth/oauth-errors";
import {
  getGoogleOAuthConfig,
  isGoogleAuthConfigured,
  validateProductionEnv,
} from "@/lib/env";

describe("Google OAuth config & error messages", () => {
  it("requires BOTH GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to enable Google login", () => {
    expect(getGoogleOAuthConfig({})).toBeNull();
    expect(isGoogleAuthConfigured({})).toBe(false);

    expect(
      getGoogleOAuthConfig({ GOOGLE_CLIENT_ID: "cid-only" }),
    ).toBeNull();
    expect(isGoogleAuthConfigured({ GOOGLE_CLIENT_ID: "cid-only" })).toBe(false);

    expect(
      getGoogleOAuthConfig({ GOOGLE_CLIENT_SECRET: "secret-only" }),
    ).toBeNull();
    expect(
      isGoogleAuthConfigured({ GOOGLE_CLIENT_SECRET: "secret-only" }),
    ).toBe(false);

    expect(
      getGoogleOAuthConfig({
        GOOGLE_CLIENT_ID: "cid",
        GOOGLE_CLIENT_SECRET: "secret",
      }),
    ).toEqual({ clientId: "cid", clientSecret: "secret" });
    expect(
      isGoogleAuthConfigured({
        GOOGLE_CLIENT_ID: "cid",
        GOOGLE_CLIENT_SECRET: "secret",
      }),
    ).toBe(true);
  });

  it("validateProductionEnv rejects a half-configured Google credential pair", () => {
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

    const onlyId = validateProductionEnv({
      ...baseEnv,
      GOOGLE_CLIENT_ID: "only-id",
    });
    expect(onlyId.ok).toBe(false);
    expect(
      onlyId.errors.some(
        (e) => e.includes("GOOGLE_CLIENT_ID") && e.includes("GOOGLE_CLIENT_SECRET"),
      ),
    ).toBe(true);

    const onlySecret = validateProductionEnv({
      ...baseEnv,
      GOOGLE_CLIENT_SECRET: "only-secret",
    });
    expect(onlySecret.ok).toBe(false);

    const both = validateProductionEnv({
      ...baseEnv,
      GOOGLE_CLIENT_ID: "valid-id",
      GOOGLE_CLIENT_SECRET: "valid-secret",
    });
    expect(both.ok).toBe(true);
  });

  it("maps OAuth error codes to clear, honest user messages", () => {
    expect(getGoogleAuthErrorMessage(null)).toBeNull();
    expect(getGoogleAuthErrorMessage("access_denied")).toMatch(/cancelled/i);
    expect(getGoogleAuthErrorMessage("signup_disabled")).toMatch(
      /public signup is disabled/i,
    );
    expect(getGoogleAuthErrorMessage("account_not_linked")).toMatch(
      /Connect Google account/i,
    );
    expect(getGoogleAuthErrorMessage("email_does_not_match")).toMatch(
      /does not match/i,
    );
    expect(
      getGoogleAuthErrorMessage("account_already_linked_to_different_user"),
    ).toMatch(/different CourseTrack account/i);
    expect(getGoogleAuthErrorMessage("unexpected_code")).toMatch(/email and password/i);
  });
});
