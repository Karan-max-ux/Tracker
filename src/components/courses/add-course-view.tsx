"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Download,
  FileText,
  FileUp,
  Info,
  Link2,
  Loader2,
  PenLine,
  RefreshCw,
  Upload,
} from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import {
  SUPPORTED_UPLOAD_FORMATS,
} from "@/data/mock/import-course";
import { useCourses } from "@/hooks/use-courses";
import { useIntegrations } from "@/hooks/use-integrations";
import { useYouTubeApiStatus } from "@/hooks/use-youtube-status";
import { getIntegrationDefinition } from "@/lib/integrations/registry";
import {
  detectCoursePlatformUrl,
  findDuplicateCourse,
} from "@/lib/integrations/url-detector";
import { cn } from "@/lib/utils";
import type { CoursePlatform } from "@/types";
import type { CreateCourseInput } from "@/types/course";
import type {
  ImportedCourseMetadata,
  UrlDetectionResult,
} from "@/types/integration";
import { ManualCourseForm } from "./manual-course-form";
import { SyllabusImportView } from "./syllabus-import-view";
import { YouTubePlaylistPreview } from "./youtube-playlist-preview";

type CreationMode = "url" | "upload" | "syllabus" | "manual";

interface ManualHandoff {
  version: number;
  courseUrl: string;
  platform: CoursePlatform;
  suggestedTitle?: string;
}

interface PlaylistImportError {
  code: string;
  message: string;
  retryable: boolean;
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
  const router = useRouter();
  const { courses, createCourse } = useCourses();
  const { preferences } = useIntegrations();
  const youtubeStatus = useYouTubeApiStatus();

  const [mode, setMode] = useState<CreationMode>(initialMode ?? "manual");
  const [urlValue, setUrlValue] = useState("");
  const [selectedPlatform, setSelectedPlatform] = useState<CoursePlatform>(
    initialPlatform ?? preferences.preferredImportPlatform,
  );
  const [manualCheckResult, setManualCheckResult] =
    useState<UrlDetectionResult | null>(null);
  const [handoff, setHandoff] = useState<ManualHandoff | null>(
    initialPlatform
      ? { version: 1, courseUrl: "", platform: initialPlatform }
      : null,
  );
  const [syllabusHandoff, setSyllabusHandoff] = useState<ManualHandoff | null>(
    initialPlatform
      ? { version: 1, courseUrl: "", platform: initialPlatform }
      : null,
  );

  // YouTube playlist import state
  const [isImporting, setIsImporting] = useState(false);
  const [importError, setImportError] = useState<PlaylistImportError | null>(
    null,
  );
  const [importedMetadata, setImportedMetadata] =
    useState<ImportedCourseMetadata | null>(null);
  const [isConfirmingImport, setIsConfirmingImport] = useState(false);
  const importRequestRef = useRef<AbortController | null>(null);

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

  const isYouTubePlaylist = Boolean(
    detection &&
      detection.valid &&
      detection.provider === "youtube" &&
      detection.resourceKind === "youtube-playlist",
  );

  function resetImportState() {
    importRequestRef.current?.abort();
    importRequestRef.current = null;
    setIsImporting(false);
    setImportError(null);
    setImportedMetadata(null);
    setIsConfirmingImport(false);
  }

  function handleValidateUrl() {
    const result = detectCoursePlatformUrl(urlValue);
    setManualCheckResult(result);
    if (result.valid) {
      setSelectedPlatform(result.coursePlatform);
    }
  }

  function handleUrlChange(nextValue: string) {
    setUrlValue(nextValue);
    resetImportState();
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

    resetImportState();
    setHandoff((prev) => ({
      version: (prev?.version ?? 0) + 1,
      courseUrl:
        checked.provider === "apna-college"
          ? checked.rawUrl
          : checked.canonicalUrl,
      platform: checked.coursePlatform,
      suggestedTitle: checked.suggestedTitle,
    }));
    setMode("manual");
  }

  function handleContinueToSyllabus() {
    const checked = detection ?? detectCoursePlatformUrl(urlValue);
    setManualCheckResult(checked);
    if (!checked.valid) return;

    const existingDuplicate = findDuplicateCourse(checked, courses);
    if (existingDuplicate) return;

    resetImportState();
    setSyllabusHandoff((prev) => ({
      version: (prev?.version ?? 0) + 1,
      courseUrl:
        checked.provider === "apna-college"
          ? checked.rawUrl
          : checked.canonicalUrl,
      platform: checked.coursePlatform,
      suggestedTitle: checked.suggestedTitle,
    }));
    setMode("syllabus");
  }

