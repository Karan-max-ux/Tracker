"use client";

import { useEffect, useState } from "react";

export type YouTubeApiStatus =
  | "loading"
  | "configured"
  | "not-configured"
  | "error";

export interface YouTubeApiStatusState {
  status: YouTubeApiStatus;
  maxItems: number | null;
}

const INITIAL_STATE: YouTubeApiStatusState = {
  status: "loading",
  maxItems: null,
};

/**
 * Fetches live server-side YouTube API configuration status from the existing
 * GET /api/integrations/youtube/playlist endpoint without exposing secrets or
 * caching runtime availability in localStorage.
 */
export function useYouTubeApiStatus(): YouTubeApiStatusState {
  const [state, setState] = useState<YouTubeApiStatusState>(INITIAL_STATE);

  useEffect(() => {
    const controller = new AbortController();

    async function loadStatus() {
      try {
        const response = await fetch("/api/integrations/youtube/playlist", {
          method: "GET",
          cache: "no-store",
          signal: controller.signal,
        });

        if (!response.ok) {
          if (!controller.signal.aborted) {
            setState({ status: "error", maxItems: null });
          }
          return;
        }

        const data = (await response.json()) as {
          configured?: unknown;
          maxItems?: unknown;
        };

        if (typeof data.configured !== "boolean") {
          if (!controller.signal.aborted) {
            setState({ status: "error", maxItems: null });
          }
          return;
        }

        const maxItems =
          typeof data.maxItems === "number" &&
          Number.isFinite(data.maxItems) &&
          data.maxItems > 0
            ? Math.floor(data.maxItems)
            : null;

        if (!controller.signal.aborted) {
          setState({
            status: data.configured ? "configured" : "not-configured",
            maxItems,
          });
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        if (!controller.signal.aborted) {
          setState({ status: "error", maxItems: null });
        }
      }
    }

    void loadStatus();

    return () => {
      controller.abort();
    };
  }, []);

  return state;
}
