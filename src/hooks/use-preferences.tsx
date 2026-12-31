"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { WEEKDAY_ORDER } from "@/lib/availability-service";
import {
  PREFERENCES_STORAGE_KEY,
  createDefaultPreferencesConfig,
  isValidPreferencesConfig,
  validatePreferencesConfig,
} from "@/lib/preferences-service";
import { readFromStorage, writeToStorage } from "@/lib/storage";
import type {
  PreferencesConfig,
  PreferencesSaveResult,
} from "@/types/preferences";

interface PreferencesContextValue {
  preferences: PreferencesConfig;
  isHydrated: boolean;
  storageError: string | null;
  savePreferences: (next: PreferencesConfig) => PreferencesSaveResult;
  resetPreferences: () => void;
  clearStorageError: () => void;
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

const SERVER_DEFAULT_PREFERENCES: PreferencesConfig =
  createDefaultPreferencesConfig();

let cachedRaw: string | null | undefined = undefined;
let cachedPreferences: PreferencesConfig = SERVER_DEFAULT_PREFERENCES;
const listeners = new Set<() => void>();

function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

function getPreferencesSnapshot(): PreferencesConfig {
  if (typeof window === "undefined") {
    return SERVER_DEFAULT_PREFERENCES;
  }

  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(PREFERENCES_STORAGE_KEY);
  } catch {
    return cachedPreferences;
  }

  if (raw === cachedRaw) {
    return cachedPreferences;
  }

  cachedRaw = raw;
  const result = readFromStorage<PreferencesConfig>(
    PREFERENCES_STORAGE_KEY,
    SERVER_DEFAULT_PREFERENCES,
    isValidPreferencesConfig,
  );
  cachedPreferences = result.value;

  if (!result.fromStorage) {
    const fresh = createDefaultPreferencesConfig();
    writeToStorage(PREFERENCES_STORAGE_KEY, fresh);
    cachedPreferences = fresh;
    try {
      cachedRaw = window.localStorage.getItem(PREFERENCES_STORAGE_KEY);
    } catch {
      // Ignore storage access errors
    }
  }

  return cachedPreferences;
}

function getServerPreferencesSnapshot(): PreferencesConfig {
  return SERVER_DEFAULT_PREFERENCES;
}

function subscribeToPreferences(onStoreChange: () => void): () => void {
  listeners.add(onStoreChange);

  const handleStorage = (event: StorageEvent) => {
    if (event.key === PREFERENCES_STORAGE_KEY || event.key === null) {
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

export function PreferencesProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const preferences = useSyncExternalStore(
    subscribeToPreferences,
    getPreferencesSnapshot,
    getServerPreferencesSnapshot,
  );
  const isHydrated = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );
  const [storageError, setStorageError] = useState<string | null>(null);

  const commit = useCallback((nextConfig: PreferencesConfig) => {
    const normalized: PreferencesConfig = {
      ...nextConfig,
      displayName: nextConfig.displayName.trim(),
      preferredStudyDays: WEEKDAY_ORDER.filter((day) =>
        nextConfig.preferredStudyDays.includes(day),
      ),
      updatedAt: new Date().toISOString(),
    };
    const error = writeToStorage(PREFERENCES_STORAGE_KEY, normalized);
    cachedPreferences = normalized;
    try {
      cachedRaw = window.localStorage.getItem(PREFERENCES_STORAGE_KEY);
    } catch {
      cachedRaw = undefined;
    }
    setStorageError(error);
    emitChange();
  }, []);

  const savePreferences = useCallback(
    (next: PreferencesConfig): PreferencesSaveResult => {
      const fieldErrors = validatePreferencesConfig(next);
      if (Object.keys(fieldErrors).length > 0) {
        const first =
          Object.values(fieldErrors).find((msg) => Boolean(msg)) ??
          "Please fix the highlighted preferences fields.";
        return { ok: false, error: first, fieldErrors };
      }

      commit(next);
      return { ok: true };
    },
    [commit],
  );

  const resetPreferences = useCallback(() => {
    commit(createDefaultPreferencesConfig());
  }, [commit]);

  const clearStorageError = useCallback(() => setStorageError(null), []);

  const value = useMemo<PreferencesContextValue>(
    () => ({
      preferences,
      isHydrated,
      storageError,
      savePreferences,
      resetPreferences,
      clearStorageError,
    }),
    [
      preferences,
      isHydrated,
      storageError,
      savePreferences,
      resetPreferences,
      clearStorageError,
    ],
  );

  return (
    <PreferencesContext.Provider value={value}>
      {children}
    </PreferencesContext.Provider>
  );
}

export function usePreferences(): PreferencesContextValue {
  const context = useContext(PreferencesContext);
  if (!context) {
    throw new Error(
      "usePreferences must be used within a PreferencesProvider",
    );
  }
  return context;
}
