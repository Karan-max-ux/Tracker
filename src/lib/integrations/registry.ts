import type {
  IntegrationDefinition,
  IntegrationProvider,
  IntegrationStatus,
} from "@/types/integration";

/**
 * Single source of truth for CourseTrack integration providers, honest
 * default statuses, capabilities, limitations, and setup requirements.
 */
export const INTEGRATION_STATUS_LABELS: Record<IntegrationStatus, string> = {
  available: "Available",
  "not-configured": "Not configured",
  "not-connected": "Not connected",
  "manual-only": "Manual only",
  "manual-import-available": "Manual import available",
  "requires-backend": "Requires backend",
  error: "Error",
};

export const INTEGRATION_REGISTRY: readonly IntegrationDefinition[] = [
  {
    id: "youtube",
    name: "YouTube",
    subtitle: "Public video & playlist metadata import",
    description:
      "Detects public YouTube videos, shorts, and playlists locally. Public playlist titles, video order, and durations can be imported through the server-side YouTube Data API v3 route when YOUTUBE_API_KEY is configured.",
    category: "course-import",
    defaultStatus: "not-configured",
    statusLabel: INTEGRATION_STATUS_LABELS["not-configured"],
    metaLabel: "Playlist import · Server status checked live",
    icon: "play-square",
    coursePlatform: "YouTube",
    capabilities: {
      supportsPublicUrlImport: true,
      supportsPlaylistImport: true,
      supportsLessonDurations: true,
      supportsManualCourseCreation: true,
      supportsSyllabusPaste: true,
      supportsOAuthConnection: false,
      supportsProgressSync: false,
      supportsCalendarRead: false,
      supportsCalendarWrite: false,
    },
    capabilitySummary: [
      {
        label: "URL & ID detection",
        detail: "Recognizes watch, youtu.be, shorts, playlist, and education links locally.",
        supported: true,
      },
      {
        label: "Public video & playlist metadata",
        detail: "Available when YOUTUBE_API_KEY is configured on the server.",
        supported: true,
      },
      {
        label: "Video durations",
        detail: "Provided by YouTube Data API v3 for accessible public or unlisted videos.",
        supported: true,
      },
      {
        label: "Manual course creation & completion",
        detail: "Add lessons manually and mark them complete inside CourseTrack.",
        supported: true,
      },
      {
        label: "Automatic watch-progress tracking",
        detail: "Not supported — YouTube deprecated Watch History and Watch Later API endpoints.",
        supported: false,
      },
    ],
    limitations: [
      "Automatic playlist metadata import requires YOUTUBE_API_KEY on the server; otherwise continue in Manual Entry.",
      "Private, deleted, and region-restricted videos cannot be imported automatically.",
      "YouTube watch history cannot be synced via the official API; track lesson completion manually.",
    ],
    setupRequirements: [
      "Enable YouTube Data API v3 in a Google Cloud project.",
      "Configure YOUTUBE_API_KEY strictly on the server (never NEXT_PUBLIC_*).",
      "Quota pool defaults to 10,000 units/day; server-side rate limiting and item limits apply.",
    ],
    targetPhase: "Phase 6G.3",
    primaryActionLabel: "View Details",
    manualFallbackLabel: "Import URL",
    manualFallbackHref: "/courses/new?mode=url&platform=YouTube",
  },
  {
    id: "apna-college",
    name: "Apna College",
    subtitle: "URL detection & manual entry",
    description:
      "Detects official Apna College batch URLs locally and checks for duplicates across unit deep links. Automatic account connection and batch import are not available; no Apna College password is requested or stored.",
    category: "course-import",
    defaultStatus: "manual-import-available",
    statusLabel: INTEGRATION_STATUS_LABELS["manual-import-available"],
    metaLabel: "URL detection · Manual entry",
    icon: "code-2",
    coursePlatform: "Apna College",
    capabilities: {
      supportsPublicUrlImport: false,
      supportsPlaylistImport: false,
      supportsLessonDurations: false,
      supportsManualCourseCreation: true,
      supportsSyllabusPaste: true,
      supportsOAuthConnection: false,
      supportsProgressSync: false,
      supportsCalendarRead: false,
      supportsCalendarWrite: false,
    },
    capabilitySummary: [
      {
        label: "URL detection & duplicate check",
        detail:
          "Recognizes official apnacollege.in/path-player?courseid=... URLs and prevents duplicate batch imports across unit IDs.",
        supported: true,
      },
      {
        label: "Manual curriculum entry",
        detail:
          "Add modules, lessons, optional source links, and optional durations directly inside CourseTrack.",
        supported: true,
      },
      {
        label: "Automatic batch import",
        detail:
          "Not available — Apna College does not provide a public learner API or OAuth flow.",
        supported: false,
      },
      {
        label: "Automatic video duration retrieval",
        detail:
          "Not available — unknown durations stay marked unknown and are never fabricated.",
        supported: false,
      },
      {
        label: "Automatic progress synchronization",
        detail:
          "Not available — mark lessons complete manually inside CourseTrack.",
        supported: false,
      },
    ],
    limitations: [
      "Automatic account connection is not available; CourseTrack never requests or stores Apna College passwords, cookies, or session tokens.",
      "CourseTrack does not scrape Apna College pages or call undocumented path-player endpoints.",
      "Batch curriculum and progress must be tracked manually inside CourseTrack.",
    ],
    setupRequirements: [
      "No account connection or API key is required for manual curriculum entry.",
      "Paste an official Apna College course URL on Add Course to detect the batch slug and prefill Manual Entry.",
    ],
    targetPhase: "Phase 6G.2",
    primaryActionLabel: "View Details",
    manualFallbackLabel: "Add Course",
    manualFallbackHref: "/courses/new?mode=url&platform=Apna+College",
  },
  {
    id: "udemy",
    name: "Udemy",
    subtitle: "Manual course entry & syllabus paste",
    description:
      "Udemy discontinued its Affiliate API v2.0 on January 1, 2025. Consumer account enrollment and progress sync are unavailable, so courses are added manually.",
    category: "course-import",
    defaultStatus: "manual-only",
    statusLabel: INTEGRATION_STATUS_LABELS["manual-only"],
    metaLabel: "Manual entry · No consumer API",
    icon: "graduation-cap",
    coursePlatform: "Udemy",
    capabilities: {
      supportsPublicUrlImport: false,
      supportsPlaylistImport: false,
      supportsLessonDurations: false,
      supportsManualCourseCreation: true,
      supportsSyllabusPaste: true,
      supportsOAuthConnection: false,
      supportsProgressSync: false,
      supportsCalendarRead: false,
      supportsCalendarWrite: false,
    },
    capabilitySummary: [
      {
        label: "URL detection & duplicate check",
        detail: "Normalizes official udemy.com/course/ URLs and checks for duplicates.",
        supported: true,
      },
      {
        label: "Manual course creation",
        detail: "Add course metadata, modules, lessons, and durations directly.",
        supported: true,
      },
      {
        label: "Syllabus paste workflow",
        detail: "Copy your course outline into Manual Entry (automated parsing planned later).",
        supported: true,
      },
      {
        label: "Public consumer metadata API",
        detail: "Unavailable — Udemy Affiliate API v2.0 was discontinued January 1, 2025.",
        supported: false,
      },
      {
        label: "Enrollment & progress sync",
        detail: "Unsupported for individual learners (Udemy Business API is Enterprise-only).",
        supported: false,
      },
    ],
    limitations: [
      "No official consumer API exists to retrieve Udemy course syllabi, durations, or enrollments.",
      "CourseTrack does not scrape private Udemy pages or bypass authentication.",
      "Track completed lectures manually inside CourseTrack.",
    ],
    setupRequirements: [
      "No API key or connection is required for manual course tracking.",
      "Paste any official Udemy course URL on the Add Course screen to prefill Manual Entry.",
    ],
    targetPhase: "Phase 6G.2",
    primaryActionLabel: "View Details",
    manualFallbackLabel: "Add Manually",
    manualFallbackHref: "/courses/new?mode=manual&platform=Udemy",
  },
  {
    id: "coursera",
    name: "Coursera",
    subtitle: "Manual course entry & syllabus paste",
    description:
      "Coursera does not offer an open consumer progress API. Official APIs require Enterprise or partner credentials, so individual courses are tracked manually.",
    category: "course-import",
    defaultStatus: "manual-only",
    statusLabel: INTEGRATION_STATUS_LABELS["manual-only"],
    metaLabel: "Manual entry · No consumer API",
    icon: "book-marked",
    coursePlatform: "Coursera",
    capabilities: {
      supportsPublicUrlImport: false,
      supportsPlaylistImport: false,
      supportsLessonDurations: false,
      supportsManualCourseCreation: true,
      supportsSyllabusPaste: true,
      supportsOAuthConnection: false,
      supportsProgressSync: false,
      supportsCalendarRead: false,
      supportsCalendarWrite: false,
    },
    capabilitySummary: [
      {
        label: "URL detection & duplicate check",
        detail: "Recognizes official coursera.org/learn, specializations, and certificate links.",
        supported: true,
      },
      {
        label: "Manual course creation",
        detail: "Create courses with custom modules, lesson durations, and target dates.",
        supported: true,
      },
      {
        label: "Syllabus paste workflow",
        detail: "Keep your syllabus alongside your manual course setup.",
        supported: true,
      },
      {
        label: "Public consumer progress API",
        detail: "Unavailable — modern Coursera APIs are restricted to Enterprise/Campus partners.",
        supported: false,
      },
      {
        label: "Enrollment & progress sync",
        detail: "Unsupported for individual learner accounts.",
        supported: false,
      },
    ],
    limitations: [
      "Unauthenticated legacy catalog endpoints are restricted and unreliable.",
      "CourseTrack does not scrape Coursera pages or request your Coursera password.",
      "Progress must be updated manually inside CourseTrack.",
    ],
    setupRequirements: [
      "No API key or connection is required for manual course tracking.",
      "Paste any official Coursera link on the Add Course screen to prefill Manual Entry.",
    ],
    targetPhase: "Phase 6G.2",
    primaryActionLabel: "View Details",
    manualFallbackLabel: "Add Manually",
    manualFallbackHref: "/courses/new?mode=manual&platform=Coursera",
  },
  {
    id: "google-calendar",
    name: "Google Calendar",
    subtitle: "Study-session calendar sync",
    description:
      "Planned for Phase 7 with backend authentication and encrypted server-side token storage. Will push study sessions to a dedicated CourseTrack calendar with optional free/busy checks.",
    category: "calendar-sync",
    defaultStatus: "requires-backend",
    statusLabel: INTEGRATION_STATUS_LABELS["requires-backend"],
    metaLabel: "Planned · Phase 7 backend",
    icon: "calendar",
    capabilities: {
      supportsPublicUrlImport: false,
      supportsPlaylistImport: false,
      supportsLessonDurations: false,
      supportsManualCourseCreation: false,
      supportsSyllabusPaste: false,
      supportsOAuthConnection: true,
      supportsProgressSync: false,
      supportsCalendarRead: true,
      supportsCalendarWrite: true,
    },
    capabilitySummary: [
      {
        label: "Dedicated secondary calendar push",
        detail: "Planned via least-privilege calendar.app.created scope in Phase 7.",
        supported: true,
      },
      {
        label: "Optional free/busy conflict overlay",
        detail: "Planned via calendar.events.freebusy without reading private event titles.",
        supported: true,
      },
      {
        label: "Browser-only OAuth token storage",
        detail: "Forbidden — OAuth tokens are never stored in localStorage.",
        supported: false,
      },
      {
        label: "Active connection right now",
        detail: "Unavailable until Phase 7 adds user authentication and database persistence.",
        supported: false,
      },
    ],
    limitations: [
      "Requires backend user accounts, CSRF state + PKCE OAuth routes, and encrypted token storage.",
      "Google Calendar API scopes are classified as Sensitive Scopes and require OAuth verification for public launch.",
      "CourseTrack does not display a connected or syncing status until real OAuth exists.",
    ],
    setupRequirements: [
      "Phase 7: Authenticated backend and Postgres database for OAuthAccount & CalendarSyncRecord.",
      "Phase 7: Google Cloud OAuth 2.0 credentials (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET).",
      "Phase 7: Server-side token encryption key and programmatic revocation endpoint.",
    ],
    targetPhase: "Phase 7",
    primaryActionLabel: "View Details",
  },
  {
    id: "other",
    name: "Other Websites",
    subtitle: "edX, Frontend Masters, docs & custom links",
    description:
      "Validate and normalize any external HTTP or HTTPS learning link locally, check for duplicates, and prefill Manual Entry with your course URL.",
    category: "course-import",
    defaultStatus: "manual-only",
    statusLabel: INTEGRATION_STATUS_LABELS["manual-only"],
    metaLabel: "Any HTTP(S) URL · Manual entry",
    icon: "globe",
    coursePlatform: "Other",
    capabilities: {
      supportsPublicUrlImport: false,
      supportsPlaylistImport: false,
      supportsLessonDurations: false,
      supportsManualCourseCreation: true,
      supportsSyllabusPaste: true,
      supportsOAuthConnection: false,
      supportsProgressSync: false,
      supportsCalendarRead: false,
      supportsCalendarWrite: false,
    },
    capabilitySummary: [
      {
        label: "Safe HTTP/HTTPS URL validation",
        detail: "Rejects unsupported protocols, malformed URLs, and embedded credentials.",
        supported: true,
      },
      {
        label: "Duplicate course detection",
        detail: "Compares canonicalized URLs against courses already in your workspace.",
        supported: true,
      },
      {
        label: "Manual course creation & syllabus paste",
        detail: "Add any external course with custom modules, lessons, and deadlines.",
        supported: true,
      },
      {
        label: "Guaranteed automatic extraction",
        detail: "Not supported — arbitrary server-side URL fetching is disabled for security.",
        supported: false,
      },
    ],
    limitations: [
      "CourseTrack does not fetch arbitrary user-supplied URLs from the server (prevents SSRF).",
      "No metadata, syllabus, or progress extraction is guaranteed for third-party sites.",
    ],
    setupRequirements: [
      "No setup required. Paste any valid HTTP or HTTPS course link in Add Course.",
    ],
    targetPhase: "Phase 6G.2",
    primaryActionLabel: "View Details",
    manualFallbackLabel: "Import Course",
    manualFallbackHref: "/courses/new?mode=url&platform=Other",
  },
];

