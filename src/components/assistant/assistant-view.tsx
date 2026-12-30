"use client";

import { useState } from "react";
import { ArrowUp, Paperclip, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { AssistantConversation } from "@/types";
import { AssistantEmptyState } from "./assistant-empty-state";
import { AssistantMessageList } from "./assistant-message-list";

interface AssistantViewProps {
  conversations: AssistantConversation[];
  suggestedPrompts: string[];
}

export function AssistantView({
  conversations,
  suggestedPrompts,
}: AssistantViewProps) {
  const [selectedId, setSelectedId] = useState<string | null>(
    conversations[0]?.id ?? null,
  );
  const [draft, setDraft] = useState("");

  const activeConversation = selectedId
    ? conversations.find((conv) => conv.id === selectedId) ?? null
    : null;

  return (
    <div className="flex flex-col gap-4">
      {/* Assistant Sub-header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <h2 className="font-headline text-headline-lg text-on-surface">
            AI Assistant
          </h2>
          <p className="text-body-sm text-text-secondary">
            Static mock preview — no live AI API requests are sent.
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() =>
            setSelectedId((prev) =>
              prev === null ? (conversations[0]?.id ?? null) : null,
            )
          }
        >
          <Plus className="w-3.5 h-3.5 stroke-[1.75]" aria-hidden="true" />
          <span>New Chat</span>
        </Button>
      </div>

      {/* Main Split Chat Workspace */}
      <section className="bg-background border border-border rounded-md overflow-hidden flex min-h-[560px]">
        {/* Conversation History Panel */}
        <aside
          aria-label="Recent conversations"
          className="hidden md:flex w-64 border-r border-border bg-surface flex-col p-4 gap-3 shrink-0"
        >
          <span className="text-label-sm text-text-secondary px-2">
            Recent conversations
          </span>
          <div className="flex flex-col gap-1">
            {conversations.map((conv) => {
              const active = selectedId === conv.id;
              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => setSelectedId(conv.id)}
                  aria-current={active ? "true" : undefined}
                  className={cn(
                    "w-full text-left px-3 py-2 rounded text-label-md truncate transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer",
                    active
                      ? "bg-surface-subtle text-on-surface-subtle font-medium"
                      : "text-text-secondary hover:bg-surface-subtle hover:text-on-surface",
                  )}
                >
                  {conv.title}
                </button>
              );
            })}
          </div>
        </aside>

        {/* Main Conversation Area */}
        <div className="flex-1 flex flex-col justify-between max-w-[820px] w-full mx-auto p-4 sm:p-6 gap-6 min-w-0">
          {activeConversation ? (
            <AssistantMessageList messages={activeConversation.messages} />
          ) : (
            <AssistantEmptyState
              prompts={suggestedPrompts}
              onSelectPrompt={(prompt) => setDraft(prompt)}
            />
          )}

          {/* Input Area */}
          <div className="bg-surface border border-border rounded-md p-3 flex flex-col gap-2">
            <textarea
              rows={2}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Ask CourseTrack AI about your schedule, deadlines, or study plan..."
              aria-label="Message CourseTrack AI"
              className="w-full border-0 bg-transparent p-1 text-body-md text-on-surface placeholder:text-text-secondary focus:outline-none focus:ring-0 resize-none"
            />
            <div className="flex items-center justify-between pt-2 border-t border-border">
              <button
                type="button"
                aria-label="Attach context"
                className="p-1.5 rounded text-text-secondary hover:text-on-surface hover:bg-surface-subtle transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
              >
                <Paperclip className="w-4 h-4 stroke-[1.75]" aria-hidden="true" />
              </button>
              <Button type="button" variant="default" size="sm" className="px-3.5 py-1.5">
                <span>Send</span>
                <ArrowUp className="w-3.5 h-3.5 stroke-[2]" aria-hidden="true" />
              </Button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
