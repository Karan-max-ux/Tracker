import { Copy, RefreshCw, Sparkles } from "lucide-react";
import type { AssistantMessage } from "@/types";

interface AssistantMessageListProps {
  messages: AssistantMessage[];
}

export function AssistantMessageList({
  messages,
}: AssistantMessageListProps) {
  return (
    <div className="flex flex-col gap-6">
      {messages.map((message) => {
        if (message.role === "user") {
          return (
            <div key={message.id} className="flex justify-end">
              <div className="max-w-lg bg-primary text-on-primary rounded-md px-4 py-3 flex flex-col gap-1">
                <p className="text-body-md">{message.content}</p>
                <span className="text-label-sm text-on-primary/80 self-end tabular-nums">
                  {message.timestamp}
                </span>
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

            <div className="flex-1 flex flex-col gap-3 min-w-0">
              <div className="bg-surface border border-border rounded-md p-4 flex flex-col gap-3">
                <p className="text-body-md text-on-surface">
                  {message.highlights
                    ? message.highlights.map((part, index) =>
                        part.strong ? (
                          <strong key={index} className="font-semibold">
                            {part.text}
                          </strong>
                        ) : (
                          <span key={index}>{part.text}</span>
                        ),
                      )
                    : message.content}
                </p>

                {message.planCard && (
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
              </div>

              <div className="flex items-center justify-between text-label-sm text-text-secondary px-1">
                <span className="tabular-nums">{message.timestamp}</span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 hover:text-on-surface transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5 stroke-[1.75]" aria-hidden="true" />
                    <span>Copy</span>
                  </button>
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 hover:text-on-surface transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm cursor-pointer"
                  >
                    <RefreshCw
                      className="w-3.5 h-3.5 stroke-[1.75]"
                      aria-hidden="true"
                    />
                    <span>Regenerate</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
