import { Sparkles } from "lucide-react";

interface AssistantEmptyStateProps {
  prompts: string[];
  includeContext: boolean;
  onSelectPrompt: (prompt: string) => void;
}

export function AssistantEmptyState({
  prompts,
  includeContext,
  onSelectPrompt,
}: AssistantEmptyStateProps) {
  return (
    <div className="flex-1 flex flex-col items-center justify-center text-center gap-6 py-8">
      <div className="flex flex-col items-center gap-2 max-w-md">
        <div className="w-10 h-10 rounded-md bg-surface border border-border flex items-center justify-center">
          <Sparkles
            className="w-5 h-5 text-on-surface stroke-[1.75]"
            aria-hidden="true"
          />
        </div>
        <h2 className="font-headline text-headline-md text-on-surface">
          Your personal learning assistant
        </h2>
        <p className="text-body-md text-text-secondary">
          {includeContext
            ? "Workspace context is ON — ask about your courses, tasks, deadlines, schedule, or progress."
            : "Enable workspace context below (paperclip icon) so I can answer using your live CourseTrack data."}
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full max-w-xl">
        {prompts.map((prompt) => (
          <button
            key={prompt}
            type="button"
            onClick={() => onSelectPrompt(prompt)}
            className="p-3 rounded bg-surface border border-border hover:border-border-strong text-left text-label-md text-on-surface transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
          >
            {prompt}
          </button>
        ))}
      </div>
    </div>
  );
}
