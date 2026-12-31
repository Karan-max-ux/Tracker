"use client";

import { useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Layers,
  Plus,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import {
  calculateModuleStats,
  formatDurationLabel,
} from "@/lib/course-service";
import { cn } from "@/lib/utils";
import type { LessonType } from "@/types";
import type { CreateLessonInput, ModuleRecord } from "@/types/course";

interface CourseModuleListProps {
  modules: ModuleRecord[];
  onToggleLesson: (moduleId: string, lessonId: string) => void;
  onAddModule: (title: string) => void;
  onDeleteModule: (moduleId: string) => void;
  onAddLesson: (moduleId: string, input: CreateLessonInput) => void;
  onDeleteLesson: (moduleId: string, lessonId: string) => void;
}

export function CourseModuleList({
  modules,
  onToggleLesson,
  onAddModule,
  onDeleteModule,
  onAddLesson,
  onDeleteLesson,
}: CourseModuleListProps) {
  const [openIds, setOpenIds] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(modules.map((mod) => [mod.id, Boolean(mod.defaultOpen)])),
  );
  const [showAddModule, setShowAddModule] = useState(false);
  const [newModuleTitle, setNewModuleTitle] = useState("");
  const [addingLessonModId, setAddingLessonModId] = useState<string | null>(
    null,
  );
  const [newLessonTitle, setNewLessonTitle] = useState("");
  const [newLessonDuration, setNewLessonDuration] = useState("");
  const [newLessonType, setNewLessonType] = useState<LessonType>("Video");
  const [newLessonSourceUrl, setNewLessonSourceUrl] = useState("");

  function toggleModule(id: string) {
    setOpenIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  function handleCreateModule(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!newModuleTitle.trim()) return;
    onAddModule(newModuleTitle);
    setNewModuleTitle("");
    setShowAddModule(false);
  }

  function handleCreateLesson(
    event: React.FormEvent<HTMLFormElement>,
    moduleId: string,
  ) {
    event.preventDefault();
    if (!newLessonTitle.trim()) return;
    const rawDuration = newLessonDuration.trim();
    const parsedDuration = rawDuration ? Number(rawDuration) : NaN;
    const durationKnown = Number.isFinite(parsedDuration) && parsedDuration > 0;
    onAddLesson(moduleId, {
      title: newLessonTitle,
      duration: durationKnown ? Math.max(1, Math.round(parsedDuration)) : 0,
      durationKnown,
      type: newLessonType,
      sourceUrl: newLessonSourceUrl.trim() || undefined,
    });
    setNewLessonTitle("");
    setNewLessonDuration("");
    setNewLessonType("Video");
    setNewLessonSourceUrl("");
    setAddingLessonModId(null);
    setOpenIds((prev) => ({ ...prev, [moduleId]: true }));
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Empty state when course has no modules */}
      {modules.length === 0 && !showAddModule && (
        <div className="bg-surface border border-border rounded-md p-10 flex flex-col items-center text-center gap-3">
          <div className="w-10 h-10 rounded-full bg-surface-subtle border border-border flex items-center justify-center">
            <Layers
              className="w-5 h-5 text-secondary stroke-[1.75]"
              aria-hidden="true"
            />
          </div>
          <h4 className="font-title text-title-md text-on-surface">
            No modules yet
          </h4>
          <p className="text-body-sm text-text-secondary max-w-sm">
            Organize this course into modules and lessons to track completed
            durations and overall progress.
          </p>
          <Button
            type="button"
            variant="default"
            size="sm"
            onClick={() => setShowAddModule(true)}
          >
            <Plus className="w-3.5 h-3.5 stroke-[1.75]" aria-hidden="true" />
            <span>Add First Module</span>
          </Button>
        </div>
      )}

      {/* Module Accordions */}
      {modules.map((mod) => {
        const isOpen = openIds[mod.id] ?? Boolean(mod.defaultOpen);
        const modStats = calculateModuleStats(mod);
        const isAddingLesson = addingLessonModId === mod.id;

        return (
          <div
            key={mod.id}
            className="bg-surface border border-border rounded-md overflow-hidden"
          >
            <div className="px-5 py-4 flex items-center justify-between gap-3 hover:bg-surface-subtle transition-colors duration-[120ms] ease-out">
              <button
                type="button"
                onClick={() => toggleModule(mod.id)}
                aria-expanded={isOpen}
                className="flex-1 flex items-center justify-between gap-3 text-left min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm cursor-pointer"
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
                  {modStats.completedLessons} / {modStats.totalLessons} ·{" "}
                  {modStats.durationLabel}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onDeleteModule(mod.id)}
                aria-label={`Delete ${mod.title}`}
                title={`Delete ${mod.title}`}
                className="p-1.5 rounded text-text-secondary hover:text-on-surface hover:bg-surface transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5 stroke-[1.75]" aria-hidden="true" />
              </button>
            </div>

            {isOpen && (
              <div className="divide-y divide-border border-t border-border">
                {mod.lessons.length === 0 ? (
                  <div className="px-5 py-4 text-body-sm text-text-secondary">
                    No lessons in this module yet.
                  </div>
                ) : (
                  mod.lessons.map((lesson, lessonIndex) => {
                    const currentChapter = lesson.chapter?.trim() || undefined;
                    const previousChapter =
                      lessonIndex > 0
                        ? mod.lessons[lessonIndex - 1].chapter?.trim() ||
                          undefined
                        : undefined;
                    const showChapterHeader =
                      Boolean(currentChapter) &&
                      currentChapter !== previousChapter;

                    return (
                      <div key={lesson.id}>
                        {showChapterHeader && (
                          <div className="px-5 py-2 bg-surface-subtle/60 border-b border-border flex items-center justify-between gap-2">
                            <span className="text-label-sm font-medium text-secondary truncate">
                              {currentChapter}
                            </span>
                          </div>
                        )}
                        <div className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-surface-subtle transition-colors duration-[120ms]">
                          <label className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer">
                            <Checkbox
                              checked={lesson.completed}
                              onCheckedChange={() =>
                                onToggleLesson(mod.id, lesson.id)
                              }
                              aria-label={`Mark ${lesson.title} as ${
                                lesson.completed ? "incomplete" : "complete"
                              }`}
                            />
                            <div className="flex flex-col min-w-0">
                              <span
                                className={cn(
                                  "text-body-md truncate transition-colors duration-[120ms]",
                                  lesson.completed
                                    ? "text-text-secondary line-through"
                                    : "text-on-surface",
                                )}
                              >
                                {lesson.title}
                              </span>
                              <span className="text-body-sm text-text-secondary truncate">
                                {lesson.type} ·{" "}
                                {lesson.statusLabel ??
                                  (lesson.completed
                                    ? "Completed"
                                    : "Not started")}
                              </span>
                            </div>
                          </label>

                          <div className="flex items-center gap-2 shrink-0">
                            {lesson.sourceUrl && (
                              <a
                                href={lesson.sourceUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={`Open ${lesson.title} video`}
                                title="Open video"
                                className="p-1 rounded text-text-secondary hover:text-on-surface hover:bg-surface transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                              >
                                <ExternalLink
                                  className="w-3.5 h-3.5 stroke-[1.75]"
                                  aria-hidden="true"
                                />
                              </a>
                            )}
                            <span className="text-label-sm text-text-secondary tabular-nums">
                              {lesson.durationKnown === false
                                ? "Duration unknown"
                                : formatDurationLabel(lesson.duration)}
                            </span>
                            <button
                              type="button"
                              onClick={() => onDeleteLesson(mod.id, lesson.id)}
                              aria-label={`Delete ${lesson.title}`}
                              className="p-1 rounded text-text-secondary hover:text-on-surface hover:bg-surface transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
                            >
                              <Trash2
                                className="w-3.5 h-3.5 stroke-[1.75]"
                                aria-hidden="true"
                              />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}

                {/* Add Lesson Inline Form */}
                <div className="px-5 py-3 bg-surface-subtle/40">
                  {isAddingLesson ? (
                    <form
                      onSubmit={(event) => handleCreateLesson(event, mod.id)}
                      className="flex flex-col gap-2"
                    >
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                        <Input
                          type="text"
                          value={newLessonTitle}
                          onChange={(event) =>
                            setNewLessonTitle(event.target.value)
                          }
                          placeholder="Lesson title"
                          aria-label="New lesson title"
                          required
                          className="flex-1 bg-surface py-1.5"
                        />
                        <Input
                          type="number"
                          min={1}
                          value={newLessonDuration}
                          onChange={(event) =>
                            setNewLessonDuration(event.target.value)
                          }
                          placeholder="min (opt)"
                          aria-label="New lesson duration in minutes (optional)"
                          className="sm:w-24 bg-surface py-1.5 tabular-nums"
                        />
                        <Select
                          value={newLessonType}
                          onChange={(event) =>
                            setNewLessonType(event.target.value as LessonType)
                          }
                          aria-label="New lesson type"
                          className="py-1.5 text-body-sm"
                        >
                          <option value="Video">Video</option>
                          <option value="Exercise">Exercise</option>
                          <option value="Project">Project</option>
                          <option value="Reading">Reading</option>
                        </Select>
                        <div className="flex items-center gap-2">
                          <Button type="submit" size="sm">
                            Add
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setAddingLessonModId(null)}
                          >
                            Cancel
                          </Button>
                        </div>
                      </div>
                      <Input
                        type="url"
                        value={newLessonSourceUrl}
                        onChange={(event) =>
                          setNewLessonSourceUrl(event.target.value)
                        }
                        placeholder="Lesson source URL (optional, https://...)"
                        aria-label="New lesson source URL (optional)"
                        className="bg-surface py-1.5 text-body-sm"
                      />
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setAddingLessonModId(mod.id);
                        setNewLessonTitle("");
                        setNewLessonDuration("");
                        setNewLessonSourceUrl("");
                      }}
                      className="inline-flex items-center gap-1.5 text-label-sm text-text-secondary hover:text-on-surface transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm cursor-pointer"
                    >
                      <Plus
                        className="w-3.5 h-3.5 stroke-[1.75]"
                        aria-hidden="true"
                      />
                      <span>Add Lesson</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        );
      })}

      {/* Add Module Control */}
      {showAddModule ? (
        <form
          onSubmit={handleCreateModule}
          className="bg-surface border border-border rounded-md p-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
        >
          <Input
            type="text"
            value={newModuleTitle}
            onChange={(event) => setNewModuleTitle(event.target.value)}
            placeholder="e.g. Module 4 — Testing & Deployment"
            aria-label="New module title"
            required
            className="flex-1 bg-surface py-2 text-body-md"
          />
          <div className="flex items-center gap-2">
            <Button type="submit" size="sm">
              Save Module
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setShowAddModule(false);
                setNewModuleTitle("");
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        modules.length > 0 && (
          <div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowAddModule(true)}
            >
              <Plus className="w-3.5 h-3.5 stroke-[1.75]" aria-hidden="true" />
              <span>Add Module</span>
            </Button>
          </div>
        )
      )}
    </div>
  );
}
