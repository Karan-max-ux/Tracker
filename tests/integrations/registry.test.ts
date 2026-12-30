import { describe, expect, it } from "vitest";
import {
  INTEGRATION_REGISTRY,
  INTEGRATION_STATUS_LABELS,
  getAllIntegrations,
  getCourseImportIntegrations,
  getIntegrationDefinition,
} from "@/lib/integrations/registry";

describe("integration provider registry", () => {
  it("registers all six expected providers with unique IDs", () => {
    const all = getAllIntegrations();
    expect(all).toHaveLength(6);
    expect(all.map((item) => item.id)).toEqual([
      "youtube",
      "apna-college",
      "udemy",
      "coursera",
      "google-calendar",
      "other",
    ]);
    expect(INTEGRATION_REGISTRY).toBe(all);
  });

  it("never defaults any provider to connected or API synced", () => {
    for (const provider of getAllIntegrations()) {
      expect(provider.defaultStatus).not.toBe("connected");
      expect(provider.statusLabel.toLowerCase()).not.toBe("connected");
      expect(provider.metaLabel.toLowerCase()).not.toContain("api synced");
      expect(provider.statusLabel).toBe(
        INTEGRATION_STATUS_LABELS[provider.defaultStatus],
      );
    }
  });

  it("defines accurate YouTube capabilities and progress-tracking limitations", () => {
    const youtube = getIntegrationDefinition("youtube");
    expect(youtube.defaultStatus).toBe("not-configured");
    expect(youtube.coursePlatform).toBe("YouTube");
    expect(youtube.targetPhase).toBe("Phase 6G.3");
    expect(youtube.capabilities.supportsPublicUrlImport).toBe(true);
    expect(youtube.capabilities.supportsPlaylistImport).toBe(true);
    expect(youtube.capabilities.supportsLessonDurations).toBe(true);
    expect(youtube.capabilities.supportsManualCourseCreation).toBe(true);
    expect(youtube.capabilities.supportsProgressSync).toBe(false);
    expect(youtube.capabilities.supportsOAuthConnection).toBe(false);
  });

  it("keeps Udemy and Coursera manual-only without consumer API sync", () => {
    for (const id of ["udemy", "coursera"] as const) {
      const provider = getIntegrationDefinition(id);
      expect(provider.defaultStatus).toBe("manual-only");
      expect(provider.capabilities.supportsPublicUrlImport).toBe(false);
      expect(provider.capabilities.supportsPlaylistImport).toBe(false);
      expect(provider.capabilities.supportsLessonDurations).toBe(false);
      expect(provider.capabilities.supportsOAuthConnection).toBe(false);
      expect(provider.capabilities.supportsProgressSync).toBe(false);
      expect(provider.capabilities.supportsManualCourseCreation).toBe(true);
      expect(provider.capabilities.supportsSyllabusPaste).toBe(true);
      expect(provider.manualFallbackHref).toBeTruthy();
    }
  });

  it("marks Google Calendar as requiring backend infrastructure in Phase 7", () => {
    const calendar = getIntegrationDefinition("google-calendar");
    expect(calendar.category).toBe("calendar-sync");
    expect(calendar.defaultStatus).toBe("requires-backend");
    expect(calendar.targetPhase).toBe("Phase 7");
    expect(calendar.capabilities.supportsOAuthConnection).toBe(true);
    expect(calendar.capabilities.supportsCalendarRead).toBe(true);
    expect(calendar.capabilities.supportsCalendarWrite).toBe(true);
    expect(calendar.manualFallbackHref).toBeUndefined();
  });

  it("ensures Other Websites does not promise automatic metadata extraction", () => {
    const other = getIntegrationDefinition("other");
    expect(other.defaultStatus).toBe("manual-only");
    expect(other.capabilities.supportsPublicUrlImport).toBe(false);
    expect(other.capabilities.supportsPlaylistImport).toBe(false);
    expect(other.capabilities.supportsLessonDurations).toBe(false);
    expect(other.capabilities.supportsManualCourseCreation).toBe(true);
    expect(other.limitations.some((l) => l.toLowerCase().includes("ssrf"))).toBe(
      true,
    );
  });

  it("defines Apna College with honest manual-import capabilities and no account sync", () => {
    const apna = getIntegrationDefinition("apna-college");
    expect(apna.name).toBe("Apna College");
    expect(apna.defaultStatus).toBe("manual-import-available");
    expect(apna.statusLabel).toBe("Manual import available");
    expect(apna.coursePlatform).toBe("Apna College");
    expect(apna.capabilities.supportsPublicUrlImport).toBe(false);
    expect(apna.capabilities.supportsPlaylistImport).toBe(false);
    expect(apna.capabilities.supportsLessonDurations).toBe(false);
    expect(apna.capabilities.supportsOAuthConnection).toBe(false);
    expect(apna.capabilities.supportsProgressSync).toBe(false);
    expect(apna.capabilities.supportsManualCourseCreation).toBe(true);
    expect(apna.capabilities.supportsSyllabusPaste).toBe(true);
    expect(apna.manualFallbackHref).toBe(
      "/courses/new?mode=url&platform=Apna+College",
    );
  });

  it("filters course-import providers excluding Google Calendar", () => {
    const importers = getCourseImportIntegrations();
    expect(importers.map((item) => item.id)).toEqual([
      "youtube",
      "apna-college",
      "udemy",
      "coursera",
      "other",
    ]);
  });
});
