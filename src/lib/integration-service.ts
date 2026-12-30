import type { CoursePlatform } from "@/types";
import type { IntegrationPreferences } from "@/types/integration";

/**
 * Storage service for non-sensitive integration UI preferences only.
 *
 * Security invariants:
 * - Never stores API keys, OAuth access/refresh tokens, client secrets,
 *   fake connection records, sync timestamps, or cached runtime API statuses.
 * - Runtime validation explicitly rejects any forbidden secret/connection key.
 */
export const INTEGRATIONS_STORAGE_KEY = "coursetrack:integrations:v1";

const VALID_IMPORT_PLATFORMS = new Set<CoursePlatform>([
  "YouTube",
  "Apna College",
  "Udemy",
  "Coursera",
  "Other",
]);

const ALLOWED_KEYS = new Set([
  "version",
  "preferredImportPlatform",
  "autoDetectPlatformFromUrl",
  "showManualFallbackTips",
  "dismissedNotices",
  "updatedAt",
]);

const FORBIDDEN_KEY_PATTERN =
  /(token|secret|apikey|api_key|password|credential|oauth|session|connected|synced|runtimestatus|connections)/i;

const MAX_DISMISSED_NOTICES = 20;
const NOTICE_ID_PATTERN = /^[a-z0-9][a-z0-9._:-]{0,63}$/i;

export function createDefaultIntegrationPreferences(): IntegrationPreferences {
  return {
    version: 1,
    preferredImportPlatform: "YouTube",
    autoDetectPlatformFromUrl: true,
    showManualFallbackTips: true,
    dismissedNotices: [],
    updatedAt: "1970-01-01T00:00:00.000Z",
  };
}

export function isValidIntegrationPreferences(
  value: unknown,
): value is IntegrationPreferences {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }

  const record = value as Record<string, unknown>;

  // Reject any unexpected or secret-like fields outright
  for (const key of Object.keys(record)) {
    if (!ALLOWED_KEYS.has(key) || FORBIDDEN_KEY_PATTERN.test(key)) {
      return false;
    }
  }

  if (record.version !== 1) return false;
  if (
    typeof record.preferredImportPlatform !== "string" ||
    !VALID_IMPORT_PLATFORMS.has(record.preferredImportPlatform as CoursePlatform)
  ) {
    return false;
  }
  if (typeof record.autoDetectPlatformFromUrl !== "boolean") return false;
  if (typeof record.showManualFallbackTips !== "boolean") return false;
  if (typeof record.updatedAt !== "string" || !record.updatedAt.trim()) {
    return false;
  }

  if (!Array.isArray(record.dismissedNotices)) return false;
  if (record.dismissedNotices.length > MAX_DISMISSED_NOTICES) return false;
  for (const item of record.dismissedNotices) {
    if (typeof item !== "string" || !NOTICE_ID_PATTERN.test(item)) {
      return false;
    }
  }

  return true;
}

export function normalizeIntegrationPreferences(
  input: IntegrationPreferences,
): IntegrationPreferences {
  const uniqueNotices = Array.from(
    new Set(
      input.dismissedNotices.filter((id) => NOTICE_ID_PATTERN.test(id)),
    ),
  ).slice(0, MAX_DISMISSED_NOTICES);

  return {
    version: 1,
    preferredImportPlatform: VALID_IMPORT_PLATFORMS.has(
      input.preferredImportPlatform,
    )
      ? input.preferredImportPlatform
      : "YouTube",
    autoDetectPlatformFromUrl: Boolean(input.autoDetectPlatformFromUrl),
    showManualFallbackTips: Boolean(input.showManualFallbackTips),
    dismissedNotices: uniqueNotices,
    updatedAt: new Date().toISOString(),
  };
}

export function isNoticeDismissed(
  prefs: IntegrationPreferences,
  noticeId: string,
): boolean {
  return prefs.dismissedNotices.includes(noticeId);
}
