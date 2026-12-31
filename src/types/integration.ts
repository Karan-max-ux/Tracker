import type { CoursePlatform, LessonType } from "./index";

/**
 * Browser-safe shared integration contracts.
 *
 * IMPORTANT: Never add OAuth tokens, refresh tokens, client secrets, API keys,
 * or server-only database records to this file. Future server-only types must
 * live in server-specific modules guarded by `import "server-only"`.
 */

export type IntegrationProvider =
  | "youtube"
  | "apna-college"
  | "udemy"
  | "coursera"
  | "google-calendar"
  | "other";

/**
 * Honest integration status values that keep API configuration distinct from
 * authenticated user connections.
 */
export type IntegrationStatus =
  | "available"
  | "not-configured"
  | "not-connected"
  | "manual-only"
  | "manual-import-available"
  | "requires-backend"
  | "error";

export type IntegrationIconName =
  | "play-square"
  | "code-2"
  | "graduation-cap"
  | "book-marked"
  | "calendar"
  | "globe";

export type IntegrationCategory = "course-import" | "calendar-sync";

export interface IntegrationErrorInfo {
  code:
    | "INVALID_URL"
    | "UNSUPPORTED_PROTOCOL"
    | "EMBEDDED_CREDENTIALS"
    | "UNSUPPORTED_PLATFORM"
    | "NOT_CONFIGURED"
    | "REQUIRES_BACKEND"
    | "DUPLICATE_COURSE"
    | "NOT_FOUND"
    | "PRIVATE_OR_RESTRICTED"
    | "QUOTA_EXCEEDED"
    | "RATE_LIMITED"
    | "UPSTREAM_ERROR";
  message: string;
  retryable: boolean;
  occurredAt: string; // ISO timestamp
}

export interface IntegrationCapabilities {
  supportsPublicUrlImport: boolean;
  supportsPlaylistImport: boolean;
  supportsLessonDurations: boolean;
  supportsManualCourseCreation: boolean;
  supportsSyllabusPaste: boolean;
  supportsOAuthConnection: boolean;
  supportsProgressSync: boolean;
  supportsCalendarRead: boolean;
  supportsCalendarWrite: boolean;
}

export interface IntegrationCapabilityItem {
  label: string;
  detail: string;
  supported: boolean;
}

export interface IntegrationDefinition {
  id: IntegrationProvider;
  name: string;
  subtitle: string;
  description: string;
  category: IntegrationCategory;
  defaultStatus: IntegrationStatus;
  statusLabel: string;
  metaLabel: string;
  icon: IntegrationIconName;
  coursePlatform?: CoursePlatform;
  capabilities: IntegrationCapabilities;
  capabilitySummary: IntegrationCapabilityItem[];
  limitations: string[];
  setupRequirements: string[];
  targetPhase: "Phase 6G.2" | "Phase 6G.3" | "Phase 7";
  primaryActionLabel: string;
  manualFallbackLabel?: string;
  manualFallbackHref?: string;
}

/**
 * Strictly non-sensitive UI preferences persisted in localStorage under
 * `coursetrack:integrations:v1`. Must never contain tokens, keys, secrets,
 * fake connections, sync timestamps, or cached runtime API availability.
 */
export interface IntegrationPreferences {
  version: 1;
  preferredImportPlatform: CoursePlatform;
  autoDetectPlatformFromUrl: boolean;
  showManualFallbackTips: boolean;
  dismissedNotices: string[];
  updatedAt: string; // ISO timestamp
}

export type DetectedResourceKind =
  | "youtube-video"
  | "youtube-playlist"
  | "youtube-short"
  | "youtube-education"
  | "apna-college-course"
  | "udemy-course"
  | "coursera-course"
  | "coursera-specialization"
  | "coursera-certificate"
  | "website";

export interface DetectedPlatformUrl {
  valid: true;
  rawUrl: string;
  canonicalUrl: string;
  hostname: string;
  provider: IntegrationProvider;
  coursePlatform: CoursePlatform;
  resourceKind: DetectedResourceKind;
  resourceLabel: string;
  youtubeVideoId?: string;
  youtubePlaylistId?: string;
  courseSlug?: string;
  externalUnitId?: string;
  suggestedTitle?: string;
  warnings: string[];
}

export type UrlDetectionErrorCode =
  | "EMPTY_URL"
  | "INVALID_URL"
  | "UNSUPPORTED_PROTOCOL"
  | "EMBEDDED_CREDENTIALS"
  | "INVALID_HOST";

export interface UrlDetectionFailure {
  valid: false;
  rawUrl: string;
  code: UrlDetectionErrorCode;
  message: string;
}

export type UrlDetectionResult = DetectedPlatformUrl | UrlDetectionFailure;

export interface DuplicateCourseMatch {
  courseId: string;
  courseTitle: string;
  platform: CoursePlatform;
  matchedUrl: string;
  reason:
    | "canonical-url"
    | "youtube-video-id"
    | "youtube-playlist-id"
    | "apna-college-course-id";
}

/**
 * Browser-safe import preview contracts for future server-side metadata
 * adapters (Phase 6G.3+). Not populated by Phase 6G.2.
 */
export interface ImportedLesson {
  externalId?: string;
  title: string;
  durationMinutes: number;
  durationKnown: boolean;
  type: LessonType;
  sourceUrl?: string;
  position: number;
}

export interface ImportedModule {
  externalId?: string;
  title: string;
  order: number;
  lessons: ImportedLesson[];
}

export interface ImportedCourseMetadata {
  provider: IntegrationProvider;
  sourceUrl: string;
  canonicalUrl: string;
  externalId?: string;
  title: string;
  description: string;
  instructor: string;
  thumbnailUrl?: string;
  totalDurationMinutes: number;
  modules: ImportedModule[];
  partial: boolean;
  skippedItemCount: number;
  warnings: string[];
  fetchedAt: string; // ISO timestamp
}
