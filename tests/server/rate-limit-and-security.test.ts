import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mockCheckDatabaseHealth = vi.fn();
const mockGetSession = vi.fn();
const mockUpstashLimit = vi.fn();

vi.mock("@/lib/server/db", () => ({
  checkDatabaseHealth: () => mockCheckDatabaseHealth(),
}));

vi.mock("@/lib/auth/auth", () => ({
  getAuth: () => ({
    api: {
      getSession: (args: unknown) => mockGetSession(args),
    },
  }),
}));

vi.mock("@upstash/redis", () => ({
  Redis: class MockRedis {
    constructor(public config: unknown) {}
  },
}));

vi.mock("@upstash/ratelimit", () => {
  class MockRatelimit {
    static slidingWindow = vi.fn(() => "sliding-window");
    limit(key: string) {
      return mockUpstashLimit(key);
    }
  }
  return { Ratelimit: MockRatelimit };
});

const APP_ORIGIN = "http://localhost:3000";

function makeAssistantPost(
  body: unknown,
  headers: Record<string, string> = {},
): Request {
  return new Request(`${APP_ORIGIN}/api/assistant`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: APP_ORIGIN,
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  mockCheckDatabaseHealth.mockResolvedValue({ ok: true, configured: true });
  mockGetSession.mockResolvedValue({
    user: { id: "user-a", email: "a@coursetrack.local", name: "User A" },
    session: { id: "sess-a" },
  });
  mockUpstashLimit.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("assertSameOrigin & requireApiSession", () => {
  it("allows matching Origin or Referer and rejects cross-origin or missing headers with 403", async () => {
    vi.stubEnv("BETTER_AUTH_URL", APP_ORIGIN);
    const { assertSameOrigin } = await import("@/lib/server/request-security");

    expect(
      assertSameOrigin(
        new Request(`${APP_ORIGIN}/api/assistant`, {
          method: "POST",
          headers: { Origin: APP_ORIGIN },
        }),
      ),
    ).toBeNull();

    expect(
      assertSameOrigin(
        new Request(`${APP_ORIGIN}/api/assistant`, {
          method: "POST",
          headers: { Referer: `${APP_ORIGIN}/assistant` },
        }),
      ),
    ).toBeNull();

    const noHeaders = assertSameOrigin(
      new Request(`${APP_ORIGIN}/api/assistant`, { method: "POST" }),
    );
    expect(noHeaders?.status).toBe(403);

    const badOrigin = assertSameOrigin(
      new Request(`${APP_ORIGIN}/api/assistant`, {
        method: "POST",
        headers: { Origin: "https://attacker.example" },
      }),
    );
    expect(badOrigin?.status).toBe(403);

    const malformedOrigin = assertSameOrigin(
      new Request(`${APP_ORIGIN}/api/assistant`, {
        method: "POST",
        headers: { Origin: "not-a-url" },
      }),
    );
    expect(malformedOrigin?.status).toBe(403);

    const badReferer = assertSameOrigin(
      new Request(`${APP_ORIGIN}/api/assistant`, {
        method: "POST",
        headers: { Referer: "https://attacker.example/page" },
      }),
    );
    expect(badReferer?.status).toBe(403);
  });

  it("returns 503 when DB is down, 401 when unauthenticated, and user when valid", async () => {
    const { requireApiSession } = await import("@/lib/server/request-security");

    mockCheckDatabaseHealth.mockResolvedValueOnce({
      ok: false,
      configured: true,
    });
    const dbDown = await requireApiSession(
      new Request(`${APP_ORIGIN}/api/assistant`, { method: "POST" }),
    );
    expect(dbDown.ok).toBe(false);
    if (!dbDown.ok) expect(dbDown.response.status).toBe(503);

    mockGetSession.mockResolvedValueOnce(null);
    const unauth = await requireApiSession(
      new Request(`${APP_ORIGIN}/api/assistant`, { method: "POST" }),
    );
    expect(unauth.ok).toBe(false);
    if (!unauth.ok) expect(unauth.response.status).toBe(401);

    const valid = await requireApiSession(
      new Request(`${APP_ORIGIN}/api/assistant`, { method: "POST" }),
    );
    expect(valid.ok).toBe(true);
    if (valid.ok) expect(valid.user.id).toBe("user-a");
  });
});

describe("checkRateLimit (Upstash mocked + in-memory + prod fail-closed)", () => {
  it("uses Upstash when configured and fails closed if Upstash throws", async () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://mock-redis.upstash.io");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "mock-token-value");
    const rl = await import("@/lib/server/rate-limit");
    rl.resetInMemoryRateLimitsForTests();

    mockUpstashLimit.mockResolvedValueOnce({
      success: true,
      limit: 20,
      remaining: 19,
      reset: Date.now() + 60_000,
    });
    const ok = await rl.checkRateLimit({
      namespace: "assistant",
      identifier: "user:u1",
      limit: 20,
    });
    expect(ok.allowed).toBe(true);
    expect(ok.backend).toBe("upstash");
    expect(mockUpstashLimit).toHaveBeenCalledWith("user:u1");

    mockUpstashLimit.mockResolvedValueOnce({
      success: false,
      limit: 20,
      remaining: 0,
      reset: Date.now() + 12_000,
    });
    const blocked = await rl.checkRateLimit({
      namespace: "assistant",
      identifier: "user:u1",
      limit: 20,
    });
    expect(blocked.allowed).toBe(false);
    const blockedResp = rl.createRateLimitErrorResponse(blocked);
    expect(blockedResp.status).toBe(429);
    expect(Number(blockedResp.headers.get("Retry-After"))).toBeGreaterThanOrEqual(1);

    mockUpstashLimit.mockRejectedValueOnce(new Error("redis connection lost"));
    const outage = await rl.checkRateLimit({
      namespace: "assistant",
      identifier: "user:u1",
      limit: 20,
    });
    expect(outage.allowed).toBe(false);
    expect(outage.unavailable).toBe(true);
    expect(rl.createRateLimitErrorResponse(outage).status).toBe(503);
  });

  it("fails closed in production when Upstash env vars are missing", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
    const rl = await import("@/lib/server/rate-limit");
    rl.resetInMemoryRateLimitsForTests();

    const result = await rl.checkRateLimit({
      namespace: "assistant",
      identifier: "user:u1",
      limit: 20,
    });
    expect(result.allowed).toBe(false);
    expect(result.unavailable).toBe(true);
    expect(rl.createRateLimitErrorResponse(result).status).toBe(503);
  });
});

