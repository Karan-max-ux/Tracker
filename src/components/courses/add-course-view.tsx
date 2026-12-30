"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileText,
  FileUp,
  Info,
  Link2,
  PenLine,
  Upload,
} from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  SAMPLE_SYLLABUS_TEXT,
  SUPPORTED_UPLOAD_FORMATS,
} from "@/data/mock/import-course";
import { useCourses } from "@/hooks/use-courses";
import { useIntegrations } from "@/hooks/use-integrations";
import { getIntegrationDefinition } from "@/lib/integrations/registry";
import {
  detectCoursePlatformUrl,
  findDuplicateCourse,
} from "@/lib/integrations/url-detector";
import { cn } from "@/lib/utils";
import type { CoursePlatform } from "@/types";
import type { UrlDetectionResult } from "@/types/integration";
import { ManualCourseForm } from "./manual-course-form";

type CreationMode = "url" | "upload" | "syllabus" | "manual";

interface ManualHandoff {
  version: number;
  courseUrl: string;
  platform: CoursePlatform;
}

const CREATION_TABS: Array<{
  id: CreationMode;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "url", label: "Import from URL", icon: Link2 },
  { id: "upload", label: "Upload File", icon: FileUp },
  { id: "syllabus", label: "Paste Syllabus", icon: FileText },
  { id: "manual", label: "Manual Entry", icon: PenLine },
];

function NotImplementedNotice({
  title,
  description,
  onSwitchToManual,
}: {
  title: string;
  description: string;
  onSwitchToManual: () => void;
}) {
  return (
    <div className="bg-surface border border-border rounded-md p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="flex items-start gap-3">
        <Info
          className="w-4 h-4 text-on-surface mt-0.5 shrink-0 stroke-[1.75]"
          aria-hidden="true"
        />
        <div className="flex flex-col gap-0.5">
          <h4 className="text-label-lg text-on-surface">{title}</h4>
          <p className="text-body-sm text-text-secondary">{description}</p>
        </div>
      </div>
      <Button
        type="button"
        variant="default"
        size="sm"
        onClick={onSwitchToManual}
        className="shrink-0 self-start sm:self-center"
      >
        Use Manual Entry
      </Button>
    </div>
  );
}

interface AddCourseViewProps {
  initialMode?: CreationMode;
  initialPlatform?: CoursePlatform;
}

