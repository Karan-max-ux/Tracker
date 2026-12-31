import type { CourseRecord } from "@/types/course";
import type {
  DetectedPlatformUrl,
  DetectedResourceKind,
  DuplicateCourseMatch,
  IntegrationProvider,
  UrlDetectionResult,
} from "@/types/integration";

/**
 * Pure, client-safe URL validation, official-platform detection,
 * canonicalization, and duplicate course detection utilities.
 *
 * Security notes:
 * - Never performs network requests or server-side URL fetching.
 * - Accepts only http: and https: schemes.
 * - Rejects embedded username/password credentials.
 * - Uses strict hostname allowlists to prevent lookalike domain spoofing.
 */

const YOUTUBE_HOSTNAMES = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
]);
const YOUTUBE_SHORT_HOSTNAMES = new Set(["youtu.be", "www.youtu.be"]);
const APNA_COLLEGE_HOSTNAMES = new Set([
  "apnacollege.in",
  "www.apnacollege.in",
]);
const UDEMY_HOSTNAMES = new Set(["udemy.com", "www.udemy.com"]);
const COURSERA_HOSTNAMES = new Set(["coursera.org", "www.coursera.org"]);

const YOUTUBE_VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{6,20}$/;
const YOUTUBE_PLAYLIST_ID_PATTERN = /^[A-Za-z0-9_-]{10,64}$/;
const SLUG_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,120}$/;
const APNA_COLLEGE_COURSE_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/;

const TRACKING_PARAM_NAMES = new Set([
  "si",
  "feature",
  "ref",
  "ref_src",
  "fbclid",
  "gclid",
  "dclid",
  "msclkid",
  "mc_cid",
  "mc_eid",
  "pp",
  "kw",
  "t",
  "start",
  "index",
  "src",
  "source",
  "ab_channel",
]);

function isTrackingParam(name: string): boolean {
  const lower = name.toLowerCase();
  return lower.startsWith("utm_") || TRACKING_PARAM_NAMES.has(lower);
}

function getSafePathSegments(pathname: string): string[] {
  return pathname
    .split("/")
    .map((segment) => segment.trim())
    .filter(Boolean);
}

function detectYouTube(
  parsed: URL,
  rawUrl: string,
  hostname: string,
): DetectedPlatformUrl {
  const segments = getSafePathSegments(parsed.pathname);
  const warnings: string[] = [];

  let videoId: string | undefined;
  let playlistId: string | undefined;
  let resourceKind: DetectedResourceKind = "website";
  let resourceLabel = "YouTube link";

  const rawList = parsed.searchParams.get("list")?.trim();
  if (rawList && YOUTUBE_PLAYLIST_ID_PATTERN.test(rawList)) {
    playlistId = rawList;
  }

  if (YOUTUBE_SHORT_HOSTNAMES.has(hostname)) {
    const candidate = segments[0];
    if (candidate && YOUTUBE_VIDEO_ID_PATTERN.test(candidate)) {
      videoId = candidate;
      resourceKind = "youtube-video";
      resourceLabel = playlistId ? "YouTube video in playlist" : "YouTube video";
    }
  } else {
    const first = segments[0]?.toLowerCase();
    const second = segments[1];

    if (first === "watch") {
      const candidate = parsed.searchParams.get("v")?.trim();
      if (candidate && YOUTUBE_VIDEO_ID_PATTERN.test(candidate)) {
        videoId = candidate;
        resourceKind = "youtube-video";
        resourceLabel = playlistId
          ? "YouTube video in playlist"
          : "YouTube video";
      }
    } else if (first === "playlist" && playlistId) {
      resourceKind = "youtube-playlist";
      resourceLabel = "YouTube playlist";
    } else if (
      (first === "shorts" || first === "embed" || first === "live") &&
      second &&
      YOUTUBE_VIDEO_ID_PATTERN.test(second)
    ) {
      videoId = second;
      resourceKind = first === "shorts" ? "youtube-short" : "youtube-video";
      resourceLabel =
        first === "shorts" ? "YouTube Short" : "YouTube video";
    } else if (first === "education") {
      resourceKind = "youtube-education";
      resourceLabel = "YouTube Education";
      warnings.push(
        "This link points to a YouTube Education hub rather than a specific video or playlist.",
      );
    }
  }

  let canonicalUrl: string;
  if (resourceKind === "youtube-playlist" && playlistId) {
    canonicalUrl = `https://www.youtube.com/playlist?list=${encodeURIComponent(playlistId)}`;
  } else if (videoId) {
    canonicalUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
    if (playlistId) {
      canonicalUrl += `&list=${encodeURIComponent(playlistId)}`;
    }
  } else if (playlistId) {
    canonicalUrl = `https://www.youtube.com/playlist?list=${encodeURIComponent(playlistId)}`;
    resourceKind = "youtube-playlist";
    resourceLabel = "YouTube playlist";
  } else {
    const cleaned = cleanGenericUrl(parsed);
    canonicalUrl = cleaned;
    if (resourceKind === "website") {
      warnings.push(
        "No valid YouTube video or playlist ID was detected in this URL.",
      );
    }
  }

  if (parsed.protocol === "http:") {
    warnings.push("HTTP link normalized to HTTPS.");
  }

  return {
    valid: true,
    rawUrl,
    canonicalUrl,
    hostname,
    provider: "youtube",
    coursePlatform: "YouTube",
    resourceKind,
    resourceLabel,
    youtubeVideoId: videoId,
    youtubePlaylistId: playlistId,
    warnings,
  };
}

