import { z } from "zod";
import { detectCoursePlatformUrl } from "@/lib/integrations/url-detector";
import type {
  DetectedPlatformUrl,
  ImportedCourseMetadata,
  ImportedLesson,
} from "@/types/integration";

/**
 * Server-only YouTube Data API v3 playlist importer.
 *
 * Security invariants:
 * - Reads YOUTUBE_API_KEY strictly from process.env on the server.
 * - Never logs, returns, or interpolates the API key into error messages.
 * - Calls only hardcoded https://www.googleapis.com/youtube/v3/* endpoints
 *   with validated playlist/video IDs (never fetches user-supplied URLs).
 */

export const YOUTUBE_API_BASE = "https://www.googleapis.com/youtube/v3";
export const MAX_YOUTUBE_PLAYLIST_ITEMS = 200;
export const YOUTUBE_PAGE_SIZE = 50;
export const YOUTUBE_MODULE_TITLE = "Module 1 — All Videos";
const YOUTUBE_FETCH_TIMEOUT_MS = 10_000;
const PLAYLIST_ID_PATTERN = /^[A-Za-z0-9_-]{10,64}$/;
const VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{6,20}$/;

export type YouTubeImportErrorCode =
  | "INVALID_URL"
  | "NOT_A_PLAYLIST_URL"
  | "INVALID_PLAYLIST_ID"
  | "API_NOT_CONFIGURED"
  | "API_KEY_INVALID"
  | "NOT_FOUND"
  | "PRIVATE_OR_RESTRICTED"
  | "QUOTA_EXCEEDED"
  | "RATE_LIMITED"
  | "PAYLOAD_TOO_LARGE"
  | "UPSTREAM_ERROR";

export class YouTubeImportError extends Error {
  readonly code: YouTubeImportErrorCode;
  readonly status: number;
  readonly retryable: boolean;

  constructor(
    code: YouTubeImportErrorCode,
    message: string,
    status: number,
    retryable = false,
  ) {
    super(message);
    this.name = "YouTubeImportError";
    this.code = code;
    this.status = status;
    this.retryable = retryable;
  }
}

export function isYouTubeApiConfigured(): boolean {
  return Boolean(process.env.YOUTUBE_API_KEY?.trim());
}

const thumbnailSchema = z.object({
  url: z.string().url().optional(),
});

const thumbnailsMapSchema = z
  .object({
    maxres: thumbnailSchema.optional(),
    standard: thumbnailSchema.optional(),
    high: thumbnailSchema.optional(),
    medium: thumbnailSchema.optional(),
    default: thumbnailSchema.optional(),
  })
  .optional();

const playlistsResponseSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      snippet: z.object({
        title: z.string(),
        description: z.string().optional(),
        channelTitle: z.string().optional(),
        thumbnails: thumbnailsMapSchema,
      }),
      contentDetails: z
        .object({
          itemCount: z.number().int().nonnegative().optional(),
        })
        .optional(),
    }),
  ),
});

const playlistItemsResponseSchema = z.object({
  nextPageToken: z.string().optional(),
  items: z.array(
    z.object({
      snippet: z.object({
        title: z.string(),
        position: z.number().int().nonnegative().optional(),
        resourceId: z
          .object({
            videoId: z.string().optional(),
          })
          .optional(),
      }),
      contentDetails: z
        .object({
          videoId: z.string().optional(),
        })
        .optional(),
      status: z
        .object({
          privacyStatus: z.string().optional(),
        })
        .optional(),
    }),
  ),
});

const videosResponseSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      contentDetails: z
        .object({
          duration: z.string().optional(),
        })
        .optional(),
      status: z
        .object({
          privacyStatus: z.string().optional(),
        })
        .optional(),
    }),
  ),
});

const apiErrorBodySchema = z.object({
  error: z
    .object({
      errors: z
        .array(
          z.object({
            reason: z.string().optional(),
          }),
        )
        .optional(),
      details: z
        .array(
          z.object({
            reason: z.string().optional(),
          }),
        )
        .optional(),
    })
    .optional(),
});

/**
 * Converts a YouTube ISO 8601 duration string (e.g. PT1H4M30S, PT4M13S, P1DT2H)
 * to whole minutes. Returns null when missing, malformed, or zero/non-positive
 * so callers can preserve missing durations as unknown rather than fabricating 0.
 */
