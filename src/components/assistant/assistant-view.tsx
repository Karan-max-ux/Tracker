"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowUp,
  History,
  Loader2,
  Paperclip,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { SUGGESTED_PROMPTS } from "@/data/mock/assistant";
import { useAnalytics } from "@/hooks/use-analytics";
import { useAssistant } from "@/hooks/use-assistant";
import { useAvailability } from "@/hooks/use-availability";
import { useCourses } from "@/hooks/use-courses";
import { usePreferences } from "@/hooks/use-preferences";
import { useStudySessions } from "@/hooks/use-study-sessions";
import { useTasks } from "@/hooks/use-tasks";
import { generateLocalFallbackReply } from "@/lib/ai/local-fallback";
import { buildAssistantContext } from "@/lib/assistant-context";
import {
  MAX_CONTEXT_MESSAGES_FOR_API,
  sanitizeProposals,
  validateProposalAgainstStores,
} from "@/lib/assistant-service";
import { cn } from "@/lib/utils";
import type {
  AIProviderResponse,
  AssistantActionProposal,
  AssistantConfigStatus,
  AssistantConversation,
} from "@/types/assistant";
import { AssistantEmptyState } from "./assistant-empty-state";
import { AssistantMessageList } from "./assistant-message-list";

export function AssistantView() {
  const {
    conversations,
    storageError,
    clearStorageError,
    createConversation,
    appendMessage,
    updateMessage,
    updateActionStatus,
    deleteConversation,
    createMessage,
  } = useAssistant();

  const { courses } = useCourses();
  const { tasks, todayDate: taskTodayDate, createTask } = useTasks();
  const {
    sessions,
    todayDate: sessionTodayDate,
    createSession,
    rescheduleSession,
  } = useStudySessions();
  const { config: availability } = useAvailability();
  const { preferences } = usePreferences();
  const analytics = useAnalytics("30d");

  const todayDate = sessionTodayDate || taskTodayDate;

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [includeContext, setIncludeContext] = useState(false); // Defaults strictly to OFF
  const [isSending, setIsSending] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [convToDelete, setConvToDelete] =
    useState<AssistantConversation | null>(null);
  const [isMobileHistoryOpen, setIsMobileHistoryOpen] = useState(false);
  const [serverStatus, setServerStatus] = useState<AssistantConfigStatus>({
    openaiConfigured: false,
    activeMode: "local-fallback",
  });

  const inFlightRef = useRef(false);
  const activeActionLocksRef = useRef<Set<string>>(new Set());
  const historyButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isMobileHistoryOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setIsMobileHistoryOpen(false);
        historyButtonRef.current?.focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isMobileHistoryOpen]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/assistant", { method: "GET" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: AssistantConfigStatus | null) => {
        if (!cancelled && data && typeof data.openaiConfigured === "boolean") {
          setServerStatus(data);
        }
      })
      .catch(() => {
        // Stay cleanly in Local Mode when status check fails
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const activeConversation = useMemo(
    () =>
      selectedId
        ? conversations.find((conv) => conv.id === selectedId) ?? null
        : null,
    [conversations, selectedId],
  );

  const liveStoreContext = useMemo(
    () => ({ courses, tasks, sessions }),
    [courses, tasks, sessions],
  );

  const validCourseIds = useMemo(
    () => new Set(courses.map((c) => c.id)),
    [courses],
  );
  const validTaskIds = useMemo(
    () => new Set(tasks.map((t) => t.id)),
    [tasks],
  );

  function buildFreshContext() {
    if (!includeContext) return null;
    return buildAssistantContext({
      courses,
      tasks,
      sessions,
      availability,
      preferences,
      analytics,
      todayDate,
    });
  }

  async function requestReply(
    conversationId: string,
    targetAssistantMsgId: string,
    promptMessages: Array<{ role: "user" | "assistant"; content: string }>,
  ) {
    const context = buildFreshContext();
    const trimmedHistory = promptMessages.slice(-MAX_CONTEXT_MESSAGES_FOR_API);

    try {
      let reply: AIProviderResponse;

      if (serverStatus.openaiConfigured) {
        const res = await fetch("/api/assistant", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            messages: trimmedHistory,
            includeContext,
            context,
          }),
        });

        const body = (await res.json()) as {
          ok?: boolean;
          code?: string;
          error?: string;
          reply?: AIProviderResponse;
        };

        if (res.ok && body.ok && body.reply) {
          reply = body.reply;
        } else if (body.code === "AI_NOT_CONFIGURED") {
          setServerStatus({
            openaiConfigured: false,
            activeMode: "local-fallback",
          });
          reply = generateLocalFallbackReply({
            messages: trimmedHistory,
            includeContext,
            context,
          });
        } else if (res.status === 401) {
          throw new Error("Your session expired. Please sign in again.");
        } else if (res.status === 429) {
          const retryAfter = res.headers.get("Retry-After");
          throw new Error(
            retryAfter
              ? `Too many assistant requests. Please wait ${retryAfter} seconds and try again.`
              : body.error ||
                  "Too many assistant requests. Please wait a moment and try again.",
          );
        } else {
          throw new Error(
            body.error || "Unable to complete request. Please retry.",
          );
        }
      } else {
        reply = generateLocalFallbackReply({
          messages: trimmedHistory,
          includeContext,
          context,
        });
      }

      const safeProposals = sanitizeProposals(
        reply.actionProposals,
        liveStoreContext,
      );

      const saved = await updateMessage(
        conversationId,
        targetAssistantMsgId,
        (msg) => ({
          ...msg,
          status: "complete",
          content: reply.content,
          sourceMode: reply.sourceMode,
          errorMessage: undefined,
          planCard: reply.planCard,
          actionProposals: safeProposals.length > 0 ? safeProposals : undefined,
        }),
      );
      if (!saved) {
        setRequestError("Unable to save assistant reply. Please retry.");
      }
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Unable to generate a response. Please retry.";
      setRequestError(message);
      await updateMessage(conversationId, targetAssistantMsgId, (msg) => ({
        ...msg,
        status: "error",
        errorMessage: message,
      }));
    } finally {
      inFlightRef.current = false;
      setIsSending(false);
    }
  }

  async function handleSend(textOverride?: string) {
    const content = (textOverride ?? draft).trim();
    if (!content || inFlightRef.current) return;

    inFlightRef.current = true;
    setIsSending(true);
    setRequestError(null);
    setFeedback(null);
    setDraft("");

    const userMsg = createMessage({
      role: "user",
      content,
      status: "complete",
    });

    const placeholderMsg = createMessage({
      role: "assistant",
      content: "",
      status: "streaming",
    });

    let targetConvId: string;
    let promptHistory: Array<{ role: "user" | "assistant"; content: string }>;

    if (activeConversation) {
      targetConvId = activeConversation.id;
      promptHistory = [
        ...activeConversation.messages
          .filter((m) => m.status === "complete" && m.content)
          .map((m) => ({ role: m.role, content: m.content })),
        { role: "user", content },
      ];
      const appendedUser = await appendMessage(targetConvId, userMsg);
      if (!appendedUser) {
        setRequestError("Unable to save your message. Please try again.");
        setDraft(content);
        inFlightRef.current = false;
        setIsSending(false);
        return;
      }
      await appendMessage(targetConvId, placeholderMsg);
    } else {
      const created = await createConversation(userMsg);
      if (!created) {
        setRequestError("Unable to start conversation. Please try again.");
        setDraft(content);
        inFlightRef.current = false;
        setIsSending(false);
        return;
      }
      targetConvId = created.id;
      setSelectedId(targetConvId);
      promptHistory = [{ role: "user", content }];
      await appendMessage(targetConvId, placeholderMsg);
    }

    await requestReply(targetConvId, placeholderMsg.id, promptHistory);
  }

  async function handleRegenerateOrRetry(targetMsgId: string) {
    if (!activeConversation || inFlightRef.current) return;

    const targetIndex = activeConversation.messages.findIndex(
      (m) => m.id === targetMsgId,
    );
    if (targetIndex < 0) return;

    const priorMessages = activeConversation.messages
      .slice(0, targetIndex)
      .filter((m) => m.status === "complete" && m.content)
      .map((m) => ({ role: m.role, content: m.content }));

    if (!priorMessages.some((m) => m.role === "user")) return;

    inFlightRef.current = true;
    setIsSending(true);
    setRequestError(null);
    setFeedback(null);

    await updateMessage(activeConversation.id, targetMsgId, (msg) => ({
      ...msg,
      status: "streaming",
      errorMessage: undefined,
    }));

    await requestReply(activeConversation.id, targetMsgId, priorMessages);
  }

  async function handleConfirmAction(
    messageId: string,
    proposal: AssistantActionProposal,
  ) {
    if (!activeConversation) return;
    if (proposal.status !== "pending") return;

    const lockKey = `${activeConversation.id}:${messageId}:${proposal.id}`;
    if (activeActionLocksRef.current.has(lockKey)) return;
    activeActionLocksRef.current.add(lockKey);

    try {
      const validationError = validateProposalAgainstStores(
        proposal,
        liveStoreContext,
      );
      if (validationError) {
        await updateActionStatus(
          activeConversation.id,
          messageId,
          proposal.id,
          "failed",
          validationError,
        );
        setFeedback(`Action could not be completed: ${validationError}`);
        return;
      }

      if (proposal.kind === "create_session") {
        const result = await createSession(proposal.payload, {
          validCourseIds,
          validTaskIds,
        });
        if (!result.ok) {
          await updateActionStatus(
            activeConversation.id,
            messageId,
            proposal.id,
            "failed",
            result.error,
          );
          setFeedback(`Action failed: ${result.error}`);
          return;
        }
        await updateActionStatus(
          activeConversation.id,
          messageId,
          proposal.id,
          "confirmed",
        );
        setFeedback(`Created study session "${result.session.title}".`);
        return;
      }

      if (proposal.kind === "create_task") {
        const created = await createTask({
          title: proposal.payload.title,
          dueDate: proposal.payload.dueDate,
          priority: proposal.payload.priority,
          courseId: proposal.payload.courseId,
          durationMinutes: proposal.payload.durationMinutes,
          description: proposal.payload.description,
        });
        if (!created) {
          await updateActionStatus(
            activeConversation.id,
            messageId,
            proposal.id,
            "failed",
            "Unable to save task.",
          );
          setFeedback("Action failed: Unable to save task.");
          return;
        }
        await updateActionStatus(
          activeConversation.id,
          messageId,
          proposal.id,
          "confirmed",
        );
        setFeedback(`Created task "${created.title}".`);
        return;
      }

      // reschedule_session
      const result = await rescheduleSession(
        proposal.payload.sessionId,
        proposal.payload.date,
        proposal.payload.startTime,
        proposal.payload.endTime,
      );
      if (!result.ok) {
        await updateActionStatus(
          activeConversation.id,
          messageId,
          proposal.id,
          "failed",
          result.error,
        );
        setFeedback(`Action failed: ${result.error}`);
        return;
      }
      await updateActionStatus(
        activeConversation.id,
        messageId,
        proposal.id,
        "confirmed",
      );
      setFeedback(
        `Rescheduled "${result.session.title}" to ${result.session.date} (${result.session.startTime} – ${result.session.endTime}).`,
      );
    } finally {
      activeActionLocksRef.current.delete(lockKey);
    }
  }

  async function handleCancelAction(
    messageId: string,
    proposal: AssistantActionProposal,
  ) {
    if (!activeConversation || proposal.status !== "pending") return;
    const ok = await updateActionStatus(
      activeConversation.id,
      messageId,
      proposal.id,
      "cancelled",
    );
    if (!ok) return;
    setFeedback("Proposed action cancelled. No records were changed.");
  }

  function handleNewChat() {
    setSelectedId(null);
    setDraft("");
    setRequestError(null);
    setFeedback(null);
    setIsMobileHistoryOpen(false);
  }

  async function handleConfirmDelete() {
    if (!convToDelete) return;
    const deletedId = convToDelete.id;
    const title = convToDelete.title;
    const ok = await deleteConversation(deletedId);
    setConvToDelete(null);
    if (!ok) return;
    if (selectedId === deletedId) {
      setSelectedId(null);
    }
    setFeedback(`Deleted conversation "${title}".`);
  }

  function handleTextareaKeyDown(
    event: React.KeyboardEvent<HTMLTextAreaElement>,
  ) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void handleSend();
    }
  }

  const lastErrorMessageId: string | null = useMemo(() => {
    if (!activeConversation) return null;
    const lastErr = [...activeConversation.messages]
      .reverse()
      .find((m) => m.role === "assistant" && m.status === "error");
    return lastErr?.id ?? null;
  }, [activeConversation]);

  const statusText = serverStatus.openaiConfigured
    ? "OpenAI Connected"
    : "Local Mode · No external AI API configured";

  function renderConversationList() {
    if (conversations.length === 0) {
      return (
        <p className="px-2 py-3 text-body-sm text-text-secondary">
          No conversations yet.
        </p>
      );
    }

    return (
      <div className="flex flex-col gap-1">
        {conversations.map((conv) => {
          const active = selectedId === conv.id;
          return (
            <div
              key={conv.id}
              className={cn(
                "flex items-center gap-1 rounded group transition-colors duration-[120ms]",
                active
                  ? "bg-surface-subtle"
                  : "hover:bg-surface-subtle/70",
              )}
            >
              <button
                type="button"
                onClick={() => {
                  setSelectedId(conv.id);
                  setRequestError(null);
                  setIsMobileHistoryOpen(false);
                }}
                aria-current={active ? "true" : undefined}
                className={cn(
                  "flex-1 min-w-0 text-left px-3 py-2 rounded text-label-md truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer",
                  active
                    ? "text-on-surface-subtle font-medium"
                    : "text-text-secondary hover:text-on-surface",
                )}
              >
                {conv.title}
              </button>
              <button
                type="button"
                onClick={() => setConvToDelete(conv)}
                aria-label={`Delete conversation ${conv.title}`}
                title="Delete conversation"
                className="p-1.5 mr-1 rounded text-text-secondary hover:text-on-surface hover:bg-surface opacity-70 hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer shrink-0"
              >
                <Trash2
                  className="w-3.5 h-3.5 stroke-[1.75]"
                  aria-hidden="true"
                />
              </button>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Assistant Sub-header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-headline text-headline-lg text-on-surface">
              AI Assistant
            </h1>
            <Badge variant="subtle">{statusText}</Badge>
          </div>
          <p className="text-body-sm text-text-secondary">
            Recommendations always require your confirmation before modifying
            tasks or calendar sessions.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            ref={historyButtonRef}
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setIsMobileHistoryOpen((prev) => !prev)}
            className="md:hidden"
            aria-expanded={isMobileHistoryOpen}
            aria-controls="assistant-mobile-history"
          >
            <History className="w-3.5 h-3.5 stroke-[1.75]" aria-hidden="true" />
            <span>History</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleNewChat}
          >
            <Plus className="w-3.5 h-3.5 stroke-[1.75]" aria-hidden="true" />
            <span>New Chat</span>
          </Button>
        </div>
      </div>

      {storageError && (
        <div
          role="alert"
          className="p-3.5 rounded bg-surface border border-primary flex items-center justify-between gap-3 text-body-sm text-on-surface"
        >
          <div className="flex items-center gap-2">
            <AlertCircle
              className="w-4 h-4 shrink-0 stroke-[1.75]"
              aria-hidden="true"
            />
            <span>{storageError}</span>
          </div>
          <button
            type="button"
            onClick={clearStorageError}
            aria-label="Dismiss storage error"
            className="p-1 rounded hover:bg-surface-subtle cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {requestError && (
        <div
          role="alert"
          className="p-3.5 rounded bg-surface border border-primary flex items-center justify-between gap-3 text-body-sm text-on-surface"
        >
          <div className="flex items-center gap-2">
            <AlertCircle
              className="w-4 h-4 shrink-0 stroke-[1.75]"
              aria-hidden="true"
            />
            <span>{requestError}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {lastErrorMessageId && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isSending}
                onClick={() => void handleRegenerateOrRetry(lastErrorMessageId)}
              >
                Retry
              </Button>
            )}
            <button
              type="button"
              onClick={() => setRequestError(null)}
              aria-label="Dismiss error"
              className="p-1 rounded hover:bg-surface-subtle cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {feedback && (
        <div
          role="status"
          className="p-3.5 rounded bg-surface border border-border flex items-center justify-between gap-3 text-body-sm text-on-surface"
        >
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss notification"
            className="p-1 rounded hover:bg-surface-subtle cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Mobile Conversation History Panel */}
      {isMobileHistoryOpen && (
        <div
          id="assistant-mobile-history"
          role="region"
          aria-label="Recent conversations"
          className="md:hidden bg-surface border border-border rounded-md p-3 flex flex-col gap-2"
        >
          <div className="flex items-center justify-between px-2">
            <span className="text-label-sm text-text-secondary">
              Recent conversations
            </span>
            <button
              type="button"
              onClick={() => {
                setIsMobileHistoryOpen(false);
                historyButtonRef.current?.focus();
              }}
              aria-label="Close history"
              className="p-1 rounded text-text-secondary hover:text-on-surface cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
          {renderConversationList()}
        </div>
      )}

      {/* Main Split Chat Workspace */}
      <section className="bg-background border border-border rounded-md overflow-hidden flex min-h-[560px]">
        {/* Desktop Conversation History Panel */}
        <aside
          aria-label="Recent conversations"
          className="hidden md:flex w-64 border-r border-border bg-surface flex-col p-4 gap-3 shrink-0"
        >
          <span className="text-label-sm text-text-secondary px-2">
            Recent conversations
          </span>
          {renderConversationList()}
        </aside>

        {/* Main Conversation Area */}
        <div className="flex-1 flex flex-col justify-between max-w-[820px] w-full mx-auto p-4 sm:p-6 gap-6 min-w-0">
          {activeConversation && activeConversation.messages.length > 0 ? (
            <AssistantMessageList
              messages={activeConversation.messages}
              isBusy={isSending}
              onRegenerate={(id) => void handleRegenerateOrRetry(id)}
              onRetry={(id) => void handleRegenerateOrRetry(id)}
              onConfirmAction={handleConfirmAction}
              onCancelAction={handleCancelAction}
            />
          ) : (
            <AssistantEmptyState
              prompts={SUGGESTED_PROMPTS}
              includeContext={includeContext}
              onSelectPrompt={(prompt) => void handleSend(prompt)}
            />
          )}

          {/* Input Area */}
          <div className="bg-surface border border-border rounded-md p-3 flex flex-col gap-2">
            <textarea
              rows={2}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={handleTextareaKeyDown}
              placeholder={
                includeContext
                  ? "Ask about your courses, tasks, deadlines, schedule, or progress..."
                  : "Enable workspace context below to ask about your data..."
              }
              aria-label="Message CourseTrack AI"
              className="w-full border-0 bg-transparent p-1 text-body-md text-on-surface placeholder:text-text-secondary focus:outline-none focus:ring-0 resize-none"
            />
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border">
              <button
                type="button"
                aria-pressed={includeContext}
                onClick={() => setIncludeContext((prev) => !prev)}
                className={cn(
                  "inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-label-sm border transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer",
                  includeContext
                    ? "bg-primary border-primary text-on-primary"
                    : "bg-surface border-border text-text-secondary hover:text-on-surface hover:bg-surface-subtle",
                )}
              >
                <Paperclip className="w-3.5 h-3.5 stroke-[1.75]" aria-hidden="true" />
                <span>
                  {includeContext
                    ? "Workspace context: ON"
                    : "Include workspace context"}
                </span>
              </button>

              <Button
                type="button"
                variant="default"
                size="sm"
                disabled={isSending || draft.trim().length === 0}
                onClick={() => void handleSend()}
                className="px-3.5 py-1.5"
              >
                {isSending ? (
                  <Loader2
                    className="w-3.5 h-3.5 animate-spin stroke-[2]"
                    aria-hidden="true"
                  />
                ) : (
                  <ArrowUp className="w-3.5 h-3.5 stroke-[2]" aria-hidden="true" />
                )}
                <span>Send</span>
              </Button>
            </div>
          </div>
        </div>
      </section>

      <ConfirmDialog
        open={convToDelete !== null}
        title="Delete conversation?"
        description={
          convToDelete
            ? `This will permanently remove "${convToDelete.title}" from your browser.`
            : ""
        }
        confirmLabel="Delete Conversation"
        onConfirm={handleConfirmDelete}
        onCancel={() => setConvToDelete(null)}
      />
    </div>
  );
}
