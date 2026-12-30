import Link from "next/link";
import { Check } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ImportPreviewData } from "@/types";

interface ImportPreviewCardProps {
  data: ImportPreviewData;
  sourceLabel?: string;
}

export function ImportPreviewCard({
  data,
  sourceLabel,
}: ImportPreviewCardProps) {
  return (
    <div className="bg-surface border border-border rounded-md p-6 flex flex-col gap-4">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-8 h-8 rounded bg-surface-subtle border border-border flex items-center justify-center shrink-0">
            <Check
              className="w-4 h-4 text-on-surface stroke-[2]"
              aria-hidden="true"
            />
          </div>
          <div className="flex flex-col gap-0.5">
            <h4 className="font-title text-title-md text-on-surface">
              {data.title}
            </h4>
            <p className="text-body-sm text-text-secondary tabular-nums">
              {sourceLabel ?? data.platform} · {data.moduleCount} modules ·{" "}
              {data.lessonCount} lessons · {data.totalDurationLabel} extracted
            </p>
          </div>
        </div>
        <Badge variant="subtle" className="text-on-surface self-start">
          Ready to save
        </Badge>
      </div>

      <div className="border border-border rounded divide-y divide-border overflow-hidden">
        {data.modules.map((mod) => (
          <div
            key={mod.id}
            className={cn(
              "p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1",
              mod.highlighted && "bg-surface-subtle",
            )}
          >
            <span
              className={cn(
                "text-label-md",
                mod.highlighted ? "text-on-surface-subtle" : "text-on-surface",
              )}
            >
              {mod.title}
            </span>
            <span
              className={cn(
                "text-label-sm tabular-nums shrink-0",
                mod.highlighted ? "text-secondary" : "text-text-secondary",
              )}
            >
              {mod.lessonCount} lessons · {mod.durationLabel}
            </span>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <span className="text-label-sm text-text-secondary">
          Static mock preview — no import processing or persistence in Phase 2.
        </span>
        <div className="flex items-center gap-3">
          <Link
            href="/courses"
            className={buttonVariants({ variant: "outline" })}
          >
            Cancel
          </Link>
          <Link
            href="/courses/react-complete-guide"
            className={buttonVariants({ variant: "default" })}
          >
            Save Course to Workspace
          </Link>
        </div>
      </div>
    </div>
  );
}
