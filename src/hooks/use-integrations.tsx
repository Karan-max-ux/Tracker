"use client";

import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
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

/**
 * Lightweight, route-scoped hook for non-sensitive integration UI preferences.
 * Avoids adding a global AppShell provider while keeping hydration safety and
 * cross-tab localStorage synchronization via useSyncExternalStore.
 */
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
    // Recover safely from malformed or forbidden localStorage data without caching runtime state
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

export function useIntegrations() {
  const preferences = useSyncExternalStore(
    subscribeToIntegrationPreferences,
    getPreferencesSnapshot,
    getServerPreferencesSnapshot,
  );
  const isHydrated = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );
  const [storageError, setStorageError] = useState<string | null>(null);

  const integrations: readonly IntegrationDefinition[] = useMemo(
    () => getAllIntegrations(),
    [],
  );

  const persist = useCallback((next: IntegrationPreferences) => {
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
  }, []);

  const setPreferredImportPlatform = useCallback(
    (platform: CoursePlatform) => {
      persist({ ...getPreferencesSnapshot(), preferredImportPlatform: platform });
    },
    [persist],
  );

  const setAutoDetectPlatformFromUrl = useCallback(
    (enabled: boolean) => {
      persist({ ...getPreferencesSnapshot(), autoDetectPlatformFromUrl: enabled });
    },
    [persist],
  );

  const setShowManualFallbackTips = useCallback(
    (enabled: boolean) => {
      persist({ ...getPreferencesSnapshot(), showManualFallbackTips: enabled });
    },
    [persist],
  );

  const dismissNotice = useCallback(
    (noticeId: string) => {
      const current = getPreferencesSnapshot();
      if (current.dismissedNotices.includes(noticeId)) return;
      persist({
        ...current,
        dismissedNotices: [...current.dismissedNotices, noticeId],
      });
    },
    [persist],
  );

  const restoreNotices = useCallback(() => {
    const current = getPreferencesSnapshot();
    if (current.dismissedNotices.length === 0) return;
    persist({ ...current, dismissedNotices: [] });
  }, [persist]);

  const resetPreferences = useCallback(() => {
    persist(createDefaultIntegrationPreferences());
  }, [persist]);

  const clearStorageError = useCallback(() => setStorageError(null), []);

  return {
    integrations,
    preferences,
    isHydrated,
    storageError,
    setPreferredImportPlatform,
    setAutoDetectPlatformFromUrl,
    setShowManualFallbackTips,
    dismissNotice,
    restoreNotices,
    resetPreferences,
    clearStorageError,
  };
}
