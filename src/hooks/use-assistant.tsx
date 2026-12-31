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
import { apiFetch, getApiErrorMessage } from "@/lib/api-client";
import {
  ASSISTANT_STORAGE_KEY,
  MAX_CONVERSATIONS,
  clampConversations,
  createAssistantId,
  createConversationRecord,
  generateConversationTitle,
  isAssistantConversationArray,
  normalizeLoadedConversations,
} from "@/lib/assistant-service";
import { readFromStorage, writeToStorage } from "@/lib/storage";
import type {
  AssistantActionStatus,
  AssistantConversation,
  AssistantMessage,
} from "@/types/assistant";

interface AssistantContextValue {
  conversations: AssistantConversation[];
  isHydrated: boolean;
  isLoading: boolean;
  loadError: string | null;
  storageError: string | null;
  createConversation: (
    firstUserMessage?: AssistantMessage,
  ) => Promise<AssistantConversation | null>;
  appendMessage: (
    conversationId: string,
    message: AssistantMessage,
  ) => Promise<AssistantConversation | null>;
  updateMessage: (
    conversationId: string,
    messageId: string,
    updater: (prev: AssistantMessage) => AssistantMessage,
  ) => Promise<AssistantConversation | null>;
  updateActionStatus: (
    conversationId: string,
    messageId: string,
    actionId: string,
    status: AssistantActionStatus,
    error?: string,
  ) => Promise<boolean>;
  deleteConversation: (conversationId: string) => Promise<boolean>;
  reload: () => Promise<void>;
  clearStorageError: () => void;
  createMessage: (
    params: Omit<AssistantMessage, "id" | "createdAt">,
  ) => AssistantMessage;
}

const AssistantContext = createContext<AssistantContextValue | null>(null);
const EMPTY_CONVERSATIONS: AssistantConversation[] = [];
const TEMP_STREAM_PREFIX = "tmp-stream-";

let cachedRaw: string | null | undefined = undefined;
let cachedConversations: AssistantConversation[] = EMPTY_CONVERSATIONS;
const listeners = new Set<() => void>();

function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

function getConversationsSnapshot(): AssistantConversation[] {
  if (typeof window === "undefined") {
    return EMPTY_CONVERSATIONS;
  }

  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(ASSISTANT_STORAGE_KEY);
  } catch {
    return cachedConversations;
  }

  if (raw === cachedRaw) {
    return cachedConversations;
  }

  cachedRaw = raw;
  const result = readFromStorage<AssistantConversation[]>(
    ASSISTANT_STORAGE_KEY,
    EMPTY_CONVERSATIONS,
    isAssistantConversationArray,
  );
  const normalized = normalizeLoadedConversations(result.value);
  cachedConversations = normalized;

  const hadInterrupted = result.value.some((conv) =>
    conv.messages.some((msg) => msg.status === "streaming"),
  );
  if ((!result.fromStorage && raw !== null) || hadInterrupted) {
    writeToStorage(ASSISTANT_STORAGE_KEY, normalized);
    try {
      cachedRaw = window.localStorage.getItem(ASSISTANT_STORAGE_KEY);
    } catch {
      // Ignore storage access errors
    }
  }

  return cachedConversations;
}

function getServerConversationsSnapshot(): AssistantConversation[] {
  return EMPTY_CONVERSATIONS;
}

