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
  ASSISTANT_STORAGE_KEY,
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
  storageError: string | null;
  createConversation: (firstUserMessage?: AssistantMessage) => AssistantConversation;
  appendMessage: (conversationId: string, message: AssistantMessage) => void;
  updateMessage: (
    conversationId: string,
    messageId: string,
    updater: (prev: AssistantMessage) => AssistantMessage,
  ) => void;
  updateActionStatus: (
    conversationId: string,
    messageId: string,
    actionId: string,
    status: AssistantActionStatus,
    error?: string,
  ) => void;
  deleteConversation: (conversationId: string) => void;
  clearStorageError: () => void;
  createMessage: (
    params: Omit<AssistantMessage, "id" | "createdAt">,
  ) => AssistantMessage;
}

const AssistantContext = createContext<AssistantContextValue | null>(null);

const EMPTY_CONVERSATIONS: AssistantConversation[] = [];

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

  // Persist recovery if stored data was malformed or had interrupted streaming messages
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

export function AssistantProvider({
  children,
}: {
  children: React.ReactNode;
}) {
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
      return next;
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
    (firstUserMessage?: AssistantMessage): AssistantConversation => {
      const created = createConversationRecord(firstUserMessage);
      commit((prev) => [created, ...prev]);
      return created;
    },
    [commit],
  );

  const appendMessage = useCallback(
    (conversationId: string, message: AssistantMessage) => {
      const now = new Date().toISOString();
      commit((prev) =>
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
    },
    [commit],
  );

  const updateMessage = useCallback(
    (
      conversationId: string,
      messageId: string,
      updater: (prev: AssistantMessage) => AssistantMessage,
    ) => {
      const now = new Date().toISOString();
      commit((prev) =>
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
    },
    [commit],
  );

  const updateActionStatus = useCallback(
    (
      conversationId: string,
      messageId: string,
      actionId: string,
      status: AssistantActionStatus,
      error?: string,
    ) => {
      updateMessage(conversationId, messageId, (msg) => ({
        ...msg,
        actionProposals: msg.actionProposals?.map((proposal) =>
          proposal.id === actionId
            ? { ...proposal, status, error }
            : proposal,
        ),
      }));
    },
    [updateMessage],
  );

  const deleteConversation = useCallback(
    (conversationId: string) => {
      commit((prev) => prev.filter((conv) => conv.id !== conversationId));
    },
    [commit],
  );

  const clearStorageError = useCallback(() => setStorageError(null), []);

  const value = useMemo<AssistantContextValue>(
    () => ({
      conversations,
      isHydrated,
      storageError,
      createConversation,
      appendMessage,
      updateMessage,
      updateActionStatus,
      deleteConversation,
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

export function useAssistant(): AssistantContextValue {
  const context = useContext(AssistantContext);
  if (!context) {
    throw new Error("useAssistant must be used within an AssistantProvider");
  }
  return context;
}
