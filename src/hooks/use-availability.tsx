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
import {
  AVAILABILITY_STORAGE_KEY,
  createCommitmentRecord,
  createDefaultAvailabilityConfig,
  isValidAvailabilityConfig,
  sortWindowsChronologically,
  updateCommitmentInList,
  validateCommitmentInput,
  validateWeeklyAvailability,
} from "@/lib/availability-service";
import { readFromStorage, writeToStorage } from "@/lib/storage";
import type {
  AvailabilityConfig,
  AvailabilitySaveResult,
  CommitmentFieldErrors,
  CommitmentInput,
  CommitmentMutationResult,
  CommitmentRecord,
  DayAvailability,
  WeekdayKey,
} from "@/types/availability";

interface AvailabilityContextValue {
  config: AvailabilityConfig;
  isHydrated: boolean;
  isLoading: boolean;
  loadError: string | null;
  storageError: string | null;
  saveWeeklyAvailability: (
    weekly: DayAvailability[],
  ) => Promise<AvailabilitySaveResult>;
  addCommitment: (input: CommitmentInput) => Promise<CommitmentMutationResult>;
  updateCommitment: (
    id: string,
    input: CommitmentInput,
  ) => Promise<CommitmentMutationResult>;
  toggleCommitmentEnabled: (id: string) => Promise<CommitmentMutationResult>;
  deleteCommitment: (id: string) => Promise<boolean>;
  resetAvailability: () => Promise<boolean>;
  reload: () => Promise<void>;
  clearStorageError: () => void;
}

const AvailabilityContext = createContext<AvailabilityContextValue | null>(
  null,
);

const SERVER_DEFAULT_AVAILABILITY: AvailabilityConfig =
  createDefaultAvailabilityConfig();

let cachedRaw: string | null | undefined = undefined;
let cachedConfig: AvailabilityConfig = SERVER_DEFAULT_AVAILABILITY;
const listeners = new Set<() => void>();

function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

function getAvailabilitySnapshot(): AvailabilityConfig {
  if (typeof window === "undefined") {
    return SERVER_DEFAULT_AVAILABILITY;
  }

  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(AVAILABILITY_STORAGE_KEY);
  } catch {
    return cachedConfig;
  }

  if (raw === cachedRaw) {
    return cachedConfig;
  }

  cachedRaw = raw;
  const result = readFromStorage<AvailabilityConfig>(
    AVAILABILITY_STORAGE_KEY,
    SERVER_DEFAULT_AVAILABILITY,
    isValidAvailabilityConfig,
  );
  cachedConfig = result.value;

  if (!result.fromStorage) {
    const fresh = createDefaultAvailabilityConfig();
    writeToStorage(AVAILABILITY_STORAGE_KEY, fresh);
    cachedConfig = fresh;
    try {
      cachedRaw = window.localStorage.getItem(AVAILABILITY_STORAGE_KEY);
    } catch {
      // Ignore storage access errors
    }
  }

  return cachedConfig;
}

function getServerAvailabilitySnapshot(): AvailabilityConfig {
  return SERVER_DEFAULT_AVAILABILITY;
}

