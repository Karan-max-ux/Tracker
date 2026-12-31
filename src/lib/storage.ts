const isBrowser = () => typeof window !== "undefined";

export interface StorageReadResult<T> {
  value: T;
  fromStorage: boolean;
  error: string | null;
}

export function readFromStorage<T>(
  key: string,
  fallback: T,
  validator?: (value: unknown) => value is T,
): StorageReadResult<T> {
  if (!isBrowser()) {
    return { value: fallback, fromStorage: false, error: null };
  }

  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) {
      return { value: fallback, fromStorage: false, error: null };
    }

    const parsed: unknown = JSON.parse(raw);
    if (validator && !validator(parsed)) {
      return {
        value: fallback,
        fromStorage: false,
        error: "Stored data format was invalid and has been reset to defaults.",
      };
    }

    return { value: parsed as T, fromStorage: true, error: null };
  } catch {
    return {
      value: fallback,
      fromStorage: false,
      error: "Unable to read saved data from browser storage.",
    };
  }
}

export function writeToStorage<T>(key: string, value: T): string | null {
  if (!isBrowser()) {
    return null;
  }

  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return null;
  } catch {
    return "Unable to save changes to browser storage.";
  }
}

export function removeFromStorage(key: string): void {
  if (!isBrowser()) {
    return;
  }

  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage removal errors
  }
}
