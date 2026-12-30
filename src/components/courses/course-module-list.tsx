"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import type { CourseModule } from "@/types";

interface CourseModuleListProps {
  modules: CourseModule[];
}

export function CourseModuleList({ modules }: CourseModuleListProps) {
  const [openIds, setOpenIds] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(modules.map((mod) => [mod.id, Boolean(mod.defaultOpen)])),
  );

  function toggleModule(id: string) {
    setOpenIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  return (
    <div className="flex flex-col gap-4">
      {modules.map((mod) => {
        const isOpen = Boolean(openIds[mod.id]);

        return (
          <div
            key={mod.id}
            className="bg-surface border border-border rounded-md overflow-hidden"
          >
            <button
              type="button"
              onClick={() => toggleModule(mod.id)}
              aria-expanded={isOpen}
              className="w-full px-5 py-4 flex items-center justify-between gap-3 hover:bg-surface-subtle transition-colors duration-[120ms] ease-out text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary cursor-pointer"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {isOpen ? (
                  <ChevronDown
                    className="w-4 h-4 text-text-secondary stroke-[1.75] shrink-0"
                    aria-hidden="true"
                  />
                ) : (
                  <ChevronRight
                    className="w-4 h-4 text-text-secondary stroke-[1.75] shrink-0"
                    aria-hidden="true"
                  />
                )}
                <span className="font-title text-title-md text-on-surface truncate">
                  {mod.title}
                </span>
              </div>
              <span className="text-label-sm text-text-secondary tabular-nums shrink-0">
                {mod.completedCount} / {mod.totalCount} · {mod.durationLabel}
              </span>
            </button>

            {isOpen && (
              <div className="divide-y divide-border border-t border-border">
                {mod.lessons.map((lesson) => (
                  <div
                    key={lesson.id}
                    className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-surface-subtle transition-colors duration-[120ms]"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Checkbox
                        checked={lesson.completed}
                        readOnly
                        aria-label={`${lesson.title} (${
                          lesson.completed ? "completed" : "incomplete"
                        })`}
                      />
                      <div className="flex flex-col min-w-0">
                        <span
                          className={cn(
                            "text-body-md truncate",
                            lesson.completed
                              ? "text-text-secondary line-through"
                              : "text-on-surface",
                          )}
                        >
                          {lesson.title}
                        </span>
                        <span className="text-body-sm text-text-secondary truncate">
                          {lesson.type} · {lesson.statusLabel}
                        </span>
                      </div>
                    </div>
                    <span className="text-label-sm text-text-secondary tabular-nums shrink-0">
                      {lesson.durationLabel}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
