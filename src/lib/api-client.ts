"use client";

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fieldErrors?: Record<string, string | undefined>;

  constructor(
    status: number,
    code: string,
    message: string,
    fieldErrors?: Record<string, string | undefined>,
  ) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

let unauthorizedRedirectStarted = false;

function handleUnauthorizedSession(): void {
  if (typeof window === "undefined") return;
  if (window.location.pathname === "/login") return;
  if (unauthorizedRedirectStarted) return;
  unauthorizedRedirectStarted = true;
  const next = `${window.location.pathname}${window.location.search}`;
  const query = next && next !== "/dashboard" ? `?next=${encodeURIComponent(next)}` : "";
  window.location.assign(`/login${query}`);
}

export function resetUnauthorizedRedirectFlagForTests(): void {
  unauthorizedRedirectStarted = false;
}

/**
 * Typed same-origin API client used strictly when STORAGE_MODE=database.
 * Never reads, writes, or falls back to browser localStorage.
 * Redirects to /login immediately on HTTP 401 (expired session).
 */
export async function apiFetch<T>(
  url: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers,
      credentials: "same-origin",
      cache: "no-store",
    });
  } catch {
    throw new ApiClientError(
      0,
      "NETWORK_ERROR",
      "Unable to reach the server. Please check your connection and try again.",
    );
  }

  const payload: unknown = await response.json().catch(() => null);

  if (response.status === 401) {
    handleUnauthorizedSession();
    throw new ApiClientError(
      401,
      "UNAUTHORIZED",
      "Your session has expired. Redirecting to sign in...",
    );
  }

  if (!response.ok) {
    const obj =
      payload && typeof payload === "object"
        ? (payload as {
            code?: unknown;
            error?: unknown;
            fieldErrors?: unknown;
          })
        : null;
    const code =
      typeof obj?.code === "string" && obj.code.trim()
        ? obj.code.trim()
        : `HTTP_${response.status}`;
    const error =
      typeof obj?.error === "string" && obj.error.trim()
        ? obj.error.trim()
        : `Request failed (HTTP ${response.status}).`;
    const fieldErrors =
      obj?.fieldErrors && typeof obj.fieldErrors === "object"
        ? (obj.fieldErrors as Record<string, string | undefined>)
        : undefined;
    throw new ApiClientError(response.status, code, error, fieldErrors);
  }

  return payload as T;
}

export function getApiErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiClientError) return error.message;
  if (error instanceof Error && error.message.trim()) return error.message;
  return fallback;
}