export const INTEGRATION_MAP: Record<IntegrationProvider, IntegrationDefinition> =
  INTEGRATION_REGISTRY.reduce(
    (acc, item) => {
      acc[item.id] = item;
      return acc;
    },
    {} as Record<IntegrationProvider, IntegrationDefinition>,
  );

export function getIntegrationDefinition(
  provider: IntegrationProvider,
): IntegrationDefinition {
  return INTEGRATION_MAP[provider];
}

export function getAllIntegrations(): readonly IntegrationDefinition[] {
  return INTEGRATION_REGISTRY;
}

export function getCourseImportIntegrations(): readonly IntegrationDefinition[] {
  return INTEGRATION_REGISTRY.filter(
    (item) => item.category === "course-import",
  );
}

export interface YouTubeRuntimeStatus {
  status: "loading" | "configured" | "not-configured" | "error";
  maxItems: number | null;
}

/**
 * Applies live server-side YouTube API configuration status without exposing
 * secrets or misreporting loading/error states as "Not configured".
 */
export function resolveYouTubeIntegration(
  definition: IntegrationDefinition,
  runtime: YouTubeRuntimeStatus,
): IntegrationDefinition {
  if (definition.id !== "youtube") {
    return definition;
  }

  const limitText = runtime.maxItems
    ? `up to ${runtime.maxItems} videos per import`
    : "server-enforced item limits";

  if (runtime.status === "loading") {
    return {
      ...definition,
      defaultStatus: "not-configured",
      statusLabel: "Checking status…",
      metaLabel: "Checking server API configuration…",
    };
  }

  if (runtime.status === "configured") {
    return {
      ...definition,
      defaultStatus: "available",
      statusLabel: "Configured",
      metaLabel: runtime.maxItems
        ? `API configured · Up to ${runtime.maxItems} videos/import`
        : "API configured · Playlist import ready",
      description:
        "YouTube Data API v3 is configured on the server. Paste a public YouTube playlist URL in Add Course to preview video titles, order, and durations before saving.",
      limitations: [
        `Each import retrieves ${limitText}; larger playlists return a partial import warning.`,
        "Private, deleted, and region-restricted videos cannot be imported automatically.",
        "YouTube watch history cannot be synced via the official API; track lesson completion manually.",
      ],
      setupRequirements: [
        "Server-side YOUTUBE_API_KEY is active (never exposed to the browser).",
        `Playlist imports are limited to ${limitText}.`,
        "Quota pool defaults to 10,000 units/day; server-side rate limiting applies.",
      ],
    };
  }

  if (runtime.status === "error") {
    return {
      ...definition,
      defaultStatus: "error",
      statusLabel: "Status unavailable",
      metaLabel: "Could not verify server configuration",
      description:
        "URL detection works locally, but CourseTrack could not reach the server endpoint to verify whether YouTube Data API v3 is configured. Playlist import may still work on retry, or you can use Manual Entry.",
    };
  }

  return {
    ...definition,
    defaultStatus: "not-configured",
    statusLabel: INTEGRATION_STATUS_LABELS["not-configured"],
    metaLabel: "Manual entry active · API key not set",
    description:
      "URL detection works locally, but YOUTUBE_API_KEY is not configured on the server. Add a YouTube API key to enable automatic playlist metadata retrieval, or continue in Manual Entry.",
  };
}
