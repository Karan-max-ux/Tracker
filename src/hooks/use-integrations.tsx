"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { useStorageMode } from "@/hooks/use-storage-mode";
import { apiFetch, getApiErrorMessage } from "@/lib/api-client";
import {
  INTEGRATIONS_STORAGE_KEY,
  createDefaultIntegrationPreferences,
  isValidIntegrationPreferences,
  normalizeIntegrationPreferences,
} from "@/lib/integration-service";
import { getAllIntegrations } from "@/lib/integrations/registry";
import { readFromStorage, writeToStorage } from "@/lib/storage";
import type { CoursePlatform } from "@/types";
import type {
  IntegrationDefinition,
  IntegrationPreferences,
} from "@/types/integration";

const SERVER_DEFAULT_PREFERENCES: IntegrationPreferences =
  createDefaultIntegrationPreferences();

let cachedRaw: string | null | undefined = undefined;
let cachedPreferences: IntegrationPreferences = SERVER_DEFAULT_PREFERENCES;
const listeners = new Set<() => void>();

function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

function getPreferencesSnapshot(): IntegrationPreferences {
  if (typeof window === "undefined") {
    return SERVER_DEFAULT_PREFERENCES;
  }

  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(INTEGRATIONS_STORAGE_KEY);
  } catch {
    return cachedPreferences;
  }

  if (raw === cachedRaw) {
    return cachedPreferences;
  }

  cachedRaw = raw;
  const result = readFromStorage<IntegrationPreferences>(
    INTEGRATIONS_STORAGE_KEY,
    SERVER_DEFAULT_PREFERENCES,
    isValidIntegrationPreferences,
  );
  cachedPreferences = result.value;

  if (!result.fromStorage && raw !== null) {
    const fresh = normalizeIntegrationPreferences(
      createDefaultIntegrationPreferences(),
    );
    writeToStorage(INTEGRATIONS_STORAGE_KEY, fresh);
    cachedPreferences = fresh;
    try {
      cachedRaw = window.localStorage.getItem(INTEGRATIONS_STORAGE_KEY);
    } catch {
      cachedRaw = undefined;
    }
  }

  return cachedPreferences;
}

function getServerPreferencesSnapshot(): IntegrationPreferences {
  return SERVER_DEFAULT_PREFERENCES;
}

function subscribeToIntegrationPreferences(
  onStoreChange: () => void,
): () => void {
  listeners.add(onStoreChange);

  const handleStorage = (event: StorageEvent) => {
    if (event.key === INTEGRATIONS_STORAGE_KEY || event.key === null) {
      cachedRaw = undefined;
      onStoreChange();
    }
  };

  window.addEventListener("storage", handleStorage);
  return () => {
    listeners.delete(onStoreChange);
    window.removeEventListener("storage", handleStorage);
  };
}

function subscribeNoop() {
  return () => {};
}

function toStrictIntegrationPayload(next: IntegrationPreferences) {
  const normalized = normalizeIntegrationPreferences(next);
  return {
    version: 1 as const,
    preferredImportPlatform: normalized.preferredImportPlatform,
    autoDetectPlatformFromUrl: normalized.autoDetectPlatformFromUrl,
    showManualFallbackTips: normalized.showManualFallbackTips,
    dismissedNotices: normalized.dismissedNotices,
  };
}