function subscribeToConversations(onStoreChange: () => void): () => void {
  listeners.add(onStoreChange);

  const handleStorage = (event: StorageEvent) => {
    if (event.key === ASSISTANT_STORAGE_KEY || event.key === null) {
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

function toAppendMessagePayload(msg: AssistantMessage) {
  return {
    role: msg.role,
    content: msg.content.trim() || "Unable to generate a response. Please retry.",
    status: msg.status === "streaming" ? "error" : msg.status,
    ...(msg.sourceMode ? { sourceMode: msg.sourceMode } : {}),
    ...(msg.errorMessage ? { errorMessage: msg.errorMessage } : {}),
    ...(msg.planCard ? { planCard: msg.planCard } : {}),
    ...(msg.actionProposals && msg.actionProposals.length > 0
      ? { actionProposals: msg.actionProposals }
      : {}),
  };
}

function AssistantLocalProvider({ children }: { children: React.ReactNode }) {
  const conversations = useSyncExternalStore(
    subscribeToConversations,
    getConversationsSnapshot,
    getServerConversationsSnapshot,
  );
  const isHydrated = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );
  const [storageError, setStorageError] = useState<string | null>(null);

  const commit = useCallback(
    (updater: (prev: AssistantConversation[]) => AssistantConversation[]) => {
      const current = getConversationsSnapshot();
      const next = clampConversations(updater(current));
      const error = writeToStorage(ASSISTANT_STORAGE_KEY, next);
      cachedConversations = next;
      try {
        cachedRaw = window.localStorage.getItem(ASSISTANT_STORAGE_KEY);
      } catch {
        cachedRaw = undefined;
      }
      setStorageError(error);
      emitChange();
      return { next, ok: error === null };
    },
    [],
  );

  const createMessage = useCallback(
    (
      params: Omit<AssistantMessage, "id" | "createdAt">,
    ): AssistantMessage => ({
      ...params,
      id: createAssistantId("msg"),
      createdAt: new Date().toISOString(),
    }),
    [],
  );

  const createConversation = useCallback(
    async (
      firstUserMessage?: AssistantMessage,
    ): Promise<AssistantConversation | null> => {
      const created = createConversationRecord(firstUserMessage);
      const { ok } = commit((prev) => [created, ...prev]);
      return ok ? created : null;
    },
    [commit],
  );

  const appendMessage = useCallback(
    async (
      conversationId: string,
      message: AssistantMessage,
    ): Promise<AssistantConversation | null> => {
      const now = new Date().toISOString();
      const { next, ok } = commit((prev) =>
        prev.map((conv) => {
          if (conv.id !== conversationId) return conv;
          const isFirstUserMsg =
            message.role === "user" &&
            !conv.messages.some((m) => m.role === "user");
          return {
            ...conv,
            title: isFirstUserMsg
              ? generateConversationTitle(message.content)
              : conv.title,
            updatedAt: now,
            messages: [...conv.messages, message],
          };
        }),
      );
      return ok ? (next.find((c) => c.id === conversationId) ?? null) : null;
    },
    [commit],
  );

  const updateMessage = useCallback(
    async (
      conversationId: string,
      messageId: string,
      updater: (prev: AssistantMessage) => AssistantMessage,
    ): Promise<AssistantConversation | null> => {
      const now = new Date().toISOString();
      const { next, ok } = commit((prev) =>
        prev.map((conv) => {
          if (conv.id !== conversationId) return conv;
          return {
            ...conv,
            updatedAt: now,
            messages: conv.messages.map((msg) =>
              msg.id === messageId ? updater(msg) : msg,
            ),
          };
        }),
      );
      return ok ? (next.find((c) => c.id === conversationId) ?? null) : null;
    },
    [commit],
  );

  const updateActionStatus = useCallback(
    async (
      conversationId: string,
      messageId: string,
      actionId: string,
      status: AssistantActionStatus,
      error?: string,
    ): Promise<boolean> => {
      const updated = await updateMessage(conversationId, messageId, (msg) => ({
        ...msg,
        actionProposals: msg.actionProposals?.map((proposal) =>
          proposal.id === actionId
            ? { ...proposal, status, error }
            : proposal,
        ),
      }));
      return updated !== null;
    },
    [updateMessage],
  );

  const deleteConversation = useCallback(
    async (conversationId: string) =>
      commit((prev) => prev.filter((conv) => conv.id !== conversationId)).ok,
    [commit],
  );

  const reload = useCallback(async () => {
    cachedRaw = undefined;
    emitChange();
  }, []);

  const clearStorageError = useCallback(() => setStorageError(null), []);

  const value = useMemo<AssistantContextValue>(
    () => ({
      conversations,
      isHydrated,
      isLoading: false,
      loadError: null,
      storageError,
      createConversation,
      appendMessage,
      updateMessage,
      updateActionStatus,
      deleteConversation,
      reload,
      clearStorageError,
      createMessage,
    }),
    [
      conversations,
      isHydrated,
      storageError,
      createConversation,
      appendMessage,
      updateMessage,
      updateActionStatus,
      deleteConversation,
      reload,
      clearStorageError,
      createMessage,
    ],
  );

  return (
    <AssistantContext.Provider value={value}>
      {children}
    </AssistantContext.Provider>
  );
}

function AssistantDatabaseProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [conversations, setConversations] = useState<AssistantConversation[]>(
    EMPTY_CONVERSATIONS,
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
        conversations: AssistantConversation[];
      }>("/api/assistant/conversations");
      setConversations(data.conversations);
    } catch (error) {
      setLoadError(
        getApiErrorMessage(error, "Failed to load assistant conversations."),
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void apiFetch<{ ok: true; conversations: AssistantConversation[] }>(
      "/api/assistant/conversations",
    )
      .then((data) => {
        if (cancelled) return;
        setConversations(data.conversations);
        setLoadError(null);
      })
      .catch((error) => {
        if (cancelled) return;
        setLoadError(
          getApiErrorMessage(error, "Failed to load assistant conversations."),
        );
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const upsertConversation = useCallback((updated: AssistantConversation) => {
    setConversations((prev) => {
      const rest = prev.filter((c) => c.id !== updated.id);
      return [updated, ...rest].slice(0, MAX_CONVERSATIONS);
    });
  }, []);

  const createMessage = useCallback(
    (
      params: Omit<AssistantMessage, "id" | "createdAt">,
    ): AssistantMessage => ({
      ...params,
      id:
        params.status === "streaming"
          ? `${TEMP_STREAM_PREFIX}${createAssistantId("msg")}`
          : createAssistantId("msg"),
      createdAt: new Date().toISOString(),
    }),
    [],
  );

  const createConversation = useCallback(
    async (
      firstUserMessage?: AssistantMessage,
    ): Promise<AssistantConversation | null> => {
      setStorageError(null);
      try {
        const data = await apiFetch<{
          ok: true;
          conversation: AssistantConversation;
        }>("/api/assistant/conversations", {
          method: "POST",
          body: JSON.stringify({
            ...(firstUserMessage
              ? {
                  title: generateConversationTitle(firstUserMessage.content),
                  initialMessage: toAppendMessagePayload(firstUserMessage),
                }
              : {}),
          }),
        });
        upsertConversation(data.conversation);
        return data.conversation;
      } catch (error) {
        setStorageError(
          getApiErrorMessage(error, "Failed to create conversation."),
        );
        return null;
      }
    },
    [upsertConversation],
  );

  const appendMessage = useCallback(
    async (
      conversationId: string,
      message: AssistantMessage,
    ): Promise<AssistantConversation | null> => {
      // Keep streaming placeholders strictly transient in client state so we
      // never send empty content or leave stuck "streaming" rows in PostgreSQL.
      if (message.status === "streaming") {
        setConversations((prev) =>
          prev.map((conv) =>
            conv.id === conversationId
              ? { ...conv, messages: [...conv.messages, message] }
              : conv,
          ),
        );
        return null;
      }

      setStorageError(null);
      try {
        const data = await apiFetch<{
          ok: true;
          conversation: AssistantConversation;
        }>(
          `/api/assistant/conversations/${encodeURIComponent(conversationId)}/messages`,
          {
            method: "POST",
            body: JSON.stringify(toAppendMessagePayload(message)),
          },
        );
        upsertConversation(data.conversation);
        return data.conversation;
      } catch (error) {
        setStorageError(getApiErrorMessage(error, "Failed to save message."));
        return null;
      }
    },
    [upsertConversation],
  );

  const updateMessage = useCallback(
    async (
      conversationId: string,
      messageId: string,
      updater: (prev: AssistantMessage) => AssistantMessage,
    ): Promise<AssistantConversation | null> => {
      const conv = conversations.find((c) => c.id === conversationId);
      const currentMsg = conv?.messages.find((m) => m.id === messageId);
      const baseMsg: AssistantMessage = currentMsg ?? {
        id: messageId,
        role: "assistant",
        content: "",
        createdAt: new Date().toISOString(),
        status: "streaming",
      };
      const nextMsg = updater(baseMsg);

      // Transient streaming retry update (do not hit DB until reply finishes)
      if (nextMsg.status === "streaming") {
        setConversations((prev) =>
          prev.map((c) =>
            c.id === conversationId
              ? {
                  ...c,
                  messages: c.messages.map((m) =>
                    m.id === messageId ? nextMsg : m,
                  ),
                }
              : c,
          ),
        );
        return null;
      }

      setStorageError(null);
      try {
        if (messageId.startsWith(TEMP_STREAM_PREFIX)) {
          const data = await apiFetch<{
            ok: true;
            conversation: AssistantConversation;
          }>(
            `/api/assistant/conversations/${encodeURIComponent(conversationId)}/messages`,
            {
              method: "POST",
              body: JSON.stringify(toAppendMessagePayload(nextMsg)),
            },
          );
          upsertConversation(data.conversation);
          return data.conversation;
        }

        const data = await apiFetch<{
          ok: true;
          conversation: AssistantConversation;
        }>(
          `/api/assistant/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}`,
          {
            method: "PATCH",
            body: JSON.stringify({
              content: nextMsg.content.trim() || undefined,
              status: nextMsg.status,
              sourceMode: nextMsg.sourceMode ?? null,
              errorMessage: nextMsg.errorMessage ?? null,
              planCard: nextMsg.planCard ?? null,
              actionProposals: nextMsg.actionProposals ?? null,
            }),
          },
        );
        upsertConversation(data.conversation);
        return data.conversation;
      } catch (error) {
        // Remove transient placeholder on failure without faking persistence
        if (messageId.startsWith(TEMP_STREAM_PREFIX)) {
          setConversations((prev) =>
            prev.map((c) =>
              c.id === conversationId
                ? { ...c, messages: c.messages.filter((m) => m.id !== messageId) }
                : c,
            ),
          );
        }
        setStorageError(getApiErrorMessage(error, "Failed to update message."));
        return null;
      }
    },
    [conversations, upsertConversation],
  );

  const updateActionStatus = useCallback(
    async (
      conversationId: string,
      messageId: string,
      actionId: string,
      status: AssistantActionStatus,
      error?: string,
    ): Promise<boolean> => {
      const updated = await updateMessage(conversationId, messageId, (msg) => ({
        ...msg,
        actionProposals: msg.actionProposals?.map((proposal) =>
          proposal.id === actionId
            ? { ...proposal, status, error }
            : proposal,
        ),
      }));
      return updated !== null;
    },
    [updateMessage],
  );

  const deleteConversation = useCallback(
    async (conversationId: string): Promise<boolean> => {
      setStorageError(null);
      try {
        await apiFetch<{ ok: true }>(
          `/api/assistant/conversations/${encodeURIComponent(conversationId)}`,
          { method: "DELETE" },
        );
        setConversations((prev) =>
          prev.filter((conv) => conv.id !== conversationId),
        );
        return true;
      } catch (error) {
        setStorageError(
          getApiErrorMessage(error, "Failed to delete conversation."),
        );
        return false;
      }
    },
    [],
  );

  const clearStorageError = useCallback(() => setStorageError(null), []);

  const value = useMemo<AssistantContextValue>(
    () => ({
      conversations,
      isHydrated: !isLoading,
      isLoading,
      loadError,
      storageError,
      createConversation,
      appendMessage,
      updateMessage,
      updateActionStatus,
      deleteConversation,
      reload,
      clearStorageError,
      createMessage,
    }),
    [
      conversations,
      isLoading,
      loadError,
      storageError,
      createConversation,
      appendMessage,
      updateMessage,
      updateActionStatus,
      deleteConversation,
      reload,
      clearStorageError,
      createMessage,
    ],
  );

  return (
    <AssistantContext.Provider value={value}>
      {children}
    </AssistantContext.Provider>
  );
}

export function AssistantProvider({ children }: { children: React.ReactNode }) {
  const mode = useStorageMode();
  return mode === "database" ? (
    <AssistantDatabaseProvider>{children}</AssistantDatabaseProvider>
  ) : (
    <AssistantLocalProvider>{children}</AssistantLocalProvider>
  );
}

export function useAssistant(): AssistantContextValue {
  const context = useContext(AssistantContext);
  if (!context) {
    throw new Error("useAssistant must be used within an AssistantProvider");
  }
  return context;
}