export function parseIso8601DurationToMinutes(
  isoDuration: string | undefined | null,
): number | null {
  if (!isoDuration || typeof isoDuration !== "string") return null;
  const match =
    /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(
      isoDuration.trim(),
    );
  if (!match) return null;

  const days = Number(match[1] ?? 0);
  const hours = Number(match[2] ?? 0);
  const minutes = Number(match[3] ?? 0);
  const seconds = Number(match[4] ?? 0);

  const totalSeconds = days * 86400 + hours * 3600 + minutes * 60 + seconds;
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) {
    return null;
  }

  return Math.max(1, Math.round(totalSeconds / 60));
}

export function validateYouTubePlaylistUrl(rawUrl: string): DetectedPlatformUrl {
  const detected = detectCoursePlatformUrl(rawUrl);
  if (!detected.valid) {
    throw new YouTubeImportError("INVALID_URL", detected.message, 400, false);
  }

  if (
    detected.provider !== "youtube" ||
    detected.resourceKind !== "youtube-playlist"
  ) {
    throw new YouTubeImportError(
      "NOT_A_PLAYLIST_URL",
      "Enter an official YouTube playlist URL (youtube.com/playlist?list=...). Single video links are not supported by playlist import.",
      400,
      false,
    );
  }

  if (
    !detected.youtubePlaylistId ||
    !PLAYLIST_ID_PATTERN.test(detected.youtubePlaylistId)
  ) {
    throw new YouTubeImportError(
      "INVALID_PLAYLIST_ID",
      "The YouTube playlist ID is missing or invalid.",
      400,
      false,
    );
  }

  return detected;
}

function pickBestThumbnail(
  thumbnails: z.infer<typeof thumbnailsMapSchema>,
): string | undefined {
  if (!thumbnails) return undefined;
  const candidates = [
    thumbnails.standard?.url,
    thumbnails.high?.url,
    thumbnails.medium?.url,
    thumbnails.maxres?.url,
    thumbnails.default?.url,
  ];
  return candidates.find(
    (url) => typeof url === "string" && url.startsWith("https://"),
  );
}

function isUnavailablePlaceholder(
  title: string,
  privacyStatus?: string,
): boolean {
  const normalized = title.trim().toLowerCase();
  if (normalized === "private video" || normalized === "deleted video") {
    return true;
  }
  return privacyStatus === "private";
}

