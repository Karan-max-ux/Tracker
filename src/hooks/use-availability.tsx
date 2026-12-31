"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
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
  CommitmentInput,
  CommitmentMutationResult,
  DayAvailability,
} from "@/types/availability";

interface AvailabilityContextValue {
  config: AvailabilityConfig;
  isHydrated: boolean;
  storageError: string | null;
  saveWeeklyAvailability: (weekly: DayAvailability[]) => AvailabilitySaveResult;
  addCommitment: (input: CommitmentInput) => CommitmentMutationResult;
  updateCommitment: (
    id: string,
    input: CommitmentInput,
  ) => CommitmentMutationResult;
  toggleCommitmentEnabled: (id: string) => CommitmentMutationResult;
  deleteCommitment: (id: string) => void;
  resetAvailability: () => void;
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

export function AvailabilityProvider({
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
      return next;
    },
    [],
  );

  const saveWeeklyAvailability = useCallback(
    (weekly: DayAvailability[]): AvailabilitySaveResult => {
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

      commit((prev) => ({
        ...prev,
        weekly: normalizedWeekly,
      }));
      return { ok: true };
    },
    [commit],
  );

  const addCommitment = useCallback(
    (input: CommitmentInput): CommitmentMutationResult => {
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
      commit((prev) => ({
        ...prev,
        commitments: [...prev.commitments, created],
      }));
      return { ok: true, commitment: created };
    },
    [commit],
  );

  const updateCommitment = useCallback(
    (id: string, input: CommitmentInput): CommitmentMutationResult => {
      const current = getAvailabilitySnapshot();
      const fieldErrors = validateCommitmentInput(
        input,
        current.commitments,
        id,
      );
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

      const next = commit((prev) => ({
        ...prev,
        commitments: updateCommitmentInList(prev.commitments, id, input),
      }));
      const updated = next.commitments.find((item) => item.id === id);
      if (!updated) {
        return {
          ok: false,
          error: "Commitment not found.",
          fieldErrors: {},
        };
      }
      return { ok: true, commitment: updated };
    },
    [commit],
  );

  const toggleCommitmentEnabled = useCallback(
    (id: string): CommitmentMutationResult => {
      const current = getAvailabilitySnapshot();
      const target = current.commitments.find((item) => item.id === id);
      if (!target) {
        return {
          ok: false,
          error: "Commitment not found.",
          fieldErrors: {},
        };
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
    (id: string) => {
      commit((prev) => ({
        ...prev,
        commitments: prev.commitments.filter((item) => item.id !== id),
      }));
    },
    [commit],
  );

  const resetAvailability = useCallback(() => {
    commit(() => createDefaultAvailabilityConfig());
  }, [commit]);

  const clearStorageError = useCallback(() => setStorageError(null), []);

  const value = useMemo<AvailabilityContextValue>(
    () => ({
      config,
      isHydrated,
      storageError,
      saveWeeklyAvailability,
      addCommitment,
      updateCommitment,
      toggleCommitmentEnabled,
      deleteCommitment,
      resetAvailability,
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
      clearStorageError,
    ],
  );

  return (
    <AvailabilityContext.Provider value={value}>
      {children}
    </AvailabilityContext.Provider>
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
