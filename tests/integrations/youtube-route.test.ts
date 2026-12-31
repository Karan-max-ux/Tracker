import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mockCheckDatabaseHealth = vi.fn();
const mockGetSession = vi.fn();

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

const SAMPLE_PLAYLIST_ID = "PLillGF-RfqbY3c2r0htQyVbDJJoBFE6Rb";
const SAMPLE_PLAYLIST_URL = `https://www.youtube.com/playlist?list=${SAMPLE_PLAYLIST_ID}`;
const FAKE_KEY = "AIzaSyROUTE_SECRET_KEY_DO_NOT_LEAK";
const APP_ORIGIN = "http://localhost:3000";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function loadFreshRoute() {
  vi.resetModules();
  const rateLimit = await import("@/lib/server/rate-limit");
  rateLimit.resetInMemoryRateLimitsForTests();
  return import("@/app/api/integrations/youtube/playlist/route");
}

function makePostRequest(
  body: string,
  headers: Record<string, string> = {},
): Request {
  return new Request(`${APP_ORIGIN}/api/integrations/youtube/playlist`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: APP_ORIGIN,
      ...headers,
    },
    body,
  });
}

beforeEach(() => {
  mockCheckDatabaseHealth.mockResolvedValue({ ok: true, configured: true });
  mockGetSession.mockResolvedValue({
    user: { id: "user-1", email: "user1@coursetrack.local", name: "User One" },
    session: { id: "sess-1" },
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("/api/integrations/youtube/playlist route handler", () => {
  it("GET reports configuration status honestly without exposing secrets", async () => {
    vi.stubEnv("YOUTUBE_API_KEY", "");
    const route = await loadFreshRoute();
    const res = await route.GET();
    const data = await res.json();
    expect(res.status).toBe(200);
    expect(data).toEqual({ configured: false, maxItems: 200 });

    vi.stubEnv("YOUTUBE_API_KEY", FAKE_KEY);
    const res2 = await route.GET();
    const text2 = await res2.text();
    expect(JSON.parse(text2)).toEqual({ configured: true, maxItems: 200 });
    expect(text2).not.toContain(FAKE_KEY);
  });

  it("POST rejects missing or cross-origin requests with 403", async () => {
    const route = await loadFreshRoute();

    const noOrigin = await route.POST(
      new Request(`${APP_ORIGIN}/api/integrations/youtube/playlist`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: SAMPLE_PLAYLIST_URL }),
      }),
    );
    expect(noOrigin.status).toBe(403);

    const crossOrigin = await route.POST(
      makePostRequest(JSON.stringify({ url: SAMPLE_PLAYLIST_URL }), {
        Origin: "https://evil.example",
      }),
    );
    expect(crossOrigin.status).toBe(403);
  });

  it("POST returns 401 when unauthenticated and 503 when database is down", async () => {
    const route = await loadFreshRoute();

    mockGetSession.mockResolvedValueOnce(null);
    const unauth = await route.POST(
      makePostRequest(JSON.stringify({ url: SAMPLE_PLAYLIST_URL })),
    );
    expect(unauth.status).toBe(401);

    mockCheckDatabaseHealth.mockResolvedValueOnce({
      ok: false,
      configured: true,
    });
    const dbDown = await route.POST(
      makePostRequest(JSON.stringify({ url: SAMPLE_PLAYLIST_URL })),
    );
    expect(dbDown.status).toBe(503);
    expect((await dbDown.json()).code).toBe("DATABASE_UNAVAILABLE");
  });

  it("POST returns 503 API_NOT_CONFIGURED when YOUTUBE_API_KEY is absent", async () => {
    vi.stubEnv("YOUTUBE_API_KEY", "");
    const route = await loadFreshRoute();
    const res = await route.POST(
      makePostRequest(JSON.stringify({ url: SAMPLE_PLAYLIST_URL })),
    );
    const data = await res.json();
    expect(res.status).toBe(503);
    expect(data.ok).toBe(false);
    expect(data.code).toBe("API_NOT_CONFIGURED");
  });

  it("POST validates JSON, request size limits, video-only URLs, and malicious URLs", async () => {
    vi.stubEnv("YOUTUBE_API_KEY", FAKE_KEY);
    const route = await loadFreshRoute();

    const badJson = await route.POST(makePostRequest("{invalid"));
    expect(badJson.status).toBe(400);

    const oversized = await route.POST(
      makePostRequest(JSON.stringify({ url: "a".repeat(9000) })),
    );
    expect(oversized.status).toBe(413);

    const singleVideo = await route.POST(
      makePostRequest(
        JSON.stringify({ url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" }),
      ),
    );
    expect(singleVideo.status).toBe(400);
    expect((await singleVideo.json()).code).toBe("NOT_A_PLAYLIST_URL");

    const lookalike = await route.POST(
      makePostRequest(
        JSON.stringify({
          url: `https://youtube.com.evil.example/playlist?list=${SAMPLE_PLAYLIST_ID}`,
        }),
      ),
    );
    expect(lookalike.status).toBe(400);
    expect((await lookalike.json()).code).toBe("NOT_A_PLAYLIST_URL");

    const badProtocol = await route.POST(
      makePostRequest(JSON.stringify({ url: "javascript:alert(1)" })),
    );
    expect(badProtocol.status).toBe(400);
    expect((await badProtocol.json()).code).toBe("INVALID_URL");
  });

  it("POST returns imported metadata on success and never exposes YOUTUBE_API_KEY", async () => {
    vi.stubEnv("YOUTUBE_API_KEY", FAKE_KEY);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request) => {
        const url = new URL(String(input));
        if (url.pathname.endsWith("/playlists")) {
          return jsonResponse({
            items: [
              {
                id: SAMPLE_PLAYLIST_ID,
                snippet: { title: "Demo Playlist", channelTitle: "Demo" },
              },
            ],
          });
        }
        if (url.pathname.endsWith("/playlistItems")) {
          return jsonResponse({
            items: [
              {
                snippet: { title: "Intro Video", position: 0 },
                contentDetails: { videoId: "vid000001" },
                status: { privacyStatus: "public" },
              },
            ],
          });
        }
        if (url.pathname.endsWith("/videos")) {
          return jsonResponse({
            items: [
              {
                id: "vid000001",
                contentDetails: { duration: "PT12M0S" },
                status: { privacyStatus: "public" },
              },
            ],
          });
        }
        return jsonResponse({}, 404);
      }),
    );

    const route = await loadFreshRoute();
    const res = await route.POST(
      makePostRequest(JSON.stringify({ url: SAMPLE_PLAYLIST_URL })),
    );
    const raw = await res.text();
    const data = JSON.parse(raw);

    expect(res.status).toBe(200);
    expect(data.ok).toBe(true);
    expect(data.metadata.title).toBe("Demo Playlist");
    expect(data.metadata.modules[0].lessons).toHaveLength(1);
    expect(raw).not.toContain(FAKE_KEY);
  });

  it("POST enforces per-user sliding-window rate limiting with Retry-After", async () => {
    vi.stubEnv("YOUTUBE_API_KEY", "");
    vi.stubEnv("YOUTUBE_IMPORT_RATE_LIMIT_PER_MIN", "2");
    const route = await loadFreshRoute();

    const r1 = await route.POST(
      makePostRequest(JSON.stringify({ url: SAMPLE_PLAYLIST_URL })),
    );
    const r2 = await route.POST(
      makePostRequest(JSON.stringify({ url: SAMPLE_PLAYLIST_URL })),
    );
    const r3 = await route.POST(
      makePostRequest(JSON.stringify({ url: SAMPLE_PLAYLIST_URL })),
    );

    expect(r1.status).toBe(503);
    expect(r2.status).toBe(503);
    expect(r3.status).toBe(429);
    expect(r3.headers.get("Retry-After")).toBeTruthy();
    expect(r3.headers.get("X-RateLimit-Limit")).toBe("2");
    expect(r3.headers.get("X-RateLimit-Remaining")).toBe("0");
    expect((await r3.json()).code).toBe("RATE_LIMITED");

    // Different user has an independent bucket
    mockGetSession.mockResolvedValueOnce({
      user: { id: "user-2", email: "user2@coursetrack.local", name: "User Two" },
      session: { id: "sess-2" },
    });
    const rUser2 = await route.POST(
      makePostRequest(JSON.stringify({ url: SAMPLE_PLAYLIST_URL })),
    );
    expect(rUser2.status).toBe(503); // Not rate-limited (hits API_NOT_CONFIGURED instead)
  });

  it("POST fails safely in production when Upstash Redis is not configured", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
    const route = await loadFreshRoute();

    const res = await route.POST(
      makePostRequest(JSON.stringify({ url: SAMPLE_PLAYLIST_URL })),
    );
    expect(res.status).toBe(503);
    expect((await res.json()).code).toBe("RATE_LIMITER_UNAVAILABLE");
  });
});
