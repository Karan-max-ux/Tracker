import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  INTEGRATIONS_STORAGE_KEY,
  createDefaultIntegrationPreferences,
  isNoticeDismissed,
  isValidIntegrationPreferences,
  normalizeIntegrationPreferences,
} from "@/lib/integration-service";
import { readFromStorage, removeFromStorage, writeToStorage } from "@/lib/storage";

function createMockLocalStorage() {
  const store = new Map<string, string>();
  return {
    getItem: vi.fn((key: string) => store.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => {
      store.set(key, value);
    }),
    removeItem: vi.fn((key: string) => {
      store.delete(key);
    }),
    clear: vi.fn(() => {
      store.clear();
    }),
    get length() {
      return store.size;
    },
    key: vi.fn((index: number) => Array.from(store.keys())[index] ?? null),
  };
}

describe("integration preferences validation", () => {
  it("accepts valid default preferences", () => {
    const defaults = createDefaultIntegrationPreferences();
    expect(isValidIntegrationPreferences(defaults)).toBe(true);
  });

  it("rejects null, arrays, invalid versions, missing fields, and unknown platforms", () => {
    const valid = createDefaultIntegrationPreferences();
    expect(isValidIntegrationPreferences(null)).toBe(false);
    expect(isValidIntegrationPreferences(undefined)).toBe(false);
    expect(isValidIntegrationPreferences([])).toBe(false);
    expect(isValidIntegrationPreferences({ ...valid, version: 2 })).toBe(false);
    expect(
      isValidIntegrationPreferences({
        ...valid,
        preferredImportPlatform: "Skillshare",
      }),
    ).toBe(false);
    expect(
      isValidIntegrationPreferences({
        ...valid,
        autoDetectPlatformFromUrl: "yes",
      }),
    ).toBe(false);
    expect(
      isValidIntegrationPreferences({
        ...valid,
        showManualFallbackTips: 1,
      }),
    ).toBe(false);
    expect(isValidIntegrationPreferences({ ...valid, updatedAt: "" })).toBe(
      false,
    );
    expect(
      isValidIntegrationPreferences({
        ...valid,
        dismissedNotices: ["invalid notice with spaces!"],
      }),
    ).toBe(false);
  });

  it("rejects secrets, tokens, connection records, and cached runtime statuses", () => {
    const valid = createDefaultIntegrationPreferences();
    const forbiddenRecords = [
      { ...valid, apiKey: "placeholder" },
      { ...valid, accessToken: "placeholder" },
      { ...valid, refreshToken: "placeholder" },
      { ...valid, clientSecret: "placeholder" },
      { ...valid, oauthState: "placeholder" },
      { ...valid, connections: [] },
      { ...valid, lastSyncedAt: "2026-12-30T00:00:00.000Z" },
      { ...valid, runtimeStatus: "available" },
      { ...valid, connectedAt: "2026-12-30T00:00:00.000Z" },
      { ...valid, unexpectedField: true },
    ];

    for (const candidate of forbiddenRecords) {
      expect(isValidIntegrationPreferences(candidate)).toBe(false);
    }
  });

  it("normalizes preferences by deduplicating notices, dropping invalid IDs, and refreshing updatedAt", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-30T12:00:00.000Z"));

    const normalized = normalizeIntegrationPreferences({
      version: 1,
      preferredImportPlatform: "Coursera",
      autoDetectPlatformFromUrl: false,
      showManualFallbackTips: true,
      dismissedNotices: [
        "local-first-integrations-v1",
        "local-first-integrations-v1",
        "bad notice!",
        "notice_2",
      ],
      updatedAt: "1970-01-01T00:00:00.000Z",
    });

    expect(normalized.preferredImportPlatform).toBe("Coursera");
    expect(normalized.autoDetectPlatformFromUrl).toBe(false);
    expect(normalized.dismissedNotices).toEqual([
      "local-first-integrations-v1",
      "notice_2",
    ]);
    expect(normalized.updatedAt).toBe("2026-12-30T12:00:00.000Z");
    expect(isValidIntegrationPreferences(normalized)).toBe(true);
    expect(isNoticeDismissed(normalized, "local-first-integrations-v1")).toBe(
      true,
    );
    expect(isNoticeDismissed(normalized, "other-notice")).toBe(false);

    vi.useRealTimers();
  });
});