describe("POST /api/assistant route security & mocked OpenAI", () => {
  it("enforces origin (403), auth (401), DB-down (503), per-user rate limit (429), and mocked OpenAI (200)", async () => {
    vi.stubEnv("BETTER_AUTH_URL", APP_ORIGIN);
    vi.stubEnv("OPENAI_API_KEY", "sk-mock-secret-never-leak");
    vi.stubEnv("ASSISTANT_RATE_LIMIT_PER_MIN", "2");
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            choices: [{ message: { content: "Mocked assistant reply." } }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );

    vi.resetModules();
    const rl = await import("@/lib/server/rate-limit");
    rl.resetInMemoryRateLimitsForTests();
    const route = await import("@/app/api/assistant/route");

    const payload = {
      messages: [{ role: "user", content: "Plan my study session" }],
      includeContext: false,
      context: null,
    };

    const crossOrigin = await route.POST(
      makeAssistantPost(payload, { Origin: "https://evil.example" }),
    );
    expect(crossOrigin.status).toBe(403);

    const missingOrigin = await route.POST(
      new Request(`${APP_ORIGIN}/api/assistant`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }),
    );
    expect(missingOrigin.status).toBe(403);

    mockGetSession.mockResolvedValueOnce(null);
    const unauth = await route.POST(makeAssistantPost(payload));
    expect(unauth.status).toBe(401);

    mockCheckDatabaseHealth.mockResolvedValueOnce({
      ok: false,
      configured: true,
    });
    const dbDown = await route.POST(makeAssistantPost(payload));
    expect(dbDown.status).toBe(503);

    const ok1 = await route.POST(makeAssistantPost(payload));
    const text1 = await ok1.text();
    expect(ok1.status).toBe(200);
    expect(text1).not.toContain("sk-mock-secret-never-leak");
    expect(JSON.parse(text1).reply.content).toBe("Mocked assistant reply.");

    const ok2 = await route.POST(makeAssistantPost(payload));
    expect(ok2.status).toBe(200);

    const limited = await route.POST(makeAssistantPost(payload));
    expect(limited.status).toBe(429);
    expect(limited.headers.get("Retry-After")).toBeTruthy();
    expect((await limited.json()).code).toBe("RATE_LIMITED");
  });
});
