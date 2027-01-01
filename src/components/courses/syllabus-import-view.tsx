"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  FileText,
  Info,
  Plus,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useCourses } from "@/hooks/use-courses";
import { usePreferences } from "@/hooks/use-preferences";
import { formatDurationLabel, isValidCourseUrl } from "@/lib/course-service";
import { getDefaultTargetDate } from "@/lib/date";
import { mapDefaultCoursePriority } from "@/lib/preferences-service";
import {
  MAX_SYLLABUS_CHARS,
  SAMPLE_APNA_COLLEGE_SYLLABUS,
  parseSyllabusText,
  type SyllabusParseWarning,
} from "@/lib/integrations/syllabus-parser";
import {
  detectCoursePlatformUrl,
  findDuplicateCourse,
} from "@/lib/integrations/url-detector";
import type { CoursePlatform, LessonType, PriorityLevel } from "@/types";

export interface SyllabusImportHandoff {
  version: number;
  courseUrl: string;
  platform: CoursePlatform;
  suggestedTitle?: string;
  rawText?: string;
  autoParse?: boolean;
  sourceLabel?: string;
}

interface EditableLesson {
  id: string;
  title: string;
  chapter?: string; // undefined = no chapter; string (even "" while editing) preserves chapter group header
  duration: string; // "" means unknown
  type: LessonType;
}

interface ChapterGroup {
  key: string;
  chapter: string | undefined;
  startIndex: number;
  lessons: EditableLesson[];
}

function groupConsecutiveLessons(lessons: EditableLesson[]): ChapterGroup[] {
  const groups: ChapterGroup[] = [];
  for (let i = 0; i < lessons.length; i += 1) {
    const lesson = lessons[i];
    const last = groups[groups.length - 1];
    if (last && last.chapter === lesson.chapter) {
      last.lessons.push(lesson);
    } else {
      groups.push({
        key: `chapter-group-${lesson.id}`,
        chapter: lesson.chapter,
        startIndex: i,
        lessons: [lesson],
      });
    }
  }
  return groups;
}

interface EditableModule {
  id: string;
  title: string;
  open: boolean;
  lessons: EditableLesson[];
}

let draftSeq = 0;
function nextId(prefix: string): string {
  draftSeq += 1;
  return `${prefix}-${draftSeq}`;
}

function moveItem<T>(list: T[], index: number, direction: -1 | 1): T[] {
  const target = index + direction;
  if (target < 0 || target >= list.length) return list;
  const copy = [...list];
  const [item] = copy.splice(index, 1);
  copy.splice(target, 0, item);
  return copy;
}

interface SyllabusImportViewProps {
  handoff?: SyllabusImportHandoff | null;
}

const subscribeNoop = () => () => {};

