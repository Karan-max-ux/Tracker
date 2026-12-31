import { afterEach, describe, expect, it, vi } from "vitest";
import { createCourseRecord } from "@/lib/course-service";
import {
  detectCoursePlatformUrl,
  findDuplicateCourse,
} from "@/lib/integrations/url-detector";
import {
  YOUTUBE_MODULE_TITLE,
  YouTubeImportError,
  fetchYouTubePlaylistMetadata,
  parseIso8601DurationToMinutes,
  validateYouTubePlaylistUrl,
} from "@/lib/integrations/youtube-api";

const SAMPLE_PLAYLIST_ID = "PLillGF-RfqbY3c2r0htQyVbDJJoBFE6Rb";
const SAMPLE_PLAYLIST_URL = `https://www.youtube.com/playlist?list=${SAMPLE_PLAYLIST_ID}`;
const FAKE_KEY = "AIzaSyTESTKEY_NEVER_EXPOSE_123456";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("parseIso8601DurationToMinutes", () => {
  it("converts valid ISO 8601 durations to rounded whole minutes", () => {
    expect(parseIso8601DurationToMinutes("PT4M13S")).toBe(4);
    expect(parseIso8601DurationToMinutes("PT4M31S")).toBe(5);
    expect(parseIso8601DurationToMinutes("PT1H2M30S")).toBe(63);
    expect(parseIso8601DurationToMinutes("PT15S")).toBe(1);
    expect(parseIso8601DurationToMinutes("P1DT2H")).toBe(1560);
  });

  it("returns null for missing, zero, or malformed durations", () => {
    expect(parseIso8601DurationToMinutes(undefined)).toBeNull();
    expect(parseIso8601DurationToMinutes(null)).toBeNull();
    expect(parseIso8601DurationToMinutes("")).toBeNull();
    expect(parseIso8601DurationToMinutes("PT0S")).toBeNull();
    expect(parseIso8601DurationToMinutes("NOT_A_DURATION")).toBeNull();
  });
});

describe("validateYouTubePlaylistUrl", () => {
  it("accepts official YouTube playlist URLs", () => {
    const detected = validateYouTubePlaylistUrl(
      `http://youtube.com/playlist?list=${SAMPLE_PLAYLIST_ID}&utm_source=test`,
    );
    expect(detected.provider).toBe("youtube");
    expect(detected.resourceKind).toBe("youtube-playlist");
    expect(detected.youtubePlaylistId).toBe(SAMPLE_PLAYLIST_ID);
    expect(detected.canonicalUrl).toBe(SAMPLE_PLAYLIST_URL);
  });

  it("rejects single video URLs, shorts, lookalikes, bad protocols, and embedded credentials", () => {
    expect(() =>
      validateYouTubePlaylistUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ"),
    ).toThrow(YouTubeImportError);
    expect(() =>
      validateYouTubePlaylistUrl("https://www.youtube.com/shorts/AbCdEf12345"),
    ).toThrow(/Single video links/i);
    expect(() =>
      validateYouTubePlaylistUrl(
        `https://youtube.com.evil.example/playlist?list=${SAMPLE_PLAYLIST_ID}`,
      ),
    ).toThrow(YouTubeImportError);
    expect(() =>
      validateYouTubePlaylistUrl(
        `javascript:alert('${SAMPLE_PLAYLIST_ID}')`,
      ),
    ).toThrow(YouTubeImportError);
    expect(() =>
      validateYouTubePlaylistUrl(
        `https://user:pass@www.youtube.com/playlist?list=${SAMPLE_PLAYLIST_ID}`,
      ),
    ).toThrow(YouTubeImportError);
    expect(() =>
      validateYouTubePlaylistUrl("https://www.youtube.com/playlist?list=short"),
    ).toThrow(YouTubeImportError);
  });
});

