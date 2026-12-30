import { afterEach, describe, expect, it, vi } from "vitest";

const SAMPLE_PLAYLIST_ID = "PLillGF-RfqbY3c2r0htQyVbDJJoBFE6Rb";
const SAMPLE_PLAYLIST_URL = `https://www.youtube.com/playlist?list=${SAMPLE_PLAYLIST_ID}`;
const FAKE_KEY = "AIzaSyROUTE_SECRET_KEY_DO_NOT_LEAK";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function loadFreshRoute() {
  vi.resetModules();
  return import("@/app/api/integrations/youtube/playlist/route");
}

function makePostRequest(
  body: string,
  clientIp = "10.0.0.1",
): Request {
  return new Request("http://localhost:3000/api/integrations/youtube/playlist", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-forwarded-for": clientIp,
    },
    body,
  });
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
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

  it("POST returns 503 API_NOT_CONFIGURED when YOUTUBE_API_KEY is absent", async () => {
    vi.stubEnv("YOUTUBE_API_KEY", "");
    const route = await loadFreshRoute();
    const res = await route.POST(
      makePostRequest(JSON.stringify({ url: SAMPLE_PLAYLIST_URL }), "10.0.0.2"),
    );
    const data = await res.json();
    expect(res.status).toBe(503);
    expect(data.ok).toBe(false);
    expect(data.code).toBe("API_NOT_CONFIGURED");
  });

  it("POST validates JSON, request size limits, video-only URLs, and malicious URLs", async () => {
    vi.stubEnv("YOUTUBE_API_KEY", FAKE_KEY);
    const route = await loadFreshRoute();

    const badJson = await route.POST(makePostRequest("{invalid", "10.0.0.3"));
    expect(badJson.status).toBe(400);

    const oversized = await route.POST(
      makePostRequest(JSON.stringify({ url: "a".repeat(9000) }), "10.0.0.4"),
    );
    expect(oversized.status).toBe(413);

    const singleVideo = await route.POST(
      makePostRequest(
        JSON.stringify({ url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" }),
        "10.0.0.5",
      ),
    );
    expect(singleVideo.status).toBe(400);
    expect((await singleVideo.json()).code).toBe("NOT_A_PLAYLIST_URL");

    const lookalike = await route.POST(
      makePostRequest(
        JSON.stringify({
          url: `https://youtube.com.evil.example/playlist?list=${SAMPLE_PLAYLIST_ID}`,
        }),
        "10.0.0.6",
      ),
    );
    expect(lookalike.status).toBe(400);
    expect((await lookalike.json()).code).toBe("NOT_A_PLAYLIST_URL");

    const badProtocol = await route.POST(
      makePostRequest(
        JSON.stringify({ url: "javascript:alert(1)" }),
        "10.0.0.7",
      ),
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
      makePostRequest(JSON.stringify({ url: SAMPLE_PLAYLIST_URL }), "10.0.0.8"),
    );
    const raw = await res.text();
    const data = JSON.parse(raw);

    expect(res.status).toBe(200);
    expect(data.ok).toBe(true);
    expect(data.metadata.title).toBe("Demo Playlist");
    expect(data.metadata.modules[0].lessons).toHaveLength(1);
    expect(raw).not.toContain(FAKE_KEY);
  });

  it("POST enforces per-client sliding-window rate limiting", async () => {
    vi.stubEnv("YOUTUBE_API_KEY", "");
    vi.stubEnv("YOUTUBE_IMPORT_RATE_LIMIT_PER_MIN", "2");
    const route = await loadFreshRoute();

    const r1 = await route.POST(
      makePostRequest(JSON.stringify({ url: SAMPLE_PLAYLIST_URL }), "10.0.0.9"),
    );
    const r2 = await route.POST(
      makePostRequest(JSON.stringify({ url: SAMPLE_PLAYLIST_URL }), "10.0.0.9"),
    );
    const r3 = await route.POST(
      makePostRequest(JSON.stringify({ url: SAMPLE_PLAYLIST_URL }), "10.0.0.9"),
    );

    expect(r1.status).toBe(503);
    expect(r2.status).toBe(503);
    expect(r3.status).toBe(429);
    expect((await r3.json()).code).toBe("RATE_LIMITED");
  });
});