export function AddCourseView({
  initialMode,
  initialPlatform,
}: AddCourseViewProps) {
  const { courses } = useCourses();
  const { preferences } = useIntegrations();

  const [mode, setMode] = useState<CreationMode>(initialMode ?? "manual");
  const [urlValue, setUrlValue] = useState("");
  const [selectedPlatform, setSelectedPlatform] = useState<CoursePlatform>(
    initialPlatform ?? preferences.preferredImportPlatform,
  );
  const [manualCheckResult, setManualCheckResult] =
    useState<UrlDetectionResult | null>(null);
  const [syllabusText, setSyllabusText] = useState(SAMPLE_SYLLABUS_TEXT);
  const [handoff, setHandoff] = useState<ManualHandoff | null>(
    initialPlatform
      ? { version: 1, courseUrl: "", platform: initialPlatform }
      : null,
  );

  // Pure client-safe detection (auto-detects while typing when preference is enabled)
  const detection: UrlDetectionResult | null = useMemo(() => {
    const trimmed = urlValue.trim();
    if (!trimmed) return null;
    if (preferences.autoDetectPlatformFromUrl) {
      return detectCoursePlatformUrl(trimmed);
    }
    return manualCheckResult;
  }, [urlValue, preferences.autoDetectPlatformFromUrl, manualCheckResult]);

  const detectedProviderDef = useMemo(() => {
    if (!detection || !detection.valid) return null;
    return getIntegrationDefinition(detection.provider);
  }, [detection]);

  const duplicateMatch = useMemo(() => {
    if (!detection || !detection.valid) return null;
    return findDuplicateCourse(detection, courses);
  }, [detection, courses]);

  function handleValidateUrl() {
    const result = detectCoursePlatformUrl(urlValue);
    setManualCheckResult(result);
    if (result.valid) {
      setSelectedPlatform(result.coursePlatform);
    }
  }

  function handleUrlChange(nextValue: string) {
    setUrlValue(nextValue);
    if (!preferences.autoDetectPlatformFromUrl) {
      setManualCheckResult(null);
      return;
    }
    const trimmed = nextValue.trim();
    if (trimmed) {
      const result = detectCoursePlatformUrl(trimmed);
      if (result.valid) {
        setSelectedPlatform(result.coursePlatform);
      }
    }
  }

  function handleContinueToManual() {
    const checked = detection ?? detectCoursePlatformUrl(urlValue);
    setManualCheckResult(checked);
    if (!checked.valid) return;

    const existingDuplicate = findDuplicateCourse(checked, courses);
    if (existingDuplicate) return;

    setHandoff((prev) => ({
      version: (prev?.version ?? 0) + 1,
      courseUrl: checked.canonicalUrl,
      platform: checked.coursePlatform,
    }));
    setMode("manual");
  }

  const effectivePlatformLabel =
    detection && detection.valid ? detection.coursePlatform : selectedPlatform;

  return (
    <div className="max-w-[960px] w-full mx-auto flex flex-col gap-6">
      <PageHeader
        title="Add a New Course"
        description="Detect a course URL locally to check capabilities and duplicates, or create a course directly in Manual Entry."
      />

      {/* Mode Tabs */}
      <div
        role="tablist"
        aria-label="Course creation mode"
        className="inline-flex flex-wrap self-start items-center p-1 rounded bg-surface-subtle border border-border gap-1"
      >
        {CREATION_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = mode === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setMode(tab.id)}
              className={cn(
                "inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-sm text-label-md transition-colors duration-[120ms] ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer",
                active
                  ? "bg-surface text-on-surface border border-border"
                  : "bg-transparent text-secondary hover:text-on-surface border border-transparent",
              )}
            >
              <Icon className="w-3.5 h-3.5 stroke-[1.75]" aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Mode 1: Import from URL (Local validation, platform detection & manual handoff) */}
      {mode === "url" && (
        <section className="flex flex-col gap-5">
          <div className="bg-surface border border-border rounded-md p-6 flex flex-col gap-5">
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-title text-title-md text-on-surface">
                  Validate &amp; Detect Course URL
                </h3>
                <Link
                  href="/settings/integrations"
                  className="text-label-sm text-text-secondary hover:text-on-surface underline underline-offset-2"
                >
                  Integration capabilities
                </Link>
              </div>
              <p className="text-body-sm text-text-secondary">
                Paste a YouTube, Udemy, Coursera, or external HTTP/HTTPS link to
                validate it, check for duplicates, and prefill Manual Entry. No
                external metadata is fetched in this local-first phase.
              </p>
            </div>

            <form
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                handleValidateUrl();
              }}
              className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end"
            >
              <label className="md:col-span-7 flex flex-col gap-1.5">
                <span className="text-label-md text-on-surface">
                  Course URL
                </span>
                <Input
                  type="url"
                  value={urlValue}
                  onChange={(event) => handleUrlChange(event.target.value)}
                  placeholder="https://www.youtube.com/playlist?list=..."
                  aria-invalid={Boolean(detection && !detection.valid)}
                  className="bg-surface py-2 text-body-md"
                />
              </label>

              <label className="md:col-span-3 flex flex-col gap-1.5">
                <span className="text-label-md text-on-surface">Platform</span>
                <Select
                  value={effectivePlatformLabel}
                  onChange={(event) =>
                    setSelectedPlatform(event.target.value as CoursePlatform)
                  }
                  disabled={Boolean(detection && detection.valid)}
                  className="w-full"
                >
                  <option value="YouTube">YouTube</option>
                  <option value="Udemy">Udemy</option>
                  <option value="Coursera">Coursera</option>
                  <option value="Other">Other</option>
                </Select>
              </label>

              <div className="md:col-span-2">
                <Button type="submit" variant="default" className="w-full">
                  Detect URL
                </Button>
              </div>
            </form>

            {/* Validation Error State */}
            {detection && !detection.valid && (
              <div
                role="alert"
                className="rounded-md border border-primary bg-surface-subtle/60 p-4 flex items-start gap-2.5"
              >
                <AlertCircle
                  className="w-4 h-4 text-on-surface mt-0.5 shrink-0 stroke-[1.75]"
                  aria-hidden="true"
                />
                <div className="flex flex-col gap-0.5">
                  <span className="text-label-md text-on-surface">
                    Invalid course URL
                  </span>
                  <span className="text-body-sm text-text-secondary">
                    {detection.message}
                  </span>
                </div>
              </div>
            )}

            {/* Duplicate Detection State */}
            {detection && detection.valid && duplicateMatch && (
              <div
                role="alert"
                className="rounded-md border border-primary bg-surface-subtle p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle
                    className="w-4 h-4 text-on-surface mt-0.5 shrink-0 stroke-[1.75]"
                    aria-hidden="true"
                  />
                  <div className="flex flex-col gap-0.5">
                    <span className="text-label-md text-on-surface">
                      This course URL is already in your workspace
                    </span>
                    <span className="text-body-sm text-text-secondary">
                      Matches{" "}
                      <span className="text-on-surface font-medium">
                        {duplicateMatch.courseTitle}
                      </span>{" "}
                      ({duplicateMatch.platform}). Duplicate creation through URL
                      import is blocked.
                    </span>
                  </div>
                </div>
                <Link
                  href={`/courses/${duplicateMatch.courseId}`}
                  className={buttonVariants({
                    variant: "default",
                    size: "sm",
                    className: "shrink-0 self-start sm:self-center",
                  })}
                >
                  Open Existing Course
                </Link>
              </div>
            )}

            {/* Valid Detection Result & Capability Summary */}
            {detection && detection.valid && detectedProviderDef && (
              <div className="rounded-md border border-border p-5 flex flex-col gap-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <CheckCircle2
                      className="w-4 h-4 text-on-surface mt-0.5 shrink-0 stroke-[1.75]"
                      aria-hidden="true"
                    />
                    <div className="flex flex-col gap-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-label-lg text-on-surface">
                          {detection.resourceLabel}
                        </span>
                        <Badge variant="subtle" className="text-on-surface">
                          {detection.coursePlatform}
                        </Badge>
                        <Badge
                          variant={
                            detectedProviderDef.defaultStatus ===
                            "requires-backend"
                              ? "outline"
                              : "subtle"
                          }
                        >
                          {detectedProviderDef.statusLabel}
                        </Badge>
                      </div>
                      <span className="font-mono text-mono-sm text-text-secondary break-all">
                        {detection.canonicalUrl}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Extracted Identifiers */}
                {(detection.youtubeVideoId ||
                  detection.youtubePlaylistId ||
                  detection.courseSlug) && (
                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-border text-body-sm">
                    {detection.youtubeVideoId && (
                      <div className="flex flex-col gap-0.5">
                        <dt className="text-label-sm text-text-secondary">
                          YouTube Video ID
                        </dt>
                        <dd className="font-mono text-mono-sm text-on-surface">
                          {detection.youtubeVideoId}
                        </dd>
                      </div>
                    )}
                    {detection.youtubePlaylistId && (
                      <div className="flex flex-col gap-0.5">
                        <dt className="text-label-sm text-text-secondary">
                          YouTube Playlist ID
                        </dt>
                        <dd className="font-mono text-mono-sm text-on-surface">
                          {detection.youtubePlaylistId}
                        </dd>
                      </div>
                    )}
                    {detection.courseSlug && (
                      <div className="flex flex-col gap-0.5">
                        <dt className="text-label-sm text-text-secondary">
                          Course Slug
                        </dt>
                        <dd className="font-mono text-mono-sm text-on-surface">
                          {detection.courseSlug}
                        </dd>
                      </div>
                    )}
                  </dl>
                )}

                {/* Normalization / URL Warnings */}
                {detection.warnings.length > 0 && (
                  <ul className="rounded bg-surface-subtle border border-border p-3 flex flex-col gap-1 text-body-sm text-text-secondary">
                    {detection.warnings.map((warning) => (
                      <li key={warning} className="flex items-start gap-2">
                        <Info
                          className="w-3.5 h-3.5 mt-0.5 shrink-0 stroke-[1.75]"
                          aria-hidden="true"
                        />
                        <span>{warning}</span>
                      </li>
                    ))}
                  </ul>
                )}

                {/* Honest Platform Explanation (No fake metadata previews) */}
                {preferences.showManualFallbackTips && (
                  <div className="rounded bg-surface-subtle/60 border border-border p-3.5 flex items-start gap-2.5">
                    <Info
                      className="w-4 h-4 text-on-surface mt-0.5 shrink-0 stroke-[1.75]"
                      aria-hidden="true"
                    />
                    <div className="flex flex-col gap-1 text-body-sm text-text-secondary">
                      <span className="text-label-sm text-on-surface">
                        {detection.provider === "youtube"
                          ? "Automatic YouTube metadata import requires Phase 6G.3 server API configuration"
                          : detection.provider === "udemy" ||
                              detection.provider === "coursera"
                            ? `${detectedProviderDef.name} requires manual syllabus entry`
                            : "Automatic metadata extraction is not available for arbitrary websites"}
                      </span>
                      <span>
                        {detection.provider === "youtube"
                          ? "No video titles, playlists, or durations are fetched in this phase. Continue to Manual Entry with this normalized URL prefilled, and track watch completion manually."
                          : detection.provider === "udemy" ||
                              detection.provider === "coursera"
                            ? `${detectedProviderDef.name} does not provide an open consumer API for course syllabi or progress sync. Continue to Manual Entry to add your modules and lessons.`
                            : "CourseTrack does not fetch arbitrary external pages. Continue to Manual Entry with this validated URL prefilled."}
                      </span>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-border">
                  <span className="text-label-sm text-text-secondary">
                    Preserves any fields already typed in Manual Entry.
                  </span>
                  <Button
                    type="button"
                    variant="default"
                    size="sm"
                    disabled={Boolean(duplicateMatch)}
                    onClick={handleContinueToManual}
                  >
                    <span>Continue in Manual Entry</span>
                    <ArrowRight
                      className="w-3.5 h-3.5 stroke-[1.75]"
                      aria-hidden="true"
                    />
                  </Button>
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Mode 2: Upload Course Materials (Planned future service) */}
      {mode === "upload" && (
        <section className="flex flex-col gap-6">
          <div className="bg-surface border border-border rounded-md p-6 flex flex-col gap-5">
            <div className="flex flex-col gap-1">
              <h3 className="font-title text-title-md text-on-surface">
                Upload Course Material
              </h3>
              <p className="text-body-sm text-text-secondary">
                Document parsing for PDF, DOCX, CSV, XLSX, and TXT files is
                planned for a future backend phase.
              </p>
            </div>

            <div className="rounded-md border border-dashed border-border-strong bg-surface-subtle/60 p-8 sm:p-10 flex flex-col items-center text-center gap-3">
              <div className="w-10 h-10 rounded-full bg-surface border border-border flex items-center justify-center">
                <Upload
                  className="w-5 h-5 text-on-surface stroke-[1.75]"
                  aria-hidden="true"
                />
              </div>
              <div className="flex flex-col gap-1">
                <p className="text-label-lg text-on-surface">
                  File upload parsing coming soon
                </p>
                <p className="text-body-sm text-text-secondary">
                  Supported formats planned for backend integration:
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
                {SUPPORTED_UPLOAD_FORMATS.map((fmt) => (
                  <Badge key={fmt} variant="outline">
                    {fmt}
                  </Badge>
                ))}
              </div>
            </div>
          </div>

          <NotImplementedNotice
            title="Document parsing is not implemented yet"
            description="Use Manual Entry to create your course and add modules and lessons directly."
            onSwitchToManual={() => setMode("manual")}
          />
        </section>
      )}

      {/* Mode 3: Paste Syllabus (Planned future service) */}
      {mode === "syllabus" && (
        <section className="flex flex-col gap-6">
          <div className="bg-surface border border-border rounded-md p-6 flex flex-col gap-5">
            <div className="flex flex-col gap-1">
              <h3 className="font-title text-title-md text-on-surface">
                Paste Syllabus or Course Outline
              </h3>
              <p className="text-body-sm text-text-secondary">
                Automated syllabus extraction is planned for a future backend
                phase.
              </p>
            </div>

            <label className="flex flex-col gap-1.5">
              <span className="text-label-md text-on-surface">
                Course syllabus / outline
              </span>
              <Textarea
                rows={7}
                value={syllabusText}
                onChange={(event) => setSyllabusText(event.target.value)}
                placeholder="Paste modules and lessons here..."
                className="font-mono text-mono-sm leading-relaxed"
              />
            </label>
          </div>

          <NotImplementedNotice
            title="Automatic outline parsing is not implemented yet"
            description="Use Manual Entry to add your course structure and save it to your workspace."
            onSwitchToManual={() => setMode("manual")}
          />
        </section>
      )}

      {/* Mode 4: Manual Entry (Kept mounted so switching tabs preserves form state) */}
      <div className={mode === "manual" ? undefined : "hidden"}>
        <ManualCourseForm handoff={handoff} />
      </div>
    </div>
  );
}
