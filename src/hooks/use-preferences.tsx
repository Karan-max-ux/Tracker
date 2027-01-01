"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { useStorageMode } from "@/hooks/use-storage-mode";
import {
  ApiClientError,
  apiFetch,
  getApiErrorMessage,
} from "@/lib/api-client";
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
  PreferencesFieldErrors,
  PreferencesSaveResult,
} from "@/types/preferences";

interface PreferencesContextValue {
  preferences: PreferencesConfig;
  isHydrated: boolean;
  isLoading: boolean;
  loadError: string | null;
  storageError: string | null;
  savePreferences: (next: PreferencesConfig) => Promise<PreferencesSaveResult>;
  resetPreferences: () => Promise<boolean>;
  reload: () => Promise<void>;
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

function toStrictPreferencesPayload(config: PreferencesConfig) {
  return {
    version: 1 as const,
    displayName: config.displayName.trim(),
    timeZone: config.timeZone,
    dateFormat: config.dateFormat,
    weekStartDay: config.weekStartDay,
    dailyTargetMinutes: config.dailyTargetMinutes,
    weeklyTargetMinutes: config.weeklyTargetMinutes,
    preferredStudyDays: WEEKDAY_ORDER.filter((day) =>
      config.preferredStudyDays.includes(day),
    ),
    minSessionMinutes: config.minSessionMinutes,
    preferredSessionMinutes: config.preferredSessionMinutes,
    maxSessionMinutes: config.maxSessionMinutes,
    shortBreakMinutes: config.shortBreakMinutes,
    longBreakMinutes: config.longBreakMinutes,
    longBreakFrequency: config.longBreakFrequency,
    preferredStartTime: config.preferredStartTime,
    preferredEndTime: config.preferredEndTime,
    studyTimePreference: config.studyTimePreference,
    focusPreference: config.focusPreference,
    schedulingStrategy: config.schedulingStrategy,
    allowMultipleSessionsPerDay: config.allowMultipleSessionsPerDay,
    allowWeekendStudy: config.allowWeekendStudy,
    defaultCoursePriority: config.defaultCoursePriority,
    notifications: {
      "daily-reminders": config.notifications["daily-reminders"],
      "deadline-reminders": config.notifications["deadline-reminders"],
      "missed-task-reminders": config.notifications["missed-task-reminders"],
      "revision-reminders": config.notifications["revision-reminders"],
      "weekly-summary": config.notifications["weekly-summary"],
    },
    theme: "light" as const,
    density: config.density,
  };
}

function PreferencesLocalProvider({
  children,
  defaultDisplayName,
}: {
  children: React.ReactNode;
  defaultDisplayName?: string;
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

  const commit = useCallback((nextConfig: PreferencesConfig): boolean => {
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
    return error === null;
  }, []);

  const savePreferences = useCallback(
    async (next: PreferencesConfig): Promise<PreferencesSaveResult> => {
      const fieldErrors = validatePreferencesConfig(next);
      if (Object.keys(fieldErrors).length > 0) {
        const first =
          Object.values(fieldErrors).find((msg) => Boolean(msg)) ??
          "Please fix the highlighted preferences fields.";
        return { ok: false, error: first, fieldErrors };
      }

      const ok = commit(next);
      return ok
        ? { ok: true }
        : { ok: false, error: "Unable to save preferences.", fieldErrors: {} };
    },
    [commit],
  );

  const resetPreferences = useCallback(async () => {
    const preservedName =
      preferences.displayName.trim() || defaultDisplayName;
    return commit(createDefaultPreferencesConfig(preservedName));
  }, [commit, preferences.displayName, defaultDisplayName]);

  const reload = useCallback(async () => {
    cachedRaw = undefined;
    emitChange();
  }, []);

  const clearStorageError = useCallback(() => setStorageError(null), []);

  const value = useMemo<PreferencesContextValue>(
    () => ({
      preferences,
      isHydrated,
      isLoading: false,
      loadError: null,
      storageError,
      savePreferences,
      resetPreferences,
      reload,
      clearStorageError,
    }),
    [
      preferences,
      isHydrated,
      storageError,
      savePreferences,
      resetPreferences,
      reload,
      clearStorageError,
    ],
  );

  return (
    <PreferencesContext.Provider value={value}>
      {children}
    </PreferencesContext.Provider>
  );
}

function PreferencesDatabaseProvider({
  children,
  defaultDisplayName,
}: {
  children: React.ReactNode;
  defaultDisplayName: string;
}) {
  const [preferences, setPreferences] = useState<PreferencesConfig>(() =>
    createDefaultPreferencesConfig(defaultDisplayName),
  );
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [storageError, setStorageError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const data = await apiFetch<{
        ok: true;
        preferences: PreferencesConfig;
      }>("/api/preferences");
      setPreferences(data.preferences);
    } catch (error) {
      setLoadError(getApiErrorMessage(error, "Failed to load preferences."));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void apiFetch<{ ok: true; preferences: PreferencesConfig }>(
      "/api/preferences",
    )
      .then((data) => {
        if (cancelled) return;
        setPreferences(data.preferences);
        setLoadError(null);
      })
      .catch((error) => {
        if (cancelled) return;
        setLoadError(getApiErrorMessage(error, "Failed to load preferences."));
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const savePreferences = useCallback(
    async (next: PreferencesConfig): Promise<PreferencesSaveResult> => {
      setStorageError(null);
      try {
        const data = await apiFetch<{
          ok: true;
          preferences: PreferencesConfig;
        }>("/api/preferences", {
          method: "PUT",
          body: JSON.stringify(toStrictPreferencesPayload(next)),
        });
        setPreferences(data.preferences);
        return { ok: true };
      } catch (error) {
        const message = getApiErrorMessage(
          error,
          "Failed to save preferences.",
        );
        setStorageError(message);
        return {
          ok: false,
          error: message,
          fieldErrors:
            error instanceof ApiClientError && error.fieldErrors
              ? (error.fieldErrors as PreferencesFieldErrors)
              : {},
        };
      }
    },
    [],
  );

  const resetPreferences = useCallback(async (): Promise<boolean> => {
    const preservedName =
      preferences.displayName.trim() || defaultDisplayName;
    const result = await savePreferences(
      createDefaultPreferencesConfig(preservedName),
    );
    return result.ok;
  }, [savePreferences, preferences.displayName, defaultDisplayName]);

  const clearStorageError = useCallback(() => setStorageError(null), []);

  const value = useMemo<PreferencesContextValue>(
    () => ({
      preferences,
      isHydrated: !isLoading,
      isLoading,
      loadError,
      storageError,
      savePreferences,
      resetPreferences,
      reload,
      clearStorageError,
    }),
    [
      preferences,
      isLoading,
      loadError,
      storageError,
      savePreferences,
      resetPreferences,
      reload,
      clearStorageError,
    ],
  );

  return (
    <PreferencesContext.Provider value={value}>
      {children}
    </PreferencesContext.Provider>
  );
}

export function PreferencesProvider({
  children,
  defaultDisplayName,
}: {
  children: React.ReactNode;
  defaultDisplayName?: string;
}) {
  const mode = useStorageMode();
  return mode === "database" ? (
    <PreferencesDatabaseProvider
      defaultDisplayName={defaultDisplayName?.trim() || "CourseTrack User"}
    >
      {children}
    </PreferencesDatabaseProvider>
  ) : (
    <PreferencesLocalProvider defaultDisplayName={defaultDisplayName}>
      {children}
    </PreferencesLocalProvider>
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
