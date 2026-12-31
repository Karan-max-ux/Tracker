import type { AIProvider } from "@/types/assistant";

export type { AIProvider };

export function createUnavailableProviderError(): Error {
  return new Error("External AI provider is not configured on this server.");
}