async function fetchYouTubeJson(
  url: URL,
  fetchImpl: typeof fetch,
): Promise<unknown> {
  let response: Response;
  try {
    response = await fetchImpl(url.toString(), {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(YOUTUBE_FETCH_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch {
    throw new YouTubeImportError(
      "UPSTREAM_ERROR",
      "Unable to reach the YouTube Data API. Please try again.",
      502,
      true,
    );
  }

  if (!response.ok) {
    let reasons: string[] = [];
    try {
      const body = await response.json();
      const parsedError = apiErrorBodySchema.safeParse(body);
      if (parsedError.success) {
        const errorReasons = (parsedError.data.error?.errors ?? []).map(
          (e) => e.reason ?? "",
        );
        const detailReasons = (parsedError.data.error?.details ?? []).map(
          (d) => d.reason ?? "",
        );
        reasons = [...errorReasons, ...detailReasons].filter(Boolean);
      }
    } catch {
      // Ignore unreadable error bodies
    }

    if (
      reasons.includes("API_KEY_INVALID") ||
      reasons.includes("keyInvalid")
    ) {
      throw new YouTubeImportError(
        "API_KEY_INVALID",
        "The configured YouTube API key was rejected by Google. Verify YOUTUBE_API_KEY on the server.",
        502,
        false,
      );
    }

    if (response.status === 404 || reasons.includes("playlistNotFound")) {
      throw new YouTubeImportError(
        "NOT_FOUND",
        "This YouTube playlist could not be found. It may have been deleted or set to private.",
        404,
        false,
      );
    }

    if (
      reasons.includes("quotaExceeded") ||
      reasons.includes("dailyLimitExceeded")
    ) {
      throw new YouTubeImportError(
        "QUOTA_EXCEEDED",
        "YouTube Data API daily quota has been exceeded. Try again later or continue in Manual Entry.",
        429,
        true,
      );
    }

    if (
      response.status === 403 ||
      reasons.includes("playlistItemsNotAccessible") ||
      reasons.includes("forbidden")
    ) {
      throw new YouTubeImportError(
        "PRIVATE_OR_RESTRICTED",
        "This YouTube playlist is private or restricted and cannot be imported.",
        403,
        false,
      );
    }

    throw new YouTubeImportError(
      "UPSTREAM_ERROR",
      "YouTube Data API returned an unexpected error. Please try again.",
      502,
      response.status >= 500 || response.status === 429,
    );
  }

  try {
    return await response.json();
  } catch {
    throw new YouTubeImportError(
      "UPSTREAM_ERROR",
      "YouTube Data API returned an invalid JSON response.",
      502,
      true,
    );
  }
}

export interface FetchYouTubePlaylistOptions {
  apiKey?: string;
  maxItems?: number;
  fetchImpl?: typeof fetch;
}

interface RawOrderedVideoItem {
  videoId: string;
  title: string;
  position: number;
}

/**
 * Retrieves public YouTube playlist metadata, paginated playlist items, and
 * video durations using the official YouTube Data API v3.
 */
export async function fetchYouTubePlaylistMetadata(
  detected: DetectedPlatformUrl,
  options: FetchYouTubePlaylistOptions = {},
): Promise<ImportedCourseMetadata> {
  const apiKey = (options.apiKey ?? process.env.YOUTUBE_API_KEY)?.trim();
  if (!apiKey) {
    throw new YouTubeImportError(
      "API_NOT_CONFIGURED",
      "Automatic YouTube playlist import is unavailable because YOUTUBE_API_KEY is not configured on the server.",
      503,
      false,
    );
  }

  const playlistId = detected.youtubePlaylistId;
  if (!playlistId || !PLAYLIST_ID_PATTERN.test(playlistId)) {
    throw new YouTubeImportError(
      "INVALID_PLAYLIST_ID",
      "The YouTube playlist ID is missing or invalid.",
      400,
      false,
    );
  }

  const maxItems = Math.max(
    1,
    Math.min(options.maxItems ?? MAX_YOUTUBE_PLAYLIST_ITEMS, MAX_YOUTUBE_PLAYLIST_ITEMS),
  );
  const fetchImpl = options.fetchImpl ?? fetch;

  // 1. Playlist metadata
  const playlistUrl = new URL(`${YOUTUBE_API_BASE}/playlists`);
  playlistUrl.searchParams.set("part", "snippet,contentDetails");
  playlistUrl.searchParams.set("id", playlistId);
  playlistUrl.searchParams.set("key", apiKey);

  const rawPlaylist = await fetchYouTubeJson(playlistUrl, fetchImpl);
  const parsedPlaylist = playlistsResponseSchema.safeParse(rawPlaylist);
  if (!parsedPlaylist.success) {
    throw new YouTubeImportError(
      "UPSTREAM_ERROR",
      "Received invalid playlist metadata from YouTube Data API.",
      502,
      true,
    );
  }

  const playlistItem = parsedPlaylist.data.items[0];
  if (!playlistItem) {
    throw new YouTubeImportError(
      "NOT_FOUND",
      "This YouTube playlist could not be found. It may have been deleted or set to private.",
      404,
      false,
    );
  }

  // 2. Paginated playlist items (preserving playlist order)
  const collected: RawOrderedVideoItem[] = [];
  let skippedItemCount = 0;
  let pageToken: string | undefined;
  let seenRawCount = 0;
  let exceededLimit = false;
  let fallbackIndex = 0;

  while (true) {
    const itemsUrl = new URL(`${YOUTUBE_API_BASE}/playlistItems`);
    itemsUrl.searchParams.set("part", "snippet,contentDetails,status");
    itemsUrl.searchParams.set("playlistId", playlistId);
    itemsUrl.searchParams.set("maxResults", String(YOUTUBE_PAGE_SIZE));
    itemsUrl.searchParams.set("key", apiKey);
    if (pageToken) {
      itemsUrl.searchParams.set("pageToken", pageToken);
    }

    const rawItems = await fetchYouTubeJson(itemsUrl, fetchImpl);
    const parsedItems = playlistItemsResponseSchema.safeParse(rawItems);
    if (!parsedItems.success) {
      throw new YouTubeImportError(
        "UPSTREAM_ERROR",
        "Received invalid playlist item data from YouTube Data API.",
        502,
        true,
      );
    }

    for (const item of parsedItems.data.items) {
      if (seenRawCount >= maxItems) {
        exceededLimit = true;
        break;
      }
      seenRawCount += 1;

      const videoId =
        item.contentDetails?.videoId?.trim() ||
        item.snippet.resourceId?.videoId?.trim() ||
        "";
      const title = item.snippet.title?.trim() ?? "";
      const position =
        typeof item.snippet.position === "number"
          ? item.snippet.position
          : fallbackIndex;
      fallbackIndex += 1;

      if (
        !videoId ||
        !VIDEO_ID_PATTERN.test(videoId) ||
        isUnavailablePlaceholder(title, item.status?.privacyStatus)
      ) {
        skippedItemCount += 1;
        continue;
      }

      collected.push({ videoId, title, position });
    }

    if (exceededLimit) {
      break;
    }

    const nextToken = parsedItems.data.nextPageToken;
    if (!nextToken) {
      break;
    }
    if (seenRawCount >= maxItems) {
      exceededLimit = true;
      break;
    }
    pageToken = nextToken;
  }

  // Keep strict original playlist order
  collected.sort((a, b) => a.position - b.position);

  // 3. Batch video duration lookup (up to 50 video IDs per request)
  const videoMetaMap = new Map<
    string,
    { durationMinutes: number | null; privacyStatus?: string }
  >();
  for (let i = 0; i < collected.length; i += YOUTUBE_PAGE_SIZE) {
    const chunk = collected.slice(i, i + YOUTUBE_PAGE_SIZE);
    const videosUrl = new URL(`${YOUTUBE_API_BASE}/videos`);
    videosUrl.searchParams.set("part", "contentDetails,status");
    videosUrl.searchParams.set("id", chunk.map((v) => v.videoId).join(","));
    videosUrl.searchParams.set("key", apiKey);

    const rawVideos = await fetchYouTubeJson(videosUrl, fetchImpl);
    const parsedVideos = videosResponseSchema.safeParse(rawVideos);
    if (!parsedVideos.success) {
      throw new YouTubeImportError(
        "UPSTREAM_ERROR",
        "Received invalid video duration data from YouTube Data API.",
        502,
        true,
      );
    }

    for (const video of parsedVideos.data.items) {
      videoMetaMap.set(video.id, {
        durationMinutes: parseIso8601DurationToMinutes(
          video.contentDetails?.duration,
        ),
        privacyStatus: video.status?.privacyStatus,
      });
    }
  }

  // Build lessons preserving order and handling inaccessible/missing durations
  const lessons: ImportedLesson[] = [];
  let unknownDurationCount = 0;
  let totalDurationMinutes = 0;

  for (const item of collected) {
    const detail = videoMetaMap.get(item.videoId);
    if (!detail || detail.privacyStatus === "private") {
      skippedItemCount += 1;
      continue;
    }

    const durationKnown = detail.durationMinutes !== null;
    const durationMinutes = durationKnown ? detail.durationMinutes! : 0;
    if (durationKnown) {
      totalDurationMinutes += durationMinutes;
    } else {
      unknownDurationCount += 1;
    }

    lessons.push({
      externalId: item.videoId,
      title: item.title,
      durationMinutes,
      durationKnown,
      type: "Video",
      sourceUrl: `https://www.youtube.com/watch?v=${encodeURIComponent(item.videoId)}`,
      position: lessons.length,
    });
  }

  const warnings: string[] = [];
  const totalDeclared = playlistItem.contentDetails?.itemCount;
  if (
    exceededLimit ||
    (typeof totalDeclared === "number" && totalDeclared > maxItems)
  ) {
    warnings.push(
      `This playlist exceeds the ${maxItems}-video import limit. Only the first ${maxItems} items were retrieved (partial import).`,
    );
  }
  if (skippedItemCount > 0) {
    warnings.push(
      `${skippedItemCount} unavailable, deleted, or private ${skippedItemCount === 1 ? "video was" : "videos were"} skipped.`,
    );
  }
  if (unknownDurationCount > 0) {
    warnings.push(
      `${unknownDurationCount} ${unknownDurationCount === 1 ? "video is" : "videos are"} missing duration metadata and will be saved with an unknown duration.`,
    );
  }

  const partial =
    exceededLimit ||
    skippedItemCount > 0 ||
    unknownDurationCount > 0 ||
    (typeof totalDeclared === "number" && totalDeclared > maxItems);

  return {
    provider: "youtube",
    sourceUrl: detected.rawUrl,
    canonicalUrl: detected.canonicalUrl,
    externalId: playlistId,
    title: playlistItem.snippet.title.trim(),
    description: playlistItem.snippet.description?.trim() ?? "",
    instructor: playlistItem.snippet.channelTitle?.trim() || "YouTube Creator",
    thumbnailUrl: pickBestThumbnail(playlistItem.snippet.thumbnails),
    totalDurationMinutes,
    modules: [
      {
        externalId: `${playlistId}:all`,
        title: YOUTUBE_MODULE_TITLE,
        order: 0,
        lessons,
      },
    ],
    partial,
    skippedItemCount,
    warnings,
    fetchedAt: new Date().toISOString(),
  };
}