export function useIntegrations() {
  const mode = useStorageMode();
  const isDbMode = mode === "database";

  const localPreferences = useSyncExternalStore(
    subscribeToIntegrationPreferences,
    isDbMode ? getServerPreferencesSnapshot : getPreferencesSnapshot,
    getServerPreferencesSnapshot,
  );
  const localHydrated = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );

  const [dbPreferences, setDbPreferences] = useState<IntegrationPreferences>(
    SERVER_DEFAULT_PREFERENCES,
  );
  const [dbLoading, setDbLoading] = useState(isDbMode);
  const [dbLoadError, setDbLoadError] = useState<string | null>(null);
  const [storageError, setStorageError] = useState<string | null>(null);

  const integrations: readonly IntegrationDefinition[] = useMemo(
    () => getAllIntegrations(),
    [],
  );

  const reload = useCallback(async () => {
    if (!isDbMode) {
      cachedRaw = undefined;
      emitChange();
      return;
    }
    setDbLoading(true);
    setDbLoadError(null);
    try {
      const data = await apiFetch<{
        ok: true;
        preferences: IntegrationPreferences;
      }>("/api/integrations/preferences");
      setDbPreferences(data.preferences);
    } catch (error) {
      setDbLoadError(
        getApiErrorMessage(error, "Failed to load integration preferences."),
      );
    } finally {
      setDbLoading(false);
    }
  }, [isDbMode]);

  useEffect(() => {
    if (!isDbMode) return;
    let cancelled = false;
    void apiFetch<{ ok: true; preferences: IntegrationPreferences }>(
      "/api/integrations/preferences",
    )
      .then((data) => {
        if (cancelled) return;
        setDbPreferences(data.preferences);
        setDbLoadError(null);
      })
      .catch((error) => {
        if (cancelled) return;
        setDbLoadError(
          getApiErrorMessage(error, "Failed to load integration preferences."),
        );
      })
      .finally(() => {
        if (!cancelled) setDbLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isDbMode]);

  const preferences = isDbMode ? dbPreferences : localPreferences;

  const persist = useCallback(
    async (next: IntegrationPreferences): Promise<boolean> => {
      setStorageError(null);
      if (!isDbMode) {
        const normalized = normalizeIntegrationPreferences(next);
        const error = writeToStorage(INTEGRATIONS_STORAGE_KEY, normalized);
        cachedPreferences = normalized;
        try {
          cachedRaw = window.localStorage.getItem(INTEGRATIONS_STORAGE_KEY);
        } catch {
          cachedRaw = undefined;
        }
        setStorageError(error);
        emitChange();
        return error === null;
      }

      try {
        const data = await apiFetch<{
          ok: true;
          preferences: IntegrationPreferences;
        }>("/api/integrations/preferences", {
          method: "PUT",
          body: JSON.stringify(toStrictIntegrationPayload(next)),
        });
        setDbPreferences(data.preferences);
        return true;
      } catch (error) {
        setStorageError(
          getApiErrorMessage(error, "Failed to save integration preferences."),
        );
        return false;
      }
    },
    [isDbMode],
  );

  const setPreferredImportPlatform = useCallback(
    (platform: CoursePlatform) =>
      persist({ ...preferences, preferredImportPlatform: platform }),
    [persist, preferences],
  );

  const setAutoDetectPlatformFromUrl = useCallback(
    (enabled: boolean) =>
      persist({ ...preferences, autoDetectPlatformFromUrl: enabled }),
    [persist, preferences],
  );

  const setShowManualFallbackTips = useCallback(
    (enabled: boolean) =>
      persist({ ...preferences, showManualFallbackTips: enabled }),
    [persist, preferences],
  );

  const dismissNotice = useCallback(
    async (noticeId: string) => {
      if (preferences.dismissedNotices.includes(noticeId)) return true;
      return persist({
        ...preferences,
        dismissedNotices: [...preferences.dismissedNotices, noticeId],
      });
    },
    [persist, preferences],
  );

  const restoreNotices = useCallback(async () => {
    if (preferences.dismissedNotices.length === 0) return true;
    return persist({ ...preferences, dismissedNotices: [] });
  }, [persist, preferences]);

  const resetPreferences = useCallback(
    () => persist(createDefaultIntegrationPreferences()),
    [persist],
  );

  const clearStorageError = useCallback(() => setStorageError(null), []);

  return {
    integrations,
    preferences,
    isHydrated: isDbMode ? !dbLoading : localHydrated,
    isLoading: isDbMode ? dbLoading : false,
    loadError: isDbMode ? dbLoadError : null,
    storageError,
    setPreferredImportPlatform,
    setAutoDetectPlatformFromUrl,
    setShowManualFallbackTips,
    dismissNotice,
    restoreNotices,
    resetPreferences,
    reload,
    clearStorageError,
  };
}