describe("fetchYouTubePlaylistMetadata", () => {
  it("throws API_NOT_CONFIGURED when YOUTUBE_API_KEY is missing", async () => {
    vi.stubEnv("YOUTUBE_API_KEY", "");
    const detected = validateYouTubePlaylistUrl(SAMPLE_PLAYLIST_URL);

    await expect(
      fetchYouTubePlaylistMetadata(detected, { apiKey: "" }),
    ).rejects.toMatchObject({
      code: "API_NOT_CONFIGURED",
      status: 503,
    });
  });

  it("retrieves multi-page playlist, preserves order, handles missing durations & skipped videos", async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith("/playlists")) {
        return jsonResponse({
          items: [
            {
              id: SAMPLE_PLAYLIST_ID,
              snippet: {
                title: "TypeScript Mastery Playlist",
                description: "Full public course playlist",
                channelTitle: "Course Creator",
                thumbnails: {
                  high: { url: "https://i.ytimg.com/vi/abc/hqdefault.jpg" },
                },
              },
              contentDetails: { itemCount: 5 },
            },
          ],
        });
      }

      if (url.pathname.endsWith("/playlistItems")) {
        if (!url.searchParams.get("pageToken")) {
          return jsonResponse({
            nextPageToken: "PAGE_2",
            items: [
              {
                snippet: { title: "Lesson 2: Types", position: 1 },
                contentDetails: { videoId: "vid000002" },
                status: { privacyStatus: "public" },
              },
              {
                snippet: { title: "Private video", position: 2 },
                contentDetails: { videoId: "vid000003" },
                status: { privacyStatus: "private" },
              },
              {
                snippet: { title: "Lesson 1: Intro", position: 0 },
                contentDetails: { videoId: "vid000001" },
                status: { privacyStatus: "public" },
              },
            ],
          });
        }
        return jsonResponse({
          items: [
            {
              snippet: { title: "Deleted video", position: 3 },
              contentDetails: { videoId: "vid000004" },
              status: { privacyStatus: "privacyStatusUnspecified" },
            },
            {
              snippet: { title: "Lesson 3: Live Q&A", position: 4 },
              contentDetails: { videoId: "vid000005" },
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
              contentDetails: { duration: "PT10M0S" },
              status: { privacyStatus: "public" },
            },
            {
              id: "vid000002",
              contentDetails: { duration: "PT20M30S" },
              status: { privacyStatus: "public" },
            },
            {
              id: "vid000005",
              contentDetails: {}, // Missing duration (e.g. upcoming stream)
              status: { privacyStatus: "public" },
            },
          ],
        });
      }

      throw new Error(`Unexpected URL: ${url.toString()}`);
    });

    const detected = validateYouTubePlaylistUrl(SAMPLE_PLAYLIST_URL);
    const result = await fetchYouTubePlaylistMetadata(detected, {
      apiKey: FAKE_KEY,
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    expect(result.title).toBe("TypeScript Mastery Playlist");
    expect(result.instructor).toBe("Course Creator");
    expect(result.thumbnailUrl).toBe("https://i.ytimg.com/vi/abc/hqdefault.jpg");
    expect(result.modules).toHaveLength(1);
    expect(result.modules[0].title).toBe(YOUTUBE_MODULE_TITLE);

    const lessons = result.modules[0].lessons;
    expect(lessons.map((l) => l.title)).toEqual([
      "Lesson 1: Intro",
      "Lesson 2: Types",
      "Lesson 3: Live Q&A",
    ]);
    expect(lessons[0]).toMatchObject({
      externalId: "vid000001",
      durationMinutes: 10,
      durationKnown: true,
      sourceUrl: "https://www.youtube.com/watch?v=vid000001",
      position: 0,
    });
    expect(lessons[1]).toMatchObject({
      externalId: "vid000002",
      durationMinutes: 21,
      durationKnown: true,
      position: 1,
    });
    expect(lessons[2]).toMatchObject({
      externalId: "vid000005",
      durationMinutes: 0,
      durationKnown: false,
      position: 2,
    });

    expect(result.totalDurationMinutes).toBe(31);
    expect(result.skippedItemCount).toBe(2);
    expect(result.partial).toBe(true);
    expect(result.warnings.some((w) => w.includes("2 unavailable"))).toBe(true);
    expect(result.warnings.some((w) => w.includes("missing duration"))).toBe(true);
    expect(JSON.stringify(result)).not.toContain(FAKE_KEY);
  });

  it("enforces maxItems limit and marks result as partial", async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith("/playlists")) {
        return jsonResponse({
          items: [
            {
              id: SAMPLE_PLAYLIST_ID,
              snippet: { title: "Huge Playlist" },
              contentDetails: { itemCount: 5 },
            },
          ],
        });
      }
      if (url.pathname.endsWith("/playlistItems")) {
        return jsonResponse({
          nextPageToken: "MORE",
          items: [
            { snippet: { title: "V1", position: 0 }, contentDetails: { videoId: "vid000001" } },
            { snippet: { title: "V2", position: 1 }, contentDetails: { videoId: "vid000002" } },
            { snippet: { title: "V3", position: 2 }, contentDetails: { videoId: "vid000003" } },
          ],
        });
      }
      if (url.pathname.endsWith("/videos")) {
        return jsonResponse({
          items: [
            { id: "vid000001", contentDetails: { duration: "PT5M" } },
            { id: "vid000002", contentDetails: { duration: "PT7M" } },
          ],
        });
      }
      throw new Error("Unexpected URL");
    });

    const detected = validateYouTubePlaylistUrl(SAMPLE_PLAYLIST_URL);
    const result = await fetchYouTubePlaylistMetadata(detected, {
      apiKey: FAKE_KEY,
      maxItems: 2,
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    expect(result.modules[0].lessons).toHaveLength(2);
    expect(result.partial).toBe(true);
    expect(result.warnings.some((w) => w.includes("import limit"))).toBe(true);
  });

  it("maps 404, 403 private, quotaExceeded, invalid JSON, and network failures safely", async () => {
    const detected = validateYouTubePlaylistUrl(SAMPLE_PLAYLIST_URL);

    // 404 / empty items
    await expect(
      fetchYouTubePlaylistMetadata(detected, {
        apiKey: FAKE_KEY,
        fetchImpl: vi.fn(async () =>
          jsonResponse({ items: [] }),
        ) as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });

    // 403 private/restricted
    await expect(
      fetchYouTubePlaylistMetadata(detected, {
        apiKey: FAKE_KEY,
        fetchImpl: vi.fn(async () =>
          jsonResponse(
            { error: { errors: [{ reason: "forbidden" }] } },
            403,
          ),
        ) as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({ code: "PRIVATE_OR_RESTRICTED", status: 403 });

    // Quota exceeded
    await expect(
      fetchYouTubePlaylistMetadata(detected, {
        apiKey: FAKE_KEY,
        fetchImpl: vi.fn(async () =>
          jsonResponse(
            { error: { errors: [{ reason: "quotaExceeded" }] } },
            403,
          ),
        ) as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({ code: "QUOTA_EXCEEDED", status: 429 });

    // Invalid upstream payload shape
    await expect(
      fetchYouTubePlaylistMetadata(detected, {
        apiKey: FAKE_KEY,
        fetchImpl: vi.fn(async () =>
          jsonResponse({ unexpected: true }),
        ) as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({ code: "UPSTREAM_ERROR", status: 502 });

    // Network failure must never leak API key
    await expect(
      fetchYouTubePlaylistMetadata(detected, {
        apiKey: FAKE_KEY,
        fetchImpl: vi.fn(async () => {
          throw new Error(`Request failed for key=${FAKE_KEY}`);
        }) as unknown as typeof fetch,
      }),
    ).rejects.toSatisfy((err: unknown) => {
      return (
        err instanceof YouTubeImportError &&
        err.code === "UPSTREAM_ERROR" &&
        !err.message.includes(FAKE_KEY)
      );
    });
  });

  it("maps Google API_KEY_INVALID and keyInvalid responses to a safe operator message", async () => {
    const detected = validateYouTubePlaylistUrl(SAMPLE_PLAYLIST_URL);

    // Modern google.rpc.ErrorInfo payload inside error.details[]
    await expect(
      fetchYouTubePlaylistMetadata(detected, {
        apiKey: FAKE_KEY,
        fetchImpl: vi.fn(async () =>
          jsonResponse(
            {
              error: {
                code: 400,
                message: `API key not valid: ${FAKE_KEY}`,
                details: [{ reason: "API_KEY_INVALID" }],
              },
            },
            400,
          ),
        ) as unknown as typeof fetch,
      }),
    ).rejects.toSatisfy((err: unknown) => {
      return (
        err instanceof YouTubeImportError &&
        err.code === "API_KEY_INVALID" &&
        err.status === 502 &&
        err.retryable === false &&
        err.message.includes("YOUTUBE_API_KEY") &&
        !err.message.includes(FAKE_KEY)
      );
    });

    // Legacy errors[].reason = "keyInvalid"
    await expect(
      fetchYouTubePlaylistMetadata(detected, {
        apiKey: FAKE_KEY,
        fetchImpl: vi.fn(async () =>
          jsonResponse(
            {
              error: {
                code: 400,
                errors: [{ reason: "keyInvalid" }],
              },
            },
            400,
          ),
        ) as unknown as typeof fetch,
      }),
    ).rejects.toMatchObject({
      code: "API_KEY_INVALID",
      status: 502,
      retryable: false,
    });
  });
});

describe("CourseTrack course creation from imported YouTube playlist", () => {
  it("creates exactly one module, preserves order & unknown durations, and blocks duplicate detection", () => {
    const course = createCourseRecord(
      {
        title: "TypeScript Mastery",
        description: "Imported playlist course",
        platform: "YouTube",
        courseUrl: SAMPLE_PLAYLIST_URL,
        thumbnail: "https://i.ytimg.com/vi/abc/hqdefault.jpg",
        instructor: "Course Creator",
        modules: [
          {
            title: YOUTUBE_MODULE_TITLE,
            lessons: [
              {
                title: "Part 1",
                duration: 15,
                durationKnown: true,
                externalId: "vid000001",
                sourceUrl: "https://www.youtube.com/watch?v=vid000001",
                type: "Video",
              },
              {
                title: "Part 2 (Unknown)",
                duration: 0,
                durationKnown: false,
                externalId: "vid000002",
                sourceUrl: "https://www.youtube.com/watch?v=vid000002",
                type: "Video",
              },
            ],
          },
        ],
      },
      [],
    );

    expect(course.modules).toHaveLength(1);
    expect(course.modules[0].title).toBe(YOUTUBE_MODULE_TITLE);
    expect(course.modules[0].lessons).toHaveLength(2);
    expect(course.modules[0].lessons[0].completed).toBe(false);
    expect(course.modules[0].lessons[0].externalId).toBe("vid000001");
    expect(course.modules[0].lessons[1].duration).toBe(0);
    expect(course.modules[0].lessons[1].durationKnown).toBe(false);
    expect(course.totalDuration).toBe(15);
    expect(course.completedDuration).toBe(0);
    expect(course.progress).toBe(0);
    expect(course.status).toBe("Not Started");
    expect(course.thumbnail).toBe("https://i.ytimg.com/vi/abc/hqdefault.jpg");

    const detected = detectCoursePlatformUrl(
      `http://youtube.com/playlist?list=${SAMPLE_PLAYLIST_ID}&si=share`,
    );
    expect(detected.valid).toBe(true);
    if (detected.valid) {
      expect(findDuplicateCourse(detected, [course])?.courseId).toBe(course.id);
    }
  });
});
