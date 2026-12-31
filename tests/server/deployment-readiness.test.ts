import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mockGetAuth = vi.fn();
const mockCheckDbHealth = vi.fn();

vi.mock("@/lib/auth/auth", () => ({
  getAuth: () => mockGetAuth(),
}));

vi.mock("@/lib/server/db", () => ({
  checkDatabaseHealth: () => mockCheckDbHealth(),
}));

import * as authRoute from "@/app/api/auth/[...all]/route";
import { validateProductionEnv } from "@/lib/env";
import {
  VERCEL_SAFE_REQUEST_BYTES,
  measureJsonBytes,
} from "@/lib/backup-format";
import { resetInMemoryRateLimitsForTests } from "@/lib/server/rate-limit";

describe("Phase 7H-1 deployment readiness", () => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalUpstashUrl = process.env.UPSTASH_REDIS_REST_URL;
  const originalUpstashToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  const originalAuthLimit = process.env.AUTH_RATE_LIMIT_PER_MIN;

  afterEach(() => {
    resetInMemoryRateLimitsForTests();
    vi.clearAllMocks();
    (process.env as Record<string, string | undefined>).NODE_ENV = originalNodeEnv;
    if (originalUpstashUrl === undefined) delete process.env.UPSTASH_REDIS_REST_URL;
    else process.env.UPSTASH_REDIS_REST_URL = originalUpstashUrl;
    if (originalUpstashToken === undefined) delete process.env.UPSTASH_REDIS_REST_TOKEN;
    else process.env.UPSTASH_REDIS_REST_TOKEN = originalUpstashToken;
    if (originalAuthLimit === undefined) delete process.env.AUTH_RATE_LIMIT_PER_MIN;
    else process.env.AUTH_RATE_LIMIT_PER_MIN = originalAuthLimit;
  });

  it("validateProductionEnv passes for valid Vercel + Neon + Upstash configuration", () => {
    const result = validateProductionEnv({
      VERCEL: "1",
      DATABASE_URL:
        "postgresql://user:pass@ep-demo-pooler.ap-southeast-1.aws.neon.tech/coursetrack?sslmode=require",
      DIRECT_URL:
        "postgresql://user:pass@ep-demo.ap-southeast-1.aws.neon.tech/coursetrack?sslmode=require",
      BETTER_AUTH_SECRET: "a".repeat(40),
      BETTER_AUTH_URL: "https://coursetrack.example.com",
      ALLOW_PUBLIC_SIGNUP: "false",
      STORAGE_MODE: "database",
      UPSTASH_REDIS_REST_URL: "https://demo.upstash.io",
      UPSTASH_REDIS_REST_TOKEN: "test-token",
    });

    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
  });

  it("validateProductionEnv catches missing/unsafe production settings without leaking secret values", () => {
    const shortSecret = "too-short-secret-value";
    const result = validateProductionEnv({
      VERCEL: "1",
      DATABASE_URL: "postgresql://user:pass@127.0.0.1:5434/coursetrack",
      BETTER_AUTH_SECRET: shortSecret,
      BETTER_AUTH_URL: "http://coursetrack.example.com",
      ALLOW_PUBLIC_SIGNUP: "true",
      STORAGE_MODE: "invalid-mode",
    });

    expect(result.ok).toBe(false);
    expect(result.errors.some((e) => e.includes("localhost"))).toBe(true);
    expect(result.errors.some((e) => e.includes("DIRECT_URL"))).toBe(true);
    expect(result.errors.some((e) => e.includes("BETTER_AUTH_SECRET"))).toBe(true);
    expect(result.errors.some((e) => e.includes("https://"))).toBe(true);
    expect(result.errors.some((e) => e.includes("UPSTASH_REDIS"))).toBe(true);
    expect(result.errors.some((e) => e.includes("STORAGE_MODE"))).toBe(true);
    expect(result.warnings.some((w) => w.includes("ALLOW_PUBLIC_SIGNUP"))).toBe(true);
    expect(result.errors.join(" ")).not.toContain(shortSecret);
  });

  it("warns when DATABASE_URL is unpooled or DIRECT_URL is pooled on Vercel", () => {
    const result = validateProductionEnv({
      VERCEL: "1",
      DATABASE_URL:
        "postgresql://user:pass@ep-demo.ap-southeast-1.aws.neon.tech/coursetrack?sslmode=require",
      DIRECT_URL:
        "postgresql://user:pass@ep-demo-pooler.ap-southeast-1.aws.neon.tech/coursetrack?sslmode=require",
      BETTER_AUTH_SECRET: "b".repeat(40),
      BETTER_AUTH_URL: "https://coursetrack.example.com",
      UPSTASH_REDIS_REST_URL: "https://demo.upstash.io",
      UPSTASH_REDIS_REST_TOKEN: "test-token",
    });

    expect(result.ok).toBe(true);
    expect(result.warnings).toHaveLength(2);
  });

  it("fails closed with 503 on login POST in production when Upstash Redis is missing", async () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    mockCheckDbHealth.mockResolvedValue({ ok: true, configured: true });

    const req = new Request("https://coursetrack.example.com/api/auth/sign-in/email", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-forwarded-for": "203.0.113.10",
      },
      body: JSON.stringify({ email: "a@b.com", password: "password123" }),
    });

    const res = await authRoute.POST(req);
    expect(res.status).toBe(503);
    const json = (await res.json()) as { code: string };
    expect(json.code).toBe("RATE_LIMITER_UNAVAILABLE");
    expect(mockGetAuth).not.toHaveBeenCalled();
  });

  it("rate-limits login POST requests in dev and returns 429 with Retry-After", async () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = "test";
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    process.env.AUTH_RATE_LIMIT_PER_MIN = "2";
    mockCheckDbHealth.mockResolvedValue({ ok: true, configured: true });
    mockGetAuth.mockReturnValue({
      handler: async () => new Response(JSON.stringify({ ok: false }), { status: 401 }),
    });

    const makeSignInReq = () =>
      new Request("http://localhost:3000/api/auth/sign-in/email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "198.51.100.7",
        },
        body: JSON.stringify({ email: "a@b.com", password: "wrong" }),
      });

    expect((await authRoute.POST(makeSignInReq())).status).toBe(401);
    expect((await authRoute.POST(makeSignInReq())).status).toBe(401);
    const limited = await authRoute.POST(makeSignInReq());
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("Retry-After"))).toBeGreaterThan(0);
  });

  it("measureJsonBytes accurately flags payloads exceeding Vercel's safe 4 MB threshold", () => {
    expect(measureJsonBytes({ a: "hello" })).toBe(13);
    expect(measureJsonBytes({ data: "x".repeat(VERCEL_SAFE_REQUEST_BYTES) })).toBeGreaterThan(
      VERCEL_SAFE_REQUEST_BYTES,
    );
  });
});