export function SyllabusImportView({ handoff }: SyllabusImportViewProps) {
  const router = useRouter();
  const { courses, createCourse } = useCourses();
  const { preferences } = usePreferences();
  const defaultPriority = mapDefaultCoursePriority(
    preferences.defaultCoursePriority,
  );
  const defaultTargetDate = useSyncExternalStore(
    subscribeNoop,
    () => getDefaultTargetDate(),
    () => "",
  );

  // Step 1 — Course Details
  const [title, setTitle] = useState(handoff?.suggestedTitle ?? "");
  const [description, setDescription] = useState("");
  const [platform, setPlatform] = useState<CoursePlatform>(
    handoff?.platform ?? "Apna College",
  );
  const [courseUrl, setCourseUrl] = useState(handoff?.courseUrl ?? "");
  const [targetDate, setTargetDate] = useState("");
  const [priorityOverride, setPriorityOverride] =
    useState<PriorityLevel | null>(null);
  const priority = priorityOverride ?? defaultPriority;
  const [appliedHandoffVersion, setAppliedHandoffVersion] = useState<number>(
    handoff?.version ?? 0,
  );
  const [detailsError, setDetailsError] = useState<{
    title?: string;
    courseUrl?: string;
  }>({});

  // Step 2 — Paste Curriculum
  const [rawText, setRawText] = useState("");
  const [parseError, setParseError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<SyllabusParseWarning[]>([]);
  const [showExamples, setShowExamples] = useState(false);

  // Step 3 — Review & Edit Parsed Curriculum
  const [modules, setModules] = useState<EditableModule[]>([]);
  const [hasParsed, setHasParsed] = useState(false);

  // Step 4 — Confirm
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Apply URL-import or File-extraction handoff safely without resetting already-entered fields
  if (handoff && handoff.version !== appliedHandoffVersion) {
    setAppliedHandoffVersion(handoff.version);
    setPlatform(handoff.platform);
    if (handoff.courseUrl) {
      setCourseUrl(handoff.courseUrl);
      setDetailsError((prev) => ({ ...prev, courseUrl: undefined }));
    }
    if (handoff.suggestedTitle && !title.trim()) {
      setTitle(handoff.suggestedTitle);
      setDetailsError((prev) => ({ ...prev, title: undefined }));
    }
    if (handoff.rawText !== undefined) {
      setRawText(handoff.rawText);
      if (handoff.autoParse) {
        const result = parseSyllabusText(handoff.rawText);
        setWarnings(result.warnings);
        if (!result.ok) {
          setParseError(result.error ?? "Unable to parse the extracted syllabus.");
          setHasParsed(false);
          setModules([]);
        } else {
          setParseError(null);
          setModules(
            result.modules.map((mod, modIndex) => ({
              id: mod.id,
              title: mod.title,
              open: modIndex < 3,
              lessons: mod.lessons.map((lesson) => ({
                id: lesson.id,
                title: lesson.title,
                chapter: lesson.chapter,
                duration: lesson.durationKnown ? String(lesson.duration) : "",
                type: lesson.type,
              })),
            })),
          );
          setHasParsed(true);
        }
      }
    }
  }

  const urlDetection = useMemo(() => {
    const trimmed = courseUrl.trim();
    if (!trimmed) return null;
    return detectCoursePlatformUrl(trimmed);
  }, [courseUrl]);

  const duplicateMatch = useMemo(() => {
    if (!urlDetection || !urlDetection.valid) return null;
    return findDuplicateCourse(urlDetection, courses);
  }, [urlDetection, courses]);

  const summary = useMemo(() => {
    const validModules = modules.filter((mod) => mod.title.trim() !== "");
    const allLessons = validModules.flatMap((mod) =>
      mod.lessons.filter((lesson) => lesson.title.trim() !== ""),
    );
    let knownDurationCount = 0;
    let totalKnownMinutes = 0;

    for (const lesson of allLessons) {
      const raw = lesson.duration.trim();
      const parsed = raw ? Number(raw) : NaN;
      if (Number.isFinite(parsed) && parsed > 0) {
        knownDurationCount += 1;
        totalKnownMinutes += Math.max(1, Math.round(parsed));
      }
    }

    return {
      moduleCount: validModules.length,
      lessonCount: allLessons.length,
      knownDurationCount,
      unknownDurationCount: allLessons.length - knownDurationCount,
      totalKnownMinutes,
    };
  }, [modules]);

  function handleUrlChange(nextValue: string) {
    setCourseUrl(nextValue);
    setDetailsError((prev) => ({ ...prev, courseUrl: undefined }));
    const trimmed = nextValue.trim();
    if (!trimmed) return;
    const detected = detectCoursePlatformUrl(trimmed);
    if (detected.valid && detected.provider === "apna-college") {
      setPlatform("Apna College");
      if (detected.suggestedTitle && !title.trim()) {
        setTitle(detected.suggestedTitle);
        setDetailsError((prev) => ({ ...prev, title: undefined }));
      }
    }
  }

  function handleParse() {
    setParseError(null);
    const result = parseSyllabusText(rawText);
    setWarnings(result.warnings);

    if (!result.ok) {
      setParseError(result.error ?? "Unable to parse the pasted syllabus.");
      setHasParsed(false);
      setModules([]);
      return;
    }

    setModules(
      result.modules.map((mod, modIndex) => ({
        id: mod.id,
        title: mod.title,
        open: modIndex < 3,
        lessons: mod.lessons.map((lesson) => ({
          id: lesson.id,
          title: lesson.title,
          chapter: lesson.chapter,
          duration: lesson.durationKnown ? String(lesson.duration) : "",
          type: lesson.type,
        })),
      })),
    );
    setHasParsed(true);
  }

  function handleLoadSample() {
    setRawText(SAMPLE_APNA_COLLEGE_SYLLABUS);
    setParseError(null);
    if (!title.trim()) {
      setTitle("Sigma 8");
    }
    setPlatform("Apna College");
  }

  function updateModule(moduleId: string, patch: Partial<EditableModule>) {
    setModules((prev) =>
      prev.map((mod) => (mod.id === moduleId ? { ...mod, ...patch } : mod)),
    );
  }

  function removeModule(moduleId: string) {
    setModules((prev) => prev.filter((mod) => mod.id !== moduleId));
  }

  function reorderModule(index: number, direction: -1 | 1) {
    setModules((prev) => moveItem(prev, index, direction));
  }

  function addModule() {
    setModules((prev) => [
      ...prev,
      {
        id: nextId("syl-mod"),
        title: `Module ${prev.length + 1}`,
        open: true,
        lessons: [],
      },
    ]);
  }

  function addLesson(moduleId: string) {
    setModules((prev) =>
      prev.map((mod) => {
        if (mod.id !== moduleId) return mod;
        const lastChapter =
          mod.lessons.length > 0
            ? mod.lessons[mod.lessons.length - 1].chapter
            : undefined;
        return {
          ...mod,
          open: true,
          lessons: [
            ...mod.lessons,
            {
              id: nextId("syl-les"),
              title: "",
              chapter: lastChapter,
              duration: "",
              type: "Video",
            },
          ],
        };
      }),
    );
  }

  function renameChapterGroup(
    moduleId: string,
    startIndex: number,
    length: number,
    nextChapter: string,
  ) {
    setModules((prev) =>
      prev.map((mod) => {
        if (mod.id !== moduleId) return mod;
        return {
          ...mod,
          lessons: mod.lessons.map((lesson, idx) =>
            idx >= startIndex && idx < startIndex + length
              ? { ...lesson, chapter: nextChapter }
              : lesson,
          ),
        };
      }),
    );
  }

  function updateLesson(
    moduleId: string,
    lessonId: string,
    patch: Partial<EditableLesson>,
  ) {
    setModules((prev) =>
      prev.map((mod) =>
        mod.id === moduleId
          ? {
              ...mod,
              lessons: mod.lessons.map((lesson) =>
                lesson.id === lessonId ? { ...lesson, ...patch } : lesson,
              ),
            }
          : mod,
      ),
    );
  }

  function removeLesson(moduleId: string, lessonId: string) {
    setModules((prev) =>
      prev.map((mod) =>
        mod.id === moduleId
          ? {
              ...mod,
              lessons: mod.lessons.filter((lesson) => lesson.id !== lessonId),
            }
          : mod,
      ),
    );
  }

  function reorderLesson(
    moduleId: string,
    lessonIndex: number,
    direction: -1 | 1,
  ) {
    setModules((prev) =>
      prev.map((mod) =>
        mod.id === moduleId
          ? { ...mod, lessons: moveItem(mod.lessons, lessonIndex, direction) }
          : mod,
      ),
    );
  }

  async function handleConfirmImport() {
    if (isSubmitting || duplicateMatch) return;

    const nextErrors: { title?: string; courseUrl?: string } = {};
    if (!title.trim()) {
      nextErrors.title = "Course title is required before importing.";
    }
    if (courseUrl.trim() && !isValidCourseUrl(courseUrl)) {
      nextErrors.courseUrl = "Enter a valid http:// or https:// URL.";
    }
    if (urlDetection && !urlDetection.valid) {
      nextErrors.courseUrl = urlDetection.message;
    }

    setDetailsError(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    if (summary.moduleCount === 0 || summary.lessonCount === 0) {
      setParseError(
        "Include at least one module with one named lesson before importing.",
      );
      return;
    }

    setIsSubmitting(true);

    try {
      const created = await createCourse({
      title: title.trim(),
      description:
        description.trim() ||
        `Imported from pasted ${platform} syllabus (${summary.moduleCount} modules, ${summary.lessonCount} lessons).`,
      platform,
      courseUrl: courseUrl.trim(),
      targetDate: targetDate || defaultTargetDate || getDefaultTargetDate(),
      priority,
      modules: modules
        .filter((mod) => mod.title.trim() !== "")
        .map((mod) => ({
          title: mod.title.trim(),
          lessons: mod.lessons
            .filter((lesson) => lesson.title.trim() !== "")
            .map((lesson) => {
              const rawDuration = lesson.duration.trim();
              const parsedDuration = rawDuration ? Number(rawDuration) : NaN;
              const durationKnown =
                Number.isFinite(parsedDuration) && parsedDuration > 0;
              return {
                title: lesson.title.trim(),
                chapter: lesson.chapter?.trim() || undefined,
                duration: durationKnown
                  ? Math.max(1, Math.round(parsedDuration))
                  : 0,
                durationKnown,
                type: lesson.type,
              };
            }),
        }))
        .filter((mod) => mod.lessons.length > 0),
    });

      router.push(`/courses/${created.id}`);
    } catch (error) {
      setParseError(
        error instanceof Error
          ? error.message
          : "Failed to import course. Please try again.",
      );
      setIsSubmitting(false);
    }
  }

  const charCount = rawText.length;
  const overCharLimit = charCount > MAX_SYLLABUS_CHARS;

  return (
    <section className="flex flex-col gap-5">
      {/* Step 1 — Course Details */}
      <div className="bg-surface border border-border rounded-md p-6 flex flex-col gap-4">
        <div className="flex flex-col gap-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="subtle" className="text-on-surface">
              Step 1
            </Badge>
            <h3 className="font-title text-title-md text-on-surface">
              Course Details
            </h3>
          </div>
          <p className="text-body-sm text-text-secondary">
            Works entirely locally — no Apna College password, scraping, or
            external API is used.
          </p>
        </div>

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
                if (detailsError.title) {
                  setDetailsError((prev) => ({ ...prev, title: undefined }));
                }
              }}
              placeholder="e.g. Sigma 8"
              aria-invalid={Boolean(detailsError.title)}
              className="bg-surface py-2 text-body-md"
            />
            {detailsError.title && (
              <span className="inline-flex items-center gap-1 text-label-sm text-on-surface">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                {detailsError.title}
              </span>
            )}
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">Platform</span>
            <Select
              value={platform}
              onChange={(event) =>
                setPlatform(event.target.value as CoursePlatform)
              }
              className="w-full"
            >
              <option value="Apna College">Apna College</option>
              <option value="YouTube">YouTube</option>
              <option value="Udemy">Udemy</option>
              <option value="Coursera">Coursera</option>
              <option value="Other">Other</option>
            </Select>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              Target completion date
            </span>
            <Input
              type="date"
              value={targetDate || defaultTargetDate}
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

          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              Course URL (optional)
            </span>
            <Input
              type="url"
              value={courseUrl}
              onChange={(event) => handleUrlChange(event.target.value)}
              placeholder="https://www.apnacollege.in/path-player?courseid=sigma-8"
              aria-invalid={Boolean(detailsError.courseUrl)}
              className="bg-surface py-2 text-body-md"
            />
            {detailsError.courseUrl && (
              <span className="inline-flex items-center gap-1 text-label-sm text-on-surface">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                {detailsError.courseUrl}
              </span>
            )}
          </label>

          <label className="md:col-span-2 flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              Description (optional)
            </span>
            <Textarea
              rows={2}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Brief summary of this course..."
            />
          </label>
        </div>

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
                This URL already matches{" "}
                <strong>{duplicateMatch.courseTitle}</strong> (
                {duplicateMatch.platform}). Duplicate import is blocked.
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
      </div>

      {/* Step 2 — Paste Curriculum */}
      <div className="bg-surface border border-border rounded-md p-6 flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="subtle" className="text-on-surface">
                Step 2
              </Badge>
              <h3 className="font-title text-title-md text-on-surface">
                Paste Curriculum
              </h3>
            </div>
            <p className="text-body-sm text-text-secondary">
              Paste your syllabus outline using headings, numbers, bullets, or
              indentation. Unknown durations stay marked unknown.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowExamples((prev) => !prev)}
            >
              {showExamples ? "Hide Format Guide" : "Format Guide"}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleLoadSample}
            >
              Load Sample
            </Button>
          </div>
        </div>

        {showExamples && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 rounded border border-border bg-surface-subtle/50 p-4 text-mono-sm font-mono text-text-secondary">
            <div>
              <div className="font-sans text-label-sm text-on-surface mb-1">
                Modules &amp; Chapters
              </div>
              <pre className="whitespace-pre-wrap">{`Module 1: Java Basics\n  Chapter 1: Intro\n    Variables — 18 min\n    Data Types (22m)`}</pre>
            </div>
            <div>
              <div className="font-sans text-label-sm text-on-surface mb-1">
                Numbered Outline
              </div>
              <pre className="whitespace-pre-wrap">{`1. Java Basics\n  1.1 Introduction\n  1.2 Variables [25m]\n2. DSA\n  2.1 Arrays`}</pre>
            </div>
            <div>
              <div className="font-sans text-label-sm text-on-surface mb-1">
                Caps &amp; Bullets
              </div>
              <pre className="whitespace-pre-wrap">{`JAVA BASICS\n- Introduction\n- Variables — 15 min\n\nDATA STRUCTURES\n- Arrays`}</pre>
            </div>
          </div>
        )}

        <label className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-label-md text-on-surface">
              Syllabus / curriculum text
            </span>
            <span
              className={`text-label-sm tabular-nums ${
                overCharLimit ? "text-on-surface font-medium" : "text-text-secondary"
              }`}
            >
              {charCount.toLocaleString()} / {MAX_SYLLABUS_CHARS.toLocaleString()} chars
            </span>
          </div>
          <Textarea
            rows={10}
            value={rawText}
            onChange={(event) => {
              setRawText(event.target.value);
              if (parseError) setParseError(null);
            }}
            placeholder={`Module 1: Java Basics\n  Variables — 18 min\n  Data Types (22 minutes)\n  Operators`}
            className="font-mono text-mono-sm leading-relaxed"
          />
        </label>

        {parseError && (
          <div
            role="alert"
            className="rounded-md border border-primary bg-surface-subtle/60 p-3.5 flex items-start gap-2.5 text-body-sm text-on-surface"
          >
            <AlertCircle
              className="w-4 h-4 mt-0.5 shrink-0 stroke-[1.75]"
              aria-hidden="true"
            />
            <span>{parseError}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <span className="text-label-sm text-text-secondary">
            Supported duration syntax: <code className="font-mono">— 25 min</code>,{" "}
            <code className="font-mono">(18 minutes)</code>,{" "}
            <code className="font-mono">[35m]</code>,{" "}
            <code className="font-mono">- 1h 20m</code>
          </span>
          <Button
            type="button"
            variant="default"
            onClick={handleParse}
            disabled={overCharLimit}
          >
            <FileText className="w-3.5 h-3.5 stroke-[1.75]" aria-hidden="true" />
            <span>Parse Syllabus</span>
          </Button>
        </div>
      </div>

      {/* Step 3 — Review Parsed Curriculum */}
      {hasParsed && (
        <div className="bg-surface border border-border rounded-md p-6 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-col gap-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="subtle" className="text-on-surface">
                  Step 3
                </Badge>
                <h3 className="font-title text-title-md text-on-surface">
                  Review Parsed Curriculum
                </h3>
              </div>
              <p className="text-body-sm text-text-secondary">
                Edit titles, reorder modules or lessons, adjust optional
                durations, or add/remove items before confirming import.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={addModule}
            >
              <Plus className="w-3.5 h-3.5 stroke-[1.75]" aria-hidden="true" />
              <span>Add Module</span>
            </Button>
          </div>

          {warnings.length > 0 && (
            <ul
              role="status"
              className="rounded border border-border bg-surface-subtle/60 p-3.5 flex flex-col gap-1.5 text-body-sm text-text-secondary"
            >
              {warnings.map((warning, idx) => (
                <li key={`${warning.code}-${warning.line ?? idx}`} className="flex items-start gap-2">
                  <Info
                    className="w-4 h-4 text-on-surface mt-0.5 shrink-0 stroke-[1.75]"
                    aria-hidden="true"
                  />
                  <span>{warning.message}</span>
                </li>
              ))}
            </ul>
          )}

          <div className="flex flex-col gap-3">
            {modules.map((mod, modIndex) => (
              <div
                key={mod.id}
                className="border border-border rounded-md overflow-hidden"
              >
                <div className="px-4 py-3 bg-surface-subtle/40 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => updateModule(mod.id, { open: !mod.open })}
                    aria-expanded={mod.open}
                    aria-label={`${mod.open ? "Collapse" : "Expand"} ${mod.title}`}
                    className="p-1 rounded text-text-secondary hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
                  >
                    {mod.open ? (
                      <ChevronDown className="w-4 h-4 stroke-[1.75]" aria-hidden="true" />
                    ) : (
                      <ChevronRight className="w-4 h-4 stroke-[1.75]" aria-hidden="true" />
                    )}
                  </button>

                  <Input
                    type="text"
                    value={mod.title}
                    onChange={(event) =>
                      updateModule(mod.id, { title: event.target.value })
                    }
                    aria-label={`Module ${modIndex + 1} title`}
                    className="flex-1 min-w-[180px] bg-surface py-1.5 text-body-md font-medium"
                  />

                  <span className="text-label-sm text-text-secondary tabular-nums shrink-0">
                    {mod.lessons.length} {mod.lessons.length === 1 ? "lesson" : "lessons"}
                  </span>

                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      disabled={modIndex === 0}
                      onClick={() => reorderModule(modIndex, -1)}
                      aria-label={`Move ${mod.title} up`}
                    >
                      <ArrowUp className="w-3.5 h-3.5 stroke-[1.75]" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      disabled={modIndex === modules.length - 1}
                      onClick={() => reorderModule(modIndex, 1)}
                      aria-label={`Move ${mod.title} down`}
                    >
                      <ArrowDown className="w-3.5 h-3.5 stroke-[1.75]" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => removeModule(mod.id)}
                      aria-label={`Delete ${mod.title}`}
                    >
                      <Trash2 className="w-3.5 h-3.5 stroke-[1.75]" aria-hidden="true" />
                    </Button>
                  </div>
                </div>

                {mod.open && (
                  <div className="p-4 flex flex-col gap-3 border-t border-border">
                    {mod.lessons.length === 0 ? (
                      <p className="text-body-sm text-text-secondary">
                        No lessons in this module yet. Empty modules are ignored
                        on import.
                      </p>
                    ) : (
                      (() => {
                        const groups = groupConsecutiveLessons(mod.lessons);
                        const hasChapters = mod.lessons.some(
                          (item) => item.chapter !== undefined,
                        );
                        return groups.map((group, groupIndex) => (
                          <div
                            key={group.key}
                            className={
                              group.chapter !== undefined
                                ? "flex flex-col gap-2 rounded border border-border/80 bg-surface-subtle/20 p-3"
                                : "flex flex-col gap-2"
                            }
                          >
                            {group.chapter !== undefined && (
                              <div className="flex flex-wrap items-center gap-2 pb-1.5 border-b border-border/70">
                                <span className="text-label-sm text-text-secondary shrink-0">
                                  Chapter
                                </span>
                                <Input
                                  type="text"
                                  value={group.chapter}
                                  onChange={(event) =>
                                    renameChapterGroup(
                                      mod.id,
                                      group.startIndex,
                                      group.lessons.length,
                                      event.target.value,
                                    )
                                  }
                                  aria-label={`Chapter ${groupIndex + 1} title in ${mod.title}`}
                                  placeholder="Chapter title (leave blank to ungroup)"
                                  className="flex-1 min-w-[160px] bg-surface py-1 text-body-sm"
                                />
                                <span className="text-label-sm text-text-secondary tabular-nums shrink-0">
                                  {group.lessons.length}{" "}
                                  {group.lessons.length === 1
                                    ? "lesson"
                                    : "lessons"}
                                </span>
                              </div>
                            )}

                            {group.lessons.map((lesson, offset) => {
                              const lessonIndex = group.startIndex + offset;
                              const rawDur = lesson.duration.trim();
                              const parsedDur = rawDur ? Number(rawDur) : NaN;
                              const isKnown =
                                Number.isFinite(parsedDur) && parsedDur > 0;
                              return (
                                <div
                                  key={lesson.id}
                                  className="flex flex-col gap-1.5"
                                >
                                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                                    <Input
                                      type="text"
                                      value={lesson.title}
                                      onChange={(event) =>
                                        updateLesson(mod.id, lesson.id, {
                                          title: event.target.value,
                                        })
                                      }
                                      aria-label={`Lesson ${lessonIndex + 1} title in ${mod.title}`}
                                      placeholder="Lesson title"
                                      className="sm:col-span-5 bg-surface py-1.5 text-body-sm"
                                    />
                                    <Input
                                      type="number"
                                      min={1}
                                      value={lesson.duration}
                                      onChange={(event) =>
                                        updateLesson(mod.id, lesson.id, {
                                          duration: event.target.value,
                                        })
                                      }
                                      aria-label={`Lesson ${lessonIndex + 1} duration in minutes (optional)`}
                                      placeholder="Unknown"
                                      className="sm:col-span-2 bg-surface py-1.5 text-body-sm tabular-nums"
                                    />
                                    <Select
                                      value={lesson.type}
                                      onChange={(event) =>
                                        updateLesson(mod.id, lesson.id, {
                                          type: event.target
                                            .value as LessonType,
                                        })
                                      }
                                      aria-label={`Lesson ${lessonIndex + 1} type`}
                                      className="sm:col-span-2 py-1.5 text-body-sm"
                                    >
                                      <option value="Video">Video</option>
                                      <option value="Exercise">Exercise</option>
                                      <option value="Project">Project</option>
                                      <option value="Reading">Reading</option>
                                    </Select>
                                    <div className="sm:col-span-3 flex items-center justify-between sm:justify-end gap-1">
                                      {!isKnown && (
                                        <span className="text-label-sm text-text-secondary mr-1">
                                          Unknown
                                        </span>
                                      )}
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon-sm"
                                        disabled={lessonIndex === 0}
                                        onClick={() =>
                                          reorderLesson(mod.id, lessonIndex, -1)
                                        }
                                        aria-label={`Move ${lesson.title || "lesson"} up`}
                                      >
                                        <ArrowUp
                                          className="w-3.5 h-3.5 stroke-[1.75]"
                                          aria-hidden="true"
                                        />
                                      </Button>
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon-sm"
                                        disabled={
                                          lessonIndex === mod.lessons.length - 1
                                        }
                                        onClick={() =>
                                          reorderLesson(mod.id, lessonIndex, 1)
                                        }
                                        aria-label={`Move ${lesson.title || "lesson"} down`}
                                      >
                                        <ArrowDown
                                          className="w-3.5 h-3.5 stroke-[1.75]"
                                          aria-hidden="true"
                                        />
                                      </Button>
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon-sm"
                                        onClick={() =>
                                          removeLesson(mod.id, lesson.id)
                                        }
                                        aria-label={`Remove ${lesson.title || "lesson"}`}
                                      >
                                        <Trash2
                                          className="w-3.5 h-3.5 stroke-[1.75]"
                                          aria-hidden="true"
                                        />
                                      </Button>
                                    </div>
                                  </div>
                                  {hasChapters && (
                                    <div className="flex items-center gap-2 pl-1">
                                      <span className="text-label-sm text-text-secondary shrink-0">
                                        Chapter:
                                      </span>
                                      <Input
                                        type="text"
                                        value={lesson.chapter ?? ""}
                                        onChange={(event) =>
                                          updateLesson(mod.id, lesson.id, {
                                            chapter:
                                              event.target.value || undefined,
                                          })
                                        }
                                        aria-label={`Lesson ${lessonIndex + 1} chapter in ${mod.title}`}
                                        placeholder="Unassigned"
                                        className="max-w-xs bg-surface py-1 text-label-sm"
                                      />
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        ));
                      })()
                    )}

                    <div className="pt-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => addLesson(mod.id)}
                      >
                        <Plus className="w-3.5 h-3.5 stroke-[1.75]" aria-hidden="true" />
                        <span>Add Lesson</span>
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Step 4 — Confirm Import */}
      {hasParsed && (
        <div className="bg-surface border border-border rounded-md p-6 flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="subtle" className="text-on-surface">
              Step 4
            </Badge>
            <h3 className="font-title text-title-md text-on-surface">
              Confirm Import
            </h3>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="rounded border border-border p-3 flex flex-col gap-0.5">
              <span className="text-label-sm text-text-secondary">Modules</span>
              <span className="font-headline text-headline-md text-on-surface tabular-nums">
                {summary.moduleCount}
              </span>
            </div>
            <div className="rounded border border-border p-3 flex flex-col gap-0.5">
              <span className="text-label-sm text-text-secondary">Lessons</span>
              <span className="font-headline text-headline-md text-on-surface tabular-nums">
                {summary.lessonCount}
              </span>
            </div>
            <div className="rounded border border-border p-3 flex flex-col gap-0.5">
              <span className="text-label-sm text-text-secondary">
                Known Durations
              </span>
              <span className="font-headline text-headline-md text-on-surface tabular-nums">
                {summary.knownDurationCount}
              </span>
              <span className="text-label-sm text-text-secondary tabular-nums">
                {summary.totalKnownMinutes > 0
                  ? formatDurationLabel(summary.totalKnownMinutes)
                  : "0 min"}
              </span>
            </div>
            <div className="rounded border border-border p-3 flex flex-col gap-0.5">
              <span className="text-label-sm text-text-secondary">
                Unknown Durations
              </span>
              <span className="font-headline text-headline-md text-on-surface tabular-nums">
                {summary.unknownDurationCount}
              </span>
              <span className="text-label-sm text-text-secondary">
                Kept unestimated
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-border">
            <span className="text-body-sm text-text-secondary">
              All imported lessons start as incomplete. Nothing is saved until
              you confirm below.
            </span>
            <div className="flex items-center gap-2.5">
              <Link
                href="/courses"
                className={buttonVariants({ variant: "outline" })}
              >
                Cancel
              </Link>
              <Button
                type="button"
                variant="default"
                disabled={
                  Boolean(duplicateMatch) ||
                  isSubmitting ||
                  summary.moduleCount === 0 ||
                  summary.lessonCount === 0
                }
                onClick={handleConfirmImport}
              >
                {isSubmitting ? "Importing..." : "Confirm & Import Course"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