function hasValidPercentEncoding(value: string): boolean {
  try {
    decodeURIComponent(value);
    return true;
  } catch {
    return false;
  }
}

function formatApnaCollegeTitle(courseSlug: string): string {
  const words = courseSlug
    .split(/[-_]+/)
    .map((part) => part.trim())
    .filter(Boolean);

  if (words.length === 0) return "Apna College Course";
  return words
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function detectApnaCollege(
  parsed: URL,
  rawUrl: string,
  hostname: string,
): UrlDetectionResult {
  const normalizedPath = parsed.pathname.replace(/\/+$/, "") || "/";
  const warnings: string[] = [];

  if (normalizedPath.toLowerCase() === "/path-player") {
    const rawQuery = parsed.search.startsWith("?")
      ? parsed.search.slice(1)
      : parsed.search;
    if (rawQuery && !hasValidPercentEncoding(rawQuery)) {
      return {
        valid: false,
        rawUrl,
        code: "INVALID_URL",
        message: "URL contains invalid percent-encoding in query parameters.",
      };
    }

    if (!parsed.searchParams.has("courseid")) {
      return {
        valid: false,
        rawUrl,
        code: "INVALID_URL",
        message:
          "Apna College path-player URL is missing the required courseid parameter.",
      };
    }

    const rawCourseId = parsed.searchParams.get("courseid")?.trim() ?? "";
    if (
      !rawCourseId ||
      rawCourseId.includes("..") ||
      !APNA_COLLEGE_COURSE_ID_PATTERN.test(rawCourseId)
    ) {
      return {
        valid: false,
        rawUrl,
        code: "INVALID_URL",
        message: "Apna College courseid parameter is empty or invalid.",
      };
    }

    const courseSlug = rawCourseId.toLowerCase();
    const rawUnit = parsed.searchParams.get("unit")?.trim();
    const externalUnitId =
      rawUnit && rawUnit.length <= 128 ? rawUnit : undefined;
    const canonicalUrl = `https://www.apnacollege.in/path-player?courseid=${encodeURIComponent(courseSlug)}`;

    if (parsed.protocol === "http:") {
      warnings.push("HTTP link normalized to HTTPS.");
    }

    return {
      valid: true,
      rawUrl,
      canonicalUrl,
      hostname,
      provider: "apna-college",
      coursePlatform: "Apna College",
      resourceKind: "apna-college-course",
      resourceLabel: "Apna College course",
      courseSlug,
      externalUnitId,
      suggestedTitle: formatApnaCollegeTitle(courseSlug),
      warnings,
    };
  }

  warnings.push(
    "Expected an Apna College course player URL in the format /path-player?courseid=<slug>.",
  );
  if (parsed.protocol === "http:") {
    warnings.push("This URL uses HTTP instead of HTTPS.");
  }

  return {
    valid: true,
    rawUrl,
    canonicalUrl: cleanGenericUrl(parsed),
    hostname,
    provider: "apna-college",
    coursePlatform: "Apna College",
    resourceKind: "website",
    resourceLabel: "Apna College link",
    warnings,
  };
}

function detectUdemy(
  parsed: URL,
  rawUrl: string,
  hostname: string,
): DetectedPlatformUrl {
  const segments = getSafePathSegments(parsed.pathname);
  const warnings: string[] = [];
  let courseSlug: string | undefined;
  let resourceKind: DetectedResourceKind = "website";
  let resourceLabel = "Udemy link";
  let canonicalUrl: string;

  if (
    segments[0]?.toLowerCase() === "course" &&
    segments[1] &&
    SLUG_PATTERN.test(segments[1])
  ) {
    courseSlug = segments[1].toLowerCase();
    resourceKind = "udemy-course";
    resourceLabel = "Udemy course";
    canonicalUrl = `https://www.udemy.com/course/${encodeURIComponent(courseSlug)}/`;
  } else {
    canonicalUrl = cleanGenericUrl(parsed);
    warnings.push(
      "Expected a Udemy course link in the format udemy.com/course/<slug>/.",
    );
  }

  if (parsed.protocol === "http:") {
    warnings.push("HTTP link normalized to HTTPS.");
  }

  return {
    valid: true,
    rawUrl,
    canonicalUrl,
    hostname,
    provider: "udemy",
    coursePlatform: "Udemy",
    resourceKind,
    resourceLabel,
    courseSlug,
    warnings,
  };
}

function detectCoursera(
  parsed: URL,
  rawUrl: string,
  hostname: string,
): DetectedPlatformUrl {
  const segments = getSafePathSegments(parsed.pathname);
  const warnings: string[] = [];
  let courseSlug: string | undefined;
  let resourceKind: DetectedResourceKind = "website";
  let resourceLabel = "Coursera link";
  let canonicalUrl: string;

  const first = segments[0]?.toLowerCase();
  const second = segments[1];

  if (first === "learn" && second && SLUG_PATTERN.test(second)) {
    courseSlug = second.toLowerCase();
    resourceKind = "coursera-course";
    resourceLabel = "Coursera course";
    canonicalUrl = `https://www.coursera.org/learn/${encodeURIComponent(courseSlug)}`;
  } else if (
    first === "specializations" &&
    second &&
    SLUG_PATTERN.test(second)
  ) {
    courseSlug = second.toLowerCase();
    resourceKind = "coursera-specialization";
    resourceLabel = "Coursera Specialization";
    canonicalUrl = `https://www.coursera.org/specializations/${encodeURIComponent(courseSlug)}`;
  } else if (
    first === "professional-certificates" &&
    second &&
    SLUG_PATTERN.test(second)
  ) {
    courseSlug = second.toLowerCase();
    resourceKind = "coursera-certificate";
    resourceLabel = "Coursera Professional Certificate";
    canonicalUrl = `https://www.coursera.org/professional-certificates/${encodeURIComponent(courseSlug)}`;
  } else {
    canonicalUrl = cleanGenericUrl(parsed);
    warnings.push(
      "Expected a Coursera link such as coursera.org/learn/<slug>.",
    );
  }

  if (parsed.protocol === "http:") {
    warnings.push("HTTP link normalized to HTTPS.");
  }

  return {
    valid: true,
    rawUrl,
    canonicalUrl,
    hostname,
    provider: "coursera",
    coursePlatform: "Coursera",
    resourceKind,
    resourceLabel,
    courseSlug,
    warnings,
  };
}

function cleanGenericUrl(parsed: URL): string {
  const url = new URL(parsed.toString());
  url.hostname = url.hostname.toLowerCase();
  url.hash = "";

  const keptParams: Array<[string, string]> = [];
  url.searchParams.forEach((value, key) => {
    if (!isTrackingParam(key)) {
      keptParams.push([key, value]);
    }
  });
  keptParams.sort(([a], [b]) => a.localeCompare(b));

  url.search = "";
  for (const [key, value] of keptParams) {
    url.searchParams.append(key, value);
  }

  if (url.pathname.length > 1 && url.pathname.endsWith("/")) {
    url.pathname = url.pathname.replace(/\/+$/, "");
  }

  return url.toString();
}

/**
 * Validates an external course URL and detects its official platform.
 * Returns a typed failure result rather than throwing for malformed input.
 */
export function detectCoursePlatformUrl(rawInput: string): UrlDetectionResult {
  const rawUrl = rawInput.trim();
  if (!rawUrl) {
    return {
      valid: false,
      rawUrl,
      code: "EMPTY_URL",
      message: "Enter a course URL to validate and detect its platform.",
    };
  }

  // Reject embedded control characters or internal whitespace
  if (/[\u0000-\u001F\u007F]/.test(rawUrl)) {
    return {
      valid: false,
      rawUrl,
      code: "INVALID_URL",
      message: "URL contains invalid control characters.",
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return {
      valid: false,
      rawUrl,
      code: "INVALID_URL",
      message: "Enter a valid URL starting with http:// or https://.",
    };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return {
      valid: false,
      rawUrl,
      code: "UNSUPPORTED_PROTOCOL",
      message: "Only http:// and https:// URLs are supported.",
    };
  }

  if (parsed.username !== "" || parsed.password !== "") {
    return {
      valid: false,
      rawUrl,
      code: "EMBEDDED_CREDENTIALS",
      message:
        "URLs containing embedded usernames or passwords are not allowed.",
    };
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!hostname || hostname.includes("..")) {
    return {
      valid: false,
      rawUrl,
      code: "INVALID_HOST",
      message: "Enter a URL with a valid hostname.",
    };
  }

  if (
    YOUTUBE_HOSTNAMES.has(hostname) ||
    YOUTUBE_SHORT_HOSTNAMES.has(hostname)
  ) {
    return detectYouTube(parsed, rawUrl, hostname);
  }

  if (APNA_COLLEGE_HOSTNAMES.has(hostname)) {
    return detectApnaCollege(parsed, rawUrl, hostname);
  }

  if (UDEMY_HOSTNAMES.has(hostname)) {
    return detectUdemy(parsed, rawUrl, hostname);
  }

  if (COURSERA_HOSTNAMES.has(hostname)) {
    return detectCoursera(parsed, rawUrl, hostname);
  }

  const warnings: string[] = [];
  if (parsed.protocol === "http:") {
    warnings.push("This URL uses HTTP instead of HTTPS.");
  }

  return {
    valid: true,
    rawUrl,
    canonicalUrl: cleanGenericUrl(parsed),
    hostname,
    provider: "other",
    coursePlatform: "Other",
    resourceKind: "website",
    resourceLabel: "External website",
    warnings,
  };
}

/**
 * Convenience helper returning only the normalized canonical URL for a valid
 * link, or null when invalid.
 */
export function canonicalizeCourseUrl(rawInput: string): string | null {
  const result = detectCoursePlatformUrl(rawInput);
  return result.valid ? result.canonicalUrl : null;
}

/**
 * Compares a detected URL against existing workspace courses using canonical
 * URLs and YouTube video/playlist IDs. Never relies on title matching alone.
 */
export function findDuplicateCourse(
  detected: DetectedPlatformUrl,
  existingCourses: readonly CourseRecord[],
): DuplicateCourseMatch | null {
  for (const course of existingCourses) {
    if (!course.courseUrl?.trim()) continue;
    const existing = detectCoursePlatformUrl(course.courseUrl);
    if (!existing.valid) continue;

    if (
      detected.provider === "youtube" &&
      existing.provider === "youtube"
    ) {
      if (
        detected.youtubePlaylistId &&
        existing.youtubePlaylistId &&
        detected.youtubePlaylistId === existing.youtubePlaylistId &&
        detected.resourceKind === "youtube-playlist"
      ) {
        return {
          courseId: course.id,
          courseTitle: course.title,
          platform: course.platform,
          matchedUrl: course.courseUrl,
          reason: "youtube-playlist-id",
        };
      }

      if (
        detected.youtubeVideoId &&
        existing.youtubeVideoId &&
        detected.youtubeVideoId === existing.youtubeVideoId
      ) {
        return {
          courseId: course.id,
          courseTitle: course.title,
          platform: course.platform,
          matchedUrl: course.courseUrl,
          reason: "youtube-video-id",
        };
      }
    }

    if (
      detected.provider === "apna-college" &&
      existing.provider === "apna-college" &&
      detected.courseSlug &&
      existing.courseSlug &&
      detected.courseSlug === existing.courseSlug
    ) {
      return {
        courseId: course.id,
        courseTitle: course.title,
        platform: course.platform,
        matchedUrl: course.courseUrl,
        reason: "apna-college-course-id",
      };
    }

    if (existing.canonicalUrl === detected.canonicalUrl) {
      return {
        courseId: course.id,
        courseTitle: course.title,
        platform: course.platform,
        matchedUrl: course.courseUrl,
        reason: "canonical-url",
      };
    }
  }

  return null;
}

/**
 * Checks whether an edited course URL duplicates another course.
 * Skips the duplicate check when the URL is unchanged from the course's saved
 * URL so courses that already share a URL can still edit other fields.
 */
export function findDuplicateOnCourseEdit(
  nextUrl: string,
  savedUrl: string,
  currentCourseId: string,
  existingCourses: readonly CourseRecord[],
): DuplicateCourseMatch | null {
  const trimmedNext = nextUrl.trim();
  const trimmedSaved = savedUrl.trim();
  if (!trimmedNext || trimmedNext === trimmedSaved) {
    return null;
  }

  const detected = detectCoursePlatformUrl(trimmedNext);
  if (!detected.valid) {
    return null;
  }

  return findDuplicateCourse(
    detected,
    existingCourses.filter((course) => course.id !== currentCourseId),
  );
}

export function getProviderFromCoursePlatform(
  platform: string,
): IntegrationProvider {
  if (platform === "YouTube") return "youtube";
  if (platform === "Apna College") return "apna-college";
  if (platform === "Udemy") return "udemy";
  if (platform === "Coursera") return "coursera";
  return "other";
}