describe("integration localStorage roundtrip & recovery", () => {
  let mockStorage: ReturnType<typeof createMockLocalStorage>;

  beforeEach(() => {
    mockStorage = createMockLocalStorage();
    vi.stubGlobal("window", {
      localStorage: mockStorage,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("roundtrips valid preferences cleanly", () => {
    const fallback = createDefaultIntegrationPreferences();
    const saved = normalizeIntegrationPreferences({
      ...fallback,
      preferredImportPlatform: "Udemy",
      dismissedNotices: ["local-first-integrations-v1"],
    });

    const writeError = writeToStorage(INTEGRATIONS_STORAGE_KEY, saved);
    expect(writeError).toBeNull();

    const readResult = readFromStorage(
      INTEGRATIONS_STORAGE_KEY,
      fallback,
      isValidIntegrationPreferences,
    );
    expect(readResult.fromStorage).toBe(true);
    expect(readResult.error).toBeNull();
    expect(readResult.value.preferredImportPlatform).toBe("Udemy");
    expect(readResult.value.dismissedNotices).toEqual([
      "local-first-integrations-v1",
    ]);
  });

  it("recovers safely from corrupted JSON in localStorage", () => {
    const fallback = createDefaultIntegrationPreferences();
    mockStorage.setItem(INTEGRATIONS_STORAGE_KEY, "{broken-json");

    const result = readFromStorage(
      INTEGRATIONS_STORAGE_KEY,
      fallback,
      isValidIntegrationPreferences,
    );
    expect(result.fromStorage).toBe(false);
    expect(result.error).toBeTruthy();
    expect(result.value).toEqual(fallback);
  });

  it("recovers safely when forbidden token fields are injected into localStorage", () => {
    const fallback = createDefaultIntegrationPreferences();
    mockStorage.setItem(
      INTEGRATIONS_STORAGE_KEY,
      JSON.stringify({ ...fallback, accessToken: "injected-value" }),
    );

    const result = readFromStorage(
      INTEGRATIONS_STORAGE_KEY,
      fallback,
      isValidIntegrationPreferences,
    );
    expect(result.fromStorage).toBe(false);
    expect(result.error).toBeTruthy();
    expect(result.value).toEqual(fallback);
  });

  it("handles cross-tab storage updates cleanly via fresh reads", () => {
    const fallback = createDefaultIntegrationPreferences();

    // Simulate Tab B writing updated preferences directly into localStorage
    const fromOtherTab = normalizeIntegrationPreferences({
      ...fallback,
      preferredImportPlatform: "Coursera",
      autoDetectPlatformFromUrl: false,
    });
    mockStorage.setItem(INTEGRATIONS_STORAGE_KEY, JSON.stringify(fromOtherTab));

    const result = readFromStorage(
      INTEGRATIONS_STORAGE_KEY,
      fallback,
      isValidIntegrationPreferences,
    );
    expect(result.fromStorage).toBe(true);
    expect(result.value.preferredImportPlatform).toBe("Coursera");
    expect(result.value.autoDetectPlatformFromUrl).toBe(false);

    // Simulate clearing key in another tab
    removeFromStorage(INTEGRATIONS_STORAGE_KEY);
    const cleared = readFromStorage(
      INTEGRATIONS_STORAGE_KEY,
      fallback,
      isValidIntegrationPreferences,
    );
    expect(cleared.fromStorage).toBe(false);
    expect(cleared.value).toEqual(fallback);
  });
});