  async function handleImportPlaylist() {
    if (isImporting) return;

    const checked = detection ?? detectCoursePlatformUrl(urlValue);
    setManualCheckResult(checked);
    if (!checked.valid) return;

    const existingDuplicate = findDuplicateCourse(checked, courses);
    if (existingDuplicate) return;

    importRequestRef.current?.abort();
    const controller = new AbortController();
    importRequestRef.current = controller;

    setIsImporting(true);
    setImportError(null);
    setImportedMetadata(null);

    try {
      const response = await fetch("/api/integrations/youtube/playlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: checked.canonicalUrl }),
        signal: controller.signal,
      });

      const payload = (await response.json()) as
        | { ok: true; metadata: ImportedCourseMetadata }
        | { ok: false; code?: string; error?: string; retryable?: boolean };

      if (!response.ok || !payload.ok) {
        const failure = payload as {
          code?: string;
          error?: string;
          retryable?: boolean;
        };
        if (response.status === 401) {
          setImportError({
            code: "UNAUTHORIZED",
            message:
              "Your session expired. Please sign in again to import a YouTube playlist.",
            retryable: false,
          });
          return;
        }
        if (response.status === 429) {
          const retryAfter = response.headers.get("Retry-After");
          setImportError({
            code: failure.code ?? "RATE_LIMITED",
            message: retryAfter
              ? `Too many import requests. Please wait ${retryAfter} seconds and try again.`
              : failure.error ??
                "Too many import requests. Please wait a moment and try again.",
            retryable: true,
          });
          return;
        }
        setImportError({
          code: failure.code ?? "UPSTREAM_ERROR",
          message:
            failure.error ??
            "Unable to retrieve playlist metadata from YouTube.",
          retryable: Boolean(failure.retryable),
        });
        return;
      }

      setImportedMetadata(payload.metadata);
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return;
      }
      setImportError({
        code: "NETWORK_ERROR",
        message:
          "Network error while contacting the YouTube import endpoint. Please retry or continue in Manual Entry.",
        retryable: true,
      });
    } finally {
      if (importRequestRef.current === controller) {
        importRequestRef.current = null;
        setIsImporting(false);
      }
    }
  }

  async function handleConfirmImportedCourse(input: CreateCourseInput) {
    if (isConfirmingImport) return;
    const checked = detection ?? detectCoursePlatformUrl(input.courseUrl ?? "");
    if (checked.valid && findDuplicateCourse(checked, courses)) {
      return;
    }
    setIsConfirmingImport(true);
    setImportError(null);
    try {
      const created = await createCourse(input);
      router.push(`/courses/${created.id}`);
    } catch (error) {
      setImportError({
        code: "COURSE_CREATE_FAILED",
        message:
          error instanceof Error
            ? error.message
            : "Unable to save imported course. Please try again.",
        retryable: true,
      });
      setIsConfirmingImport(false);
    }
  }

  const effectivePlatformLabel =
    detection && detection.valid ? detection.coursePlatform : selectedPlatform;

  const youtubeStatusLabel =
    youtubeStatus.status === "loading"
      ? "Checking YouTube API status…"
      : youtubeStatus.status === "configured"
        ? youtubeStatus.maxItems
          ? `YouTube API configured (up to ${youtubeStatus.maxItems} videos)`
          : "YouTube API configured"
        : youtubeStatus.status === "error"
          ? "YouTube API status unavailable"
          : "YouTube API not configured · Manual entry";

  const youtubePlaylistBadgeLabel =
    youtubeStatus.status === "loading"
      ? "Checking status…"
      : youtubeStatus.status === "configured"
        ? "Playlist import ready"
        : youtubeStatus.status === "error"
          ? "Status unavailable"
          : "Not configured";

  return (
    <div className="max-w-[960px] w-full mx-auto flex flex-col gap-6">
      <PageHeader
        title="Add a New Course"
        description="Import a public YouTube playlist when configured, detect any course URL locally, or create a course directly in Manual Entry."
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

      {/* Mode 1: Import from URL */}
      {mode === "url" && (
        <section className="flex flex-col gap-5">
          <div className="bg-surface border border-border rounded-md p-6 flex flex-col gap-5">
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-title text-title-md text-on-surface">
                  Import Course from URL
                </h3>
                <div className="flex flex-wrap items-center gap-2">
                  {(effectivePlatformLabel === "YouTube" || isYouTubePlaylist) && (
                    <Badge
                      variant={
                        youtubeStatus.status === "configured"
                          ? "default"
                          : youtubeStatus.status === "error" ||
                              youtubeStatus.status === "loading"
                            ? "outline"
                            : "subtle"
                      }
                    >
                      {youtubeStatusLabel}
                    </Badge>
                  )}
                  <Link
                    href="/settings/integrations"
                    className="text-label-sm text-text-secondary hover:text-on-surface underline underline-offset-2"
                  >
                    Integration capabilities
                  </Link>
                </div>
              </div>
              <p className="text-body-sm text-text-secondary">
                Paste a public YouTube playlist URL to import its videos when
                YouTube Data API v3 is configured, or paste any HTTP/HTTPS
                course link to validate, check for duplicates, and prefill
                Manual Entry.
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
              <label className="md:col-span-12 lg:col-span-6 flex flex-col gap-1.5 min-w-0">
                <span className="text-label-md text-on-surface">
                  Course URL
                </span>
                <Input
                  type="url"
                  value={urlValue}
                  onChange={(event) => handleUrlChange(event.target.value)}
                  placeholder="https://www.youtube.com/playlist?list=..."
                  aria-invalid={Boolean(detection && !detection.valid)}
                  className="bg-surface py-2 text-body-md w-full"
                />
              </label>

              <label className="md:col-span-6 lg:col-span-3 flex flex-col gap-1.5 min-w-0">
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
                  <option value="Apna College">Apna College</option>
                  <option value="Udemy">Udemy</option>
                  <option value="Coursera">Coursera</option>
                  <option value="Other">Other</option>
                </Select>
              </label>

              <div className="md:col-span-6 lg:col-span-3 min-w-0">
                {isYouTubePlaylist ? (
                  <Button
                    type="button"
                    variant="default"
                    disabled={Boolean(duplicateMatch) || isImporting}
                    onClick={handleImportPlaylist}
                    className="w-full whitespace-nowrap"
                  >
                    {isImporting ? (
                      <>
                        <Loader2
                          className="w-3.5 h-3.5 animate-spin stroke-[1.75]"
                          aria-hidden="true"
                        />
                        <span>Importing</span>
                      </>
                    ) : (
                      <>
                        <Download
                          className="w-3.5 h-3.5 stroke-[1.75]"
                          aria-hidden="true"
                        />
                        <span>Import Playlist</span>
                      </>
                    )}
                  </Button>
                ) : (
                  <Button type="submit" variant="default" className="w-full">
                    Detect URL
                  </Button>
                )}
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

            {/* Loading State */}
            {isImporting && (
              <div
                role="status"
                aria-live="polite"
                className="rounded-md border border-border bg-surface-subtle/50 p-5 flex items-center gap-3"
              >
                <Loader2
                  className="w-4 h-4 text-on-surface animate-spin stroke-[1.75] shrink-0"
                  aria-hidden="true"
                />
                <span className="text-body-sm text-on-surface">
                  Retrieving playlist metadata and video durations from YouTube...
                </span>
              </div>
            )}

            {/* API Not Configured / Import Error State */}
            {!isImporting && importError && (
              <div
                role="alert"
                className="rounded-md border border-primary bg-surface-subtle/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle
                    className="w-4 h-4 text-on-surface mt-0.5 shrink-0 stroke-[1.75]"
                    aria-hidden="true"
                  />
                  <div className="flex flex-col gap-0.5">
                    <span className="text-label-md text-on-surface">
                      {importError.code === "API_NOT_CONFIGURED"
                        ? "Automatic playlist metadata retrieval is unavailable"
                        : "Could not import YouTube playlist"}
                    </span>
                    <span className="text-body-sm text-text-secondary">
                      {importError.message}{" "}
                      {importError.code === "API_NOT_CONFIGURED" &&
                        "You can continue in Manual Entry with this YouTube playlist URL prefilled."}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
                  {importError.retryable && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleImportPlaylist}
                    >
                      <RefreshCw
                        className="w-3.5 h-3.5 stroke-[1.75]"
                        aria-hidden="true"
                      />
                      <span>Retry</span>
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="default"
                    size="sm"
                    disabled={Boolean(duplicateMatch)}
                    onClick={handleContinueToManual}
                  >
                    Use Manual Entry
                  </Button>
                </div>
              </div>
            )}

            {/* Valid Detection Result & Capability Summary */}
            {!importedMetadata &&
              detection &&
              detection.valid &&
              detectedProviderDef && (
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
                              isYouTubePlaylist
                                ? youtubeStatus.status === "configured"
                                  ? "default"
                                  : youtubeStatus.status === "error" ||
                                      youtubeStatus.status === "loading"
                                    ? "outline"
                                    : "subtle"
                                : detectedProviderDef.defaultStatus ===
                                    "requires-backend"
                                  ? "outline"
                                  : "subtle"
                            }
                          >
                            {isYouTubePlaylist
                              ? youtubePlaylistBadgeLabel
                              : detectedProviderDef.statusLabel}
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
                    detection.courseSlug ||
                    detection.externalUnitId ||
                    detection.suggestedTitle) && (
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
                      {detection.externalUnitId && (
                        <div className="flex flex-col gap-0.5">
                          <dt className="text-label-sm text-text-secondary">
                            Unit ID (preserved in deep link)
                          </dt>
                          <dd className="font-mono text-mono-sm text-on-surface break-all">
                            {detection.externalUnitId}
                          </dd>
                        </div>
                      )}
                      {detection.suggestedTitle && (
                        <div className="flex flex-col gap-0.5">
                          <dt className="text-label-sm text-text-secondary">
                            Suggested Title
                          </dt>
                          <dd className="text-body-sm text-on-surface font-medium">
                            {detection.suggestedTitle}
                          </dd>
                        </div>
                      )}
                    </dl>
                  )}

                  {/* Normalization Warnings */}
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

                  {/* Platform Guidance */}
                  {preferences.showManualFallbackTips && (
                    <div className="rounded bg-surface-subtle/60 border border-border p-3.5 flex items-start gap-2.5">
                      <Info
                        className="w-4 h-4 text-on-surface mt-0.5 shrink-0 stroke-[1.75]"
                        aria-hidden="true"
                      />
                      <div className="flex flex-col gap-1 text-body-sm text-text-secondary">
                        <span className="text-label-sm text-on-surface">
                          {isYouTubePlaylist
                            ? "Public playlist metadata import uses YouTube Data API v3"
                            : detection.provider === "apna-college"
                              ? "Apna College uses manual curriculum entry"
                              : detection.provider === "youtube"
                                ? "Playlist import requires a youtube.com/playlist?list=... URL"
                                : detection.provider === "udemy" ||
                                    detection.provider === "coursera"
                                  ? `${detectedProviderDef.name} requires manual syllabus entry`
                                  : "Automatic metadata extraction is not available for arbitrary websites"}
                        </span>
                        <span>
                          {isYouTubePlaylist
                            ? youtubeStatus.status === "configured"
                              ? `YouTube Data API v3 is configured on the server${youtubeStatus.maxItems ? ` (up to ${youtubeStatus.maxItems} videos per import)` : ""}. Click Import Playlist to retrieve available video titles and durations into one editable module. Watch completion is always tracked manually.`
                              : youtubeStatus.status === "loading"
                                ? "Checking whether YouTube Data API v3 is configured on the server. You can still click Import Playlist or continue directly in Manual Entry. Watch completion is always tracked manually."
                                : youtubeStatus.status === "error"
                                  ? "Could not verify YouTube Data API v3 configuration right now. You can retry Import Playlist or continue directly in Manual Entry. Watch completion is always tracked manually."
                                  : "YOUTUBE_API_KEY is not currently configured on the server. Continue in Manual Entry with this normalized URL prefilled, or configure YOUTUBE_API_KEY to enable automatic playlist metadata import."
                            : detection.provider === "apna-college"
                              ? "Automatic batch import, video durations, and progress synchronization are not available. CourseTrack never requests or stores Apna College passwords or session tokens. Continue to Manual Entry to prefill your course URL and build modules manually."
                              : detection.provider === "youtube"
                                ? "Single video links can be added through Manual Entry with this normalized URL prefilled."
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
                    <div className="flex items-center gap-2">
                      {(isYouTubePlaylist ||
                        detection.provider === "apna-college") && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={Boolean(duplicateMatch)}
                          onClick={
                            isYouTubePlaylist
                              ? handleContinueToManual
                              : handleContinueToSyllabus
                          }
                        >
                          <span>
                            {isYouTubePlaylist
                              ? "Manual Entry"
                              : "Paste Syllabus"}
                          </span>
                        </Button>
                      )}
                      {isYouTubePlaylist ? (
                        <Button
                          type="button"
                          variant="default"
                          size="sm"
                          disabled={Boolean(duplicateMatch) || isImporting}
                          onClick={handleImportPlaylist}
                        >
                          <Download
                            className="w-3.5 h-3.5 stroke-[1.75]"
                            aria-hidden="true"
                          />
                          <span>Import Playlist</span>
                        </Button>
                      ) : (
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
                      )}
                    </div>
                  </div>
                </div>
              )}
          </div>

          {/* Editable Import Preview (never creates course before confirmation) */}
          {importedMetadata && (
            <YouTubePlaylistPreview
              key={importedMetadata.fetchedAt}
              metadata={importedMetadata}
              duplicateMatch={duplicateMatch}
              isSubmitting={isConfirmingImport}
              onConfirmCreate={handleConfirmImportedCourse}
              onCancel={resetImportState}
              onUseManualEntry={handleContinueToManual}
            />
          )}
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

      {/* Mode 3: Paste Syllabus (Deterministic local parser — kept mounted to preserve edits) */}
      <div className={mode === "syllabus" ? undefined : "hidden"}>
        <SyllabusImportView handoff={syllabusHandoff} />
      </div>

      {/* Mode 4: Manual Entry (Kept mounted so switching tabs preserves form state) */}
      <div className={mode === "manual" ? undefined : "hidden"}>
        <ManualCourseForm handoff={handoff} />
      </div>
    </div>
  );
}
