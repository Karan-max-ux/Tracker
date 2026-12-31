"use client";

import { useState } from "react";
import {
  AlertCircle,
  Check,
  Copy,
  Loader2,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatAssistantMessageTime } from "@/lib/assistant-service";
import type {
  AssistantActionProposal,
  AssistantMessage,
} from "@/types/assistant";
import { AssistantActionCard } from "./assistant-action-card";

interface AssistantMessageListProps {
  messages: AssistantMessage[];
  isBusy: boolean;
  onRegenerate: (messageId: string) => void;
  onRetry: (messageId: string) => void;
  onConfirmAction: (messageId: string, proposal: AssistantActionProposal) => void;
  onCancelAction: (messageId: string, proposal: AssistantActionProposal) => void;
}

export function AssistantMessageList({
  messages,
  isBusy,
  onRegenerate,
  onRetry,
  onConfirmAction,
  onCancelAction,
}: AssistantMessageListProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  async function handleCopy(message: AssistantMessage) {
    if (!message.content) return;
    try {
      await navigator.clipboard.writeText(message.content);
      setCopiedId(message.id);
      setTimeout(() => {
        setCopiedId((current) => (current === message.id ? null : current));
      }, 1500);
    } catch {
      // Ignore clipboard failures in restricted browser environments
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {messages.map((message) => {
        const timeLabel = formatAssistantMessageTime(message.createdAt);

        if (message.role === "user") {
          return (
            <div key={message.id} className="flex justify-end">
              <div className="max-w-lg bg-primary text-on-primary rounded-md px-4 py-3 flex flex-col gap-1">
                <p className="text-body-md whitespace-pre-wrap break-words">
                  {message.content}
                </p>
                {timeLabel && (
                  <span className="text-label-sm text-on-primary/80 self-end tabular-nums">
                    {timeLabel}
                  </span>
                )}
              </div>
            </div>
          );
        }

        return (
          <div key={message.id} className="flex items-start gap-3">
            <div className="w-8 h-8 rounded bg-surface border border-border flex items-center justify-center shrink-0 mt-0.5">
              <Sparkles
                className="w-4 h-4 text-on-surface stroke-[1.75]"
                aria-hidden="true"
              />
            </div>

            <div className="flex-1 flex flex-col gap-2.5 min-w-0">
              <div className="bg-surface border border-border rounded-md p-4 flex flex-col gap-3">
                {message.status === "streaming" ? (
                  <div className="inline-flex items-center gap-2 text-body-sm text-text-secondary">
                    <Loader2
                      className="w-4 h-4 animate-spin stroke-[1.75]"
                      aria-hidden="true"
                    />
                    <span>Generating response...</span>
                  </div>
                ) : message.status === "error" ? (
                  <div className="flex flex-col gap-2">
                    <div
                      role="alert"
                      className="inline-flex items-start gap-2 text-body-sm text-on-surface"
                    >
                      <AlertCircle
                        className="w-4 h-4 shrink-0 mt-0.5 stroke-[1.75]"
                        aria-hidden="true"
                      />
                      <span>
                        {message.errorMessage ??
                          "Unable to generate a response. Please retry."}
                      </span>
                    </div>
                  </div>
                ) : (
                  <p className="text-body-md text-on-surface whitespace-pre-wrap break-words">
                    {message.content}
                  </p>
                )}

                {message.planCard && message.status === "complete" && (
                  <div className="p-3.5 rounded bg-surface-subtle border border-border flex flex-col gap-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-label-md text-on-surface-subtle">
                        {message.planCard.title}
                      </span>
                      <span className="text-label-sm text-secondary tabular-nums">
                        {message.planCard.totalLabel}
                      </span>
                    </div>
                    <div className="flex flex-col gap-1.5 text-body-sm text-secondary">
                      {message.planCard.items.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-3"
                        >
                          <span>{item.title}</span>
                          <span className="tabular-nums shrink-0">
                            {item.durationLabel}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {message.actionProposals &&
                  message.actionProposals.length > 0 &&
                  message.status === "complete" && (
                    <div className="flex flex-col gap-2">
                      {message.actionProposals.map((proposal) => (
                        <AssistantActionCard
                          key={proposal.id}
                          proposal={proposal}
                          onConfirm={(item) =>
                            onConfirmAction(message.id, item)
                          }
                          onCancel={(item) => onCancelAction(message.id, item)}
                        />
                      ))}
                    </div>
                  )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-label-sm text-text-secondary px-1">
                <div className="flex items-center gap-2">
                  {timeLabel && <span className="tabular-nums">{timeLabel}</span>}
                  {message.sourceMode && message.status === "complete" && (
                    <Badge variant="subtle">
                      {message.sourceMode === "openai"
                        ? "OpenAI"
                        : "Local Mode"}
                    </Badge>
                  )}
                </div>

                {message.status !== "streaming" && (
                  <div className="flex items-center gap-3">
                    {message.status === "complete" && message.content && (
                      <button
                        type="button"
                        onClick={() => handleCopy(message)}
                        className="inline-flex items-center gap-1 hover:text-on-surface transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm cursor-pointer"
                      >
                        {copiedId === message.id ? (
                          <>
                            <Check
                              className="w-3.5 h-3.5 stroke-[2]"
                              aria-hidden="true"
                            />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy
                              className="w-3.5 h-3.5 stroke-[1.75]"
                              aria-hidden="true"
                            />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    )}

                    {message.status === "error" ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onRetry(message.id)}
                        className="inline-flex items-center gap-1 text-on-surface hover:underline disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm cursor-pointer"
                      >
                        <RefreshCw
                          className="w-3.5 h-3.5 stroke-[1.75]"
                          aria-hidden="true"
                        />
                        <span>Retry</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onRegenerate(message.id)}
                        className="inline-flex items-center gap-1 hover:text-on-surface disabled:opacity-50 transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm cursor-pointer"
                      >
                        <RefreshCw
                          className="w-3.5 h-3.5 stroke-[1.75]"
                          aria-hidden="true"
                        />
                        <span>Regenerate</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
