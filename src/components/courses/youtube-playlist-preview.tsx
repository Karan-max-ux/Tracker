"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  ExternalLink,
  Info,
  PlaySquare,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { formatDurationLabel } from "@/lib/course-service";
import { getDefaultTargetDate } from "@/lib/date";
import { mapDefaultCoursePriority } from "@/lib/preferences-service";
import { usePreferences } from "@/hooks/use-preferences";
import type { PriorityLevel } from "@/types";
import type { CreateCourseInput } from "@/types/course";
import type {
  DuplicateCourseMatch,
  ImportedCourseMetadata,
} from "@/types/integration";

interface YouTubePlaylistPreviewProps {
  metadata: ImportedCourseMetadata;
  duplicateMatch: DuplicateCourseMatch | null;
  isSubmitting: boolean;
  onConfirmCreate: (input: CreateCourseInput) => void;
  onCancel: () => void;
  onUseManualEntry: () => void;
}

export function YouTubePlaylistPreview({
  metadata,
  duplicateMatch,
  isSubmitting,
  onConfirmCreate,
  onCancel,
  onUseManualEntry,
}: YouTubePlaylistPreviewProps) {
  const { preferences } = usePreferences();
  const defaultPriority = mapDefaultCoursePriority(
    preferences.defaultCoursePriority,
  );
  const [title, setTitle] = useState(metadata.title);
  const [description, setDescription] = useState(metadata.description);
  const [instructor, setInstructor] = useState(metadata.instructor);
  const [category, setCategory] = useState("General");
  const [targetDate, setTargetDate] = useState(() => getDefaultTargetDate());
  const [priorityOverride, setPriorityOverride] =
    useState<PriorityLevel | null>(null);
  const priority = priorityOverride ?? defaultPriority;
  const [titleError, setTitleError] = useState<string | null>(null);

  const importedModule = metadata.modules[0];
  const lessons = importedModule?.lessons ?? [];
  const unknownDurationCount = lessons.filter((l) => !l.durationKnown).length;
  const knownTotalMinutes = lessons.reduce(
    (sum, lesson) => sum + (lesson.durationKnown ? lesson.durationMinutes : 0),
    0,
  );

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (duplicateMatch || isSubmitting) return;

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setTitleError("Course title is required.");
      return;
    }

    onConfirmCreate({
      title: trimmedTitle,
      description:
        description.trim() ||
        `Imported from YouTube playlist (${lessons.length} videos).`,
      platform: "YouTube",
      courseUrl: metadata.canonicalUrl,
      thumbnail: metadata.thumbnailUrl,
      instructor: instructor.trim() || "YouTube Creator",
      category: category.trim() || "General",
      targetDate,
      priority,
      modules: [
        {
          title: importedModule?.title ?? "Module 1 — All Videos",
          lessons: lessons.map((lesson) => ({
            title: lesson.title,
            duration: lesson.durationKnown ? lesson.durationMinutes : 0,
            durationKnown: lesson.durationKnown,
            externalId: lesson.externalId,
            sourceUrl: lesson.sourceUrl,
            type: "Video",
          })),
        },
      ],
    });
  }

  return (
    <form
      noValidate
      onSubmit={handleSubmit}
      className="bg-surface border border-border rounded-md p-6 flex flex-col gap-5"
    >
      {/* Header with Thumbnail */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-border">
        <div className="flex items-start gap-4 min-w-0">
          {metadata.thumbnailUrl ? (
            // Plain img avoids requiring dynamic remotePatterns configuration in next.config.ts
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={metadata.thumbnailUrl}
              alt={`${metadata.title} playlist thumbnail`}
              referrerPolicy="no-referrer"
              className="w-28 h-16 rounded border border-border object-cover shrink-0 bg-surface-subtle"
            />
          ) : (
            <div className="w-28 h-16 rounded border border-border bg-surface-subtle flex items-center justify-center shrink-0">
              <PlaySquare
                className="w-5 h-5 text-secondary stroke-[1.75]"
                aria-hidden="true"
              />
            </div>
          )}
          <div className="flex flex-col gap-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-title text-title-md text-on-surface">
                Review Imported Playlist
              </h3>
              <Badge variant="subtle" className="text-on-surface">
                YouTube
              </Badge>
              {metadata.partial && (
                <Badge variant="outline">Partial import</Badge>
              )}
            </div>
            <p className="text-body-sm text-text-secondary tabular-nums">
              {lessons.length} {lessons.length === 1 ? "video" : "videos"} retrieved ·{" "}
              {unknownDurationCount === lessons.length && lessons.length > 0
                ? "Duration unknown"
                : `${formatDurationLabel(knownTotalMinutes)} known duration`}
            </p>
            <a
              href={metadata.canonicalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-mono text-mono-sm text-text-secondary hover:text-on-surface hover:underline break-all"
            >
              <span>{metadata.canonicalUrl}</span>
              <ExternalLink
                className="w-3 h-3 shrink-0 stroke-[1.75]"
                aria-hidden="true"
              />
            </a>
          </div>
        </div>
      </div>

      {/* Duplicate Guard */}
      {duplicateMatch && (
        <div
          role="alert"
          className="rounded-md border border-primary bg-surface-subtle p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle
              className="w-4 h-4 text-on-surface mt-0.5 shrink-0 stroke-[1.75]"
              aria-hidden="true"
            />
            <span className="text-body-sm text-on-surface">
              This playlist already exists as{" "}
              <strong>{duplicateMatch.courseTitle}</strong>. Duplicate creation
              is blocked.
            </span>
          </div>
          <Link
            href={`/courses/${duplicateMatch.courseId}`}
            className={buttonVariants({ variant: "default", size: "sm" })}
          >
            Open Existing Course
          </Link>
        </div>
      )}

      {/* Warnings (partial limit, skipped unavailable videos, unknown durations) */}
      {metadata.warnings.length > 0 && (
        <ul
          role="status"
          className="rounded border border-border bg-surface-subtle/60 p-3.5 flex flex-col gap-1.5 text-body-sm text-text-secondary"
        >
          {metadata.warnings.map((warning) => (
            <li key={warning} className="flex items-start gap-2">
              <Info
                className="w-4 h-4 text-on-surface mt-0.5 shrink-0 stroke-[1.75]"
                aria-hidden="true"
              />
              <span>{warning}</span>
            </li>
          ))}
        </ul>
      )}

      {/* Editable Course Metadata */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <label className="md:col-span-2 flex flex-col gap-1.5">
          <span className="text-label-md text-on-surface">
            Course title <span aria-hidden="true">*</span>
          </span>
          <Input
            type="text"
            value={title}
            onChange={(event) => {
              setTitle(event.target.value);
              if (titleError) setTitleError(null);
            }}
            aria-invalid={Boolean(titleError)}
            className="bg-surface py-2 text-body-md"
          />
          {titleError && (
            <span className="inline-flex items-center gap-1 text-label-sm text-on-surface">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              {titleError}
            </span>
          )}
        </label>

        <label className="md:col-span-2 flex flex-col gap-1.5">
          <span className="text-label-md text-on-surface">Description</span>
          <Textarea
            rows={3}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Optional description for this course..."
          />
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="text-label-md text-on-surface">
            Creator / Instructor
          </span>
          <Input
            type="text"
            value={instructor}
            onChange={(event) => setInstructor(event.target.value)}
            className="bg-surface py-2 text-body-md"
          />
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="text-label-md text-on-surface">Category</span>
          <Input
            type="text"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
            placeholder="e.g. Web Development"
            className="bg-surface py-2 text-body-md"
          />
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="text-label-md text-on-surface">
            Target completion date
          </span>
          <Input
            type="date"
            value={targetDate}
            onChange={(event) => setTargetDate(event.target.value)}
            className="bg-surface py-2 text-body-md tabular-nums"
          />
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="text-label-md text-on-surface">Priority</span>
          <Select
            value={priority}
            onChange={(event) =>
              setPriorityOverride(event.target.value as PriorityLevel)
            }
            className="w-full"
          >
            <option value="Medium">Medium</option>
            <option value="High">High</option>
            <option value="Low">Low</option>
          </Select>
        </label>
      </div>

      {/* Single Module Lesson List */}
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-label-md text-on-surface">
            {importedModule?.title ?? "Module 1 — All Videos"}
          </h4>
          <span className="text-label-sm text-text-secondary tabular-nums">
            {lessons.length} {lessons.length === 1 ? "lesson" : "lessons"} · All
            marked incomplete by default
          </span>
        </div>

        {lessons.length === 0 ? (
          <div className="border border-border rounded p-6 text-center text-body-sm text-text-secondary">
            No accessible videos were returned from this playlist. You can switch
            to Manual Entry to add lessons yourself.
          </div>
        ) : (
          <div className="border border-border rounded divide-y divide-border max-h-80 overflow-y-auto">
            {lessons.map((lesson, index) => (
              <div
                key={lesson.externalId ?? `${lesson.position}-${index}`}
                className="px-4 py-2.5 flex items-center justify-between gap-3 text-body-sm"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="font-mono text-mono-sm text-text-secondary tabular-nums w-6 shrink-0">
                    {index + 1}.
                  </span>
                  <div className="flex flex-col min-w-0">
                    <span className="text-on-surface truncate">
                      {lesson.title}
                    </span>
                    {lesson.sourceUrl && (
                      <a
                        href={lesson.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-label-sm text-text-secondary hover:text-on-surface hover:underline w-fit"
                      >
                        <span>Open video</span>
                        <ExternalLink
                          className="w-3 h-3 shrink-0 stroke-[1.75]"
                          aria-hidden="true"
                        />
                      </a>
                    )}
                  </div>
                </div>
                <span className="text-label-sm text-text-secondary tabular-nums shrink-0">
                  {lesson.durationKnown
                    ? formatDurationLabel(lesson.durationMinutes)
                    : "Duration unknown"}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Confirmation Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-border">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onUseManualEntry}
        >
          Use Manual Entry Instead
        </Button>
        <div className="flex items-center gap-2.5">
          <Button
            type="button"
            variant="outline"
            onClick={onCancel}
            disabled={isSubmitting}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            variant="default"
            disabled={Boolean(duplicateMatch) || isSubmitting}
          >
            {isSubmitting ? "Creating..." : "Create Course"}
          </Button>
        </div>
      </div>
    </form>
  );
}