function subscribeToAvailability(onStoreChange: () => void): () => void {
  listeners.add(onStoreChange);

  const handleStorage = (event: StorageEvent) => {
    if (event.key === AVAILABILITY_STORAGE_KEY || event.key === null) {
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

function firstErrorMessage(
  errors: Record<string, string | undefined>,
  fallback: string,
): string {
  return Object.values(errors).find((msg) => Boolean(msg)) ?? fallback;
}

function toStrictCommitmentPayload(input: CommitmentInput) {
  return {
    title: input.title,
    category: input.category,
    ...(input.description !== undefined
      ? { description: input.description }
      : {}),
    enabled: input.enabled ?? true,
    startTime: input.startTime,
    endTime: input.endTime,
    recurrence: input.recurrence,
    weekdays: input.recurrence === "recurring" ? input.weekdays : [],
    ...(input.recurrence === "recurring" && input.startDate
      ? { startDate: input.startDate }
      : {}),
    ...(input.recurrence === "recurring" && input.endDate
      ? { endDate: input.endDate }
      : {}),
    ...(input.recurrence === "one-time" && input.specificDate
      ? { specificDate: input.specificDate }
      : {}),
  };
}

function AvailabilityLocalProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const config = useSyncExternalStore(
    subscribeToAvailability,
    getAvailabilitySnapshot,
    getServerAvailabilitySnapshot,
  );
  const isHydrated = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );
  const [storageError, setStorageError] = useState<string | null>(null);

  const commit = useCallback(
    (updater: (prev: AvailabilityConfig) => AvailabilityConfig) => {
      const current = getAvailabilitySnapshot();
      const next = {
        ...updater(current),
        updatedAt: new Date().toISOString(),
      };
      const error = writeToStorage(AVAILABILITY_STORAGE_KEY, next);
      cachedConfig = next;
      try {
        cachedRaw = window.localStorage.getItem(AVAILABILITY_STORAGE_KEY);
      } catch {
        cachedRaw = undefined;
      }
      setStorageError(error);
      emitChange();
      return { next, ok: error === null };
    },
    [],
  );

  const saveWeeklyAvailability = useCallback(
    async (weekly: DayAvailability[]): Promise<AvailabilitySaveResult> => {
      const dayErrors = validateWeeklyAvailability(weekly);
      if (Object.keys(dayErrors).length > 0) {
        return {
          ok: false,
          error: firstErrorMessage(
            dayErrors as Record<string, string | undefined>,
            "Please fix invalid availability windows.",
          ),
          dayErrors,
        };
      }
      const normalizedWeekly = weekly.map((entry) => ({
        ...entry,
        windows: sortWindowsChronologically(entry.windows),
      }));
      const { ok } = commit((prev) => ({ ...prev, weekly: normalizedWeekly }));
      return ok
        ? { ok: true }
        : { ok: false, error: "Unable to save availability.", dayErrors: {} };
    },
    [commit],
  );

  const addCommitment = useCallback(
    async (input: CommitmentInput): Promise<CommitmentMutationResult> => {
      const current = getAvailabilitySnapshot();
      const fieldErrors = validateCommitmentInput(input, current.commitments);
      if (Object.keys(fieldErrors).length > 0) {
        return {
          ok: false,
          error: firstErrorMessage(
            fieldErrors as Record<string, string | undefined>,
            "Please fix the highlighted commitment fields.",
          ),
          fieldErrors,
        };
      }
      const created = createCommitmentRecord(input);
      const { ok } = commit((prev) => ({
        ...prev,
        commitments: [...prev.commitments, created],
      }));
      return ok
        ? { ok: true, commitment: created }
        : { ok: false, error: "Unable to save commitment.", fieldErrors: {} };
    },
    [commit],
  );

  const updateCommitment = useCallback(
    async (
      id: string,
      input: CommitmentInput,
    ): Promise<CommitmentMutationResult> => {
      const current = getAvailabilitySnapshot();
      const fieldErrors = validateCommitmentInput(input, current.commitments, id);
      if (Object.keys(fieldErrors).length > 0) {
        return {
          ok: false,
          error: firstErrorMessage(
            fieldErrors as Record<string, string | undefined>,
            "Please fix the highlighted commitment fields.",
          ),
          fieldErrors,
        };
      }
      const { next, ok } = commit((prev) => ({
        ...prev,
        commitments: updateCommitmentInList(prev.commitments, id, input),
      }));
      if (!ok) {
        return { ok: false, error: "Unable to update commitment.", fieldErrors: {} };
      }
      const updated = next.commitments.find((item) => item.id === id);
      if (!updated) {
        return { ok: false, error: "Commitment not found.", fieldErrors: {} };
      }
      return { ok: true, commitment: updated };
    },
    [commit],
  );

  const toggleCommitmentEnabled = useCallback(
    async (id: string): Promise<CommitmentMutationResult> => {
      const current = getAvailabilitySnapshot();
      const target = current.commitments.find((item) => item.id === id);
      if (!target) {
        return { ok: false, error: "Commitment not found.", fieldErrors: {} };
      }
      return updateCommitment(id, {
        title: target.title,
        category: target.category,
        description: target.description,
        enabled: !target.enabled,
        startTime: target.startTime,
        endTime: target.endTime,
        recurrence: target.recurrence,
        weekdays: target.weekdays,
        startDate: target.startDate,
        endDate: target.endDate,
        specificDate: target.specificDate,
      });
    },
    [updateCommitment],
  );

  const deleteCommitment = useCallback(
    async (id: string) =>
      commit((prev) => ({
        ...prev,
        commitments: prev.commitments.filter((item) => item.id !== id),
      })).ok,
    [commit],
  );

  const resetAvailability = useCallback(
    async () => commit(() => createDefaultAvailabilityConfig()).ok,
    [commit],
  );

  const reload = useCallback(async () => {
    cachedRaw = undefined;
    emitChange();
  }, []);

  const clearStorageError = useCallback(() => setStorageError(null), []);

  const value = useMemo<AvailabilityContextValue>(
    () => ({
      config,
      isHydrated,
      isLoading: false,
      loadError: null,
      storageError,
      saveWeeklyAvailability,
      addCommitment,
      updateCommitment,
      toggleCommitmentEnabled,
      deleteCommitment,
      resetAvailability,
      reload,
      clearStorageError,
    }),
    [
      config,
      isHydrated,
      storageError,
      saveWeeklyAvailability,
      addCommitment,
      updateCommitment,
      toggleCommitmentEnabled,
      deleteCommitment,
      resetAvailability,
      reload,
      clearStorageError,
    ],
  );

  return (
    <AvailabilityContext.Provider value={value}>
      {children}
    </AvailabilityContext.Provider>
  );
}

function AvailabilityDatabaseProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [config, setConfig] = useState<AvailabilityConfig>(
    SERVER_DEFAULT_AVAILABILITY,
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
        availability: AvailabilityConfig;
      }>("/api/availability");
      setConfig(data.availability);
    } catch (error) {
      setLoadError(
        getApiErrorMessage(error, "Failed to load study availability."),
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void apiFetch<{ ok: true; availability: AvailabilityConfig }>(
      "/api/availability",
    )
      .then((data) => {
        if (cancelled) return;
        setConfig(data.availability);
        setLoadError(null);
      })
      .catch((error) => {
        if (cancelled) return;
        setLoadError(
          getApiErrorMessage(error, "Failed to load study availability."),
        );
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const saveWeeklyAvailability = useCallback(
    async (weekly: DayAvailability[]): Promise<AvailabilitySaveResult> => {
      setStorageError(null);
      try {
        const data = await apiFetch<{ ok: true; weekly: DayAvailability[] }>(
          "/api/availability",
          {
            method: "PUT",
            body: JSON.stringify({
              weekly: weekly.map((entry) => ({
                day: entry.day,
                enabled: entry.enabled,
                windows: sortWindowsChronologically(entry.windows).map((w) => ({
                  ...(w.id ? { id: w.id } : {}),
                  startTime: w.startTime,
                  endTime: w.endTime,
                })),
              })),
            }),
          },
        );
        setConfig((prev) => ({
          ...prev,
          weekly: data.weekly,
          updatedAt: new Date().toISOString(),
        }));
        return { ok: true };
      } catch (error) {
        const message = getApiErrorMessage(
          error,
          "Failed to save availability.",
        );
        setStorageError(message);
        return {
          ok: false,
          error: message,
          dayErrors:
            error instanceof ApiClientError && error.fieldErrors
              ? (error.fieldErrors as Partial<Record<WeekdayKey, string>>)
              : {},
        };
      }
    },
    [],
  );

  const addCommitment = useCallback(
    async (input: CommitmentInput): Promise<CommitmentMutationResult> => {
      setStorageError(null);
      try {
        const data = await apiFetch<{ ok: true; commitment: CommitmentRecord }>(
          "/api/commitments",
          {
            method: "POST",
            body: JSON.stringify(toStrictCommitmentPayload(input)),
          },
        );
        setConfig((prev) => ({
          ...prev,
          commitments: [...prev.commitments, data.commitment],
          updatedAt: new Date().toISOString(),
        }));
        return { ok: true, commitment: data.commitment };
      } catch (error) {
        const message = getApiErrorMessage(error, "Failed to add commitment.");
        setStorageError(message);
        return {
          ok: false,
          error: message,
          fieldErrors:
            error instanceof ApiClientError && error.fieldErrors
              ? (error.fieldErrors as CommitmentFieldErrors)
              : {},
        };
      }
    },
    [],
  );

  const updateCommitment = useCallback(
    async (
      id: string,
      input: CommitmentInput,
    ): Promise<CommitmentMutationResult> => {
      setStorageError(null);
      try {
        const data = await apiFetch<{ ok: true; commitment: CommitmentRecord }>(
          `/api/commitments/${encodeURIComponent(id)}`,
          {
            method: "PATCH",
            body: JSON.stringify(toStrictCommitmentPayload(input)),
          },
        );
        setConfig((prev) => ({
          ...prev,
          commitments: prev.commitments.map((c) =>
            c.id === id ? data.commitment : c,
          ),
          updatedAt: new Date().toISOString(),
        }));
        return { ok: true, commitment: data.commitment };
      } catch (error) {
        const message = getApiErrorMessage(
          error,
          "Failed to update commitment.",
        );
        setStorageError(message);
        return {
          ok: false,
          error: message,
          fieldErrors:
            error instanceof ApiClientError && error.fieldErrors
              ? (error.fieldErrors as CommitmentFieldErrors)
              : {},
        };
      }
    },
    [],
  );

  const toggleCommitmentEnabled = useCallback(
    async (id: string): Promise<CommitmentMutationResult> => {
      const target = config.commitments.find((item) => item.id === id);
      if (!target) {
        return { ok: false, error: "Commitment not found.", fieldErrors: {} };
      }
      return updateCommitment(id, {
        title: target.title,
        category: target.category,
        description: target.description,
        enabled: !target.enabled,
        startTime: target.startTime,
        endTime: target.endTime,
        recurrence: target.recurrence,
        weekdays: target.weekdays,
        startDate: target.startDate,
        endDate: target.endDate,
        specificDate: target.specificDate,
      });
    },
    [config.commitments, updateCommitment],
  );

  const deleteCommitment = useCallback(async (id: string): Promise<boolean> => {
    setStorageError(null);
    try {
      await apiFetch<{ ok: true }>(
        `/api/commitments/${encodeURIComponent(id)}`,
        { method: "DELETE" },
      );
      setConfig((prev) => ({
        ...prev,
        commitments: prev.commitments.filter((item) => item.id !== id),
        updatedAt: new Date().toISOString(),
      }));
      return true;
    } catch (error) {
      setStorageError(
        getApiErrorMessage(error, "Failed to delete commitment."),
      );
      return false;
    }
  }, []);

  const resetAvailability = useCallback(async (): Promise<boolean> => {
    setStorageError(null);
    try {
      const defaults = createDefaultAvailabilityConfig();
      const saveResult = await saveWeeklyAvailability(defaults.weekly);
      if (!saveResult.ok) return false;
      for (const item of config.commitments) {
        await apiFetch<{ ok: true }>(
          `/api/commitments/${encodeURIComponent(item.id)}`,
          { method: "DELETE" },
        );
      }
      setConfig((prev) => ({
        ...prev,
        weekly: defaults.weekly,
        commitments: [],
        updatedAt: new Date().toISOString(),
      }));
      return true;
    } catch (error) {
      setStorageError(
        getApiErrorMessage(error, "Failed to reset availability."),
      );
      return false;
    }
  }, [config.commitments, saveWeeklyAvailability]);

  const clearStorageError = useCallback(() => setStorageError(null), []);

  const value = useMemo<AvailabilityContextValue>(
    () => ({
      config,
      isHydrated: !isLoading,
      isLoading,
      loadError,
      storageError,
      saveWeeklyAvailability,
      addCommitment,
      updateCommitment,
      toggleCommitmentEnabled,
      deleteCommitment,
      resetAvailability,
      reload,
      clearStorageError,
    }),
    [
      config,
      isLoading,
      loadError,
      storageError,
      saveWeeklyAvailability,
      addCommitment,
      updateCommitment,
      toggleCommitmentEnabled,
      deleteCommitment,
      resetAvailability,
      reload,
      clearStorageError,
    ],
  );

  return (
    <AvailabilityContext.Provider value={value}>
      {children}
    </AvailabilityContext.Provider>
  );
}

export function AvailabilityProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const mode = useStorageMode();
  return mode === "database" ? (
    <AvailabilityDatabaseProvider>{children}</AvailabilityDatabaseProvider>
  ) : (
    <AvailabilityLocalProvider>{children}</AvailabilityLocalProvider>
  );
}

export function useAvailability(): AvailabilityContextValue {
  const context = useContext(AvailabilityContext);
  if (!context) {
    throw new Error(
      "useAvailability must be used within an AvailabilityProvider",
    );
  }
  return context;
}
