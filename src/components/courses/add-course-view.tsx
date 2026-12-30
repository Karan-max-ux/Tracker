"use client";

import { useState } from "react";
import {
  FileText,
  FileUp,
  Link2,
  PenLine,
  Upload,
} from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  DEFAULT_IMPORT_URL,
  IMPORT_STATE_CHIPS,
  MOCK_IMPORT_PREVIEW,
  MOCK_UPLOADED_FILE,
  SAMPLE_SYLLABUS_TEXT,
  SUPPORTED_UPLOAD_FORMATS,
  type ImportPreviewState,
} from "@/data/mock/import-course";
import { cn } from "@/lib/utils";
import { ImportPreviewCard } from "./import-preview-card";
import {
  FailedImportState,
  InvalidUrlState,
  LoadingImportState,
  PartialImportState,
} from "./import-state-cards";
import { ManualCourseForm } from "./manual-course-form";

type CreationMode = "url" | "upload" | "syllabus" | "manual";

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

export function AddCourseView() {
  const [mode, setMode] = useState<CreationMode>("url");
  const [urlValue, setUrlValue] = useState(DEFAULT_IMPORT_URL);
  const [platform, setPlatform] = useState("YouTube");
  const [previewState, setPreviewState] =
    useState<ImportPreviewState>("success");
  const [syllabusText, setSyllabusText] = useState(SAMPLE_SYLLABUS_TEXT);

  return (
    <div className="max-w-[960px] w-full mx-auto flex flex-col gap-6">
      <PageHeader
        title="Add a New Course"
        description="Import a course from a supported link, file, syllabus outline, or create one manually."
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

      {/* Mode 1: Import from URL (Exact Stitch Layout) */}
      {mode === "url" && (
        <section className="flex flex-col gap-6">
          <div className="bg-surface border border-border rounded-md p-6 flex flex-col gap-5">
            <div className="flex flex-col gap-1">
              <h3 className="font-title text-title-md text-on-surface">
                Import Course URL
              </h3>
              <p className="text-body-sm text-text-secondary">
                Available modules, lessons, and video durations will be
                extracted automatically where supported. Platforms without
                extraction fall back to manual entry.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
              <label className="md:col-span-7 flex flex-col gap-1.5">
                <span className="text-label-md text-on-surface">
                  Course URL
                </span>
                <Input
                  type="url"
                  value={urlValue}
                  onChange={(event) => setUrlValue(event.target.value)}
                  placeholder="Paste your course URL here"
                  className="bg-surface py-2 text-body-md"
                />
              </label>

              <label className="md:col-span-3 flex flex-col gap-1.5">
                <span className="text-label-md text-on-surface">Platform</span>
                <Select
                  value={platform}
                  onChange={(event) => setPlatform(event.target.value)}
                  className="w-full"
                >
                  <option value="YouTube">YouTube</option>
                  <option value="Udemy">Udemy</option>
                  <option value="Coursera">Coursera</option>
                  <option value="Other">Other</option>
                </Select>
              </label>

              <div className="md:col-span-2">
                <Button
                  type="button"
                  onClick={() => setPreviewState("success")}
                  className="w-full"
                >
                  Import Course
                </Button>
              </div>
            </div>

            {/* Interactive State Preview Switcher */}
            <div className="pt-4 border-t border-border flex flex-wrap items-center gap-2">
              <span className="text-label-sm text-text-secondary mr-1">
                Preview import state:
              </span>
              {IMPORT_STATE_CHIPS.map((chip) => {
                const active = previewState === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setPreviewState(chip.id)}
                    aria-pressed={active}
                    className={cn(
                      "px-2.5 py-1 rounded-sm text-label-sm transition-colors duration-[120ms] ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer",
                      active
                        ? "bg-primary text-on-primary"
                        : "bg-surface-subtle border border-border text-secondary hover:text-on-surface",
                    )}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>
          </div>

          {previewState === "success" && (
            <ImportPreviewCard data={MOCK_IMPORT_PREVIEW} />
          )}
          {previewState === "partial" && <PartialImportState />}
          {previewState === "loading" && <LoadingImportState />}
          {previewState === "invalid" && <InvalidUrlState />}
          {previewState === "failed" && (
            <FailedImportState onUseManualEntry={() => setMode("manual")} />
          )}
        </section>
      )}

      {/* Mode 2: Upload Course Materials (UI Only) */}
      {mode === "upload" && (
        <section className="flex flex-col gap-6">
          <div className="bg-surface border border-border rounded-md p-6 flex flex-col gap-5">
            <div className="flex flex-col gap-1">
              <h3 className="font-title text-title-md text-on-surface">
                Upload Course Material
              </h3>
              <p className="text-body-sm text-text-secondary">
                Upload a syllabus, outline, or course export file to preview
                structured modules and lessons. File parsing is not active in
                Phase 2.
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
                  Drop your course file here, or browse
                </p>
                <p className="text-body-sm text-text-secondary">
                  Maximum file size 25 MB · Visual mockup only
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
                {SUPPORTED_UPLOAD_FORMATS.map((fmt) => (
                  <Badge key={fmt} variant="outline">
                    {fmt}
                  </Badge>
                ))}
              </div>
              <Button variant="outline" size="sm" className="mt-2">
                Select File
              </Button>
            </div>

            {/* Static mock file entry */}
            <div className="p-3.5 rounded bg-surface-subtle border border-border flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-8 h-8 rounded bg-surface border border-border flex items-center justify-center shrink-0">
                  <FileText
                    className="w-4 h-4 text-on-surface stroke-[1.75]"
                    aria-hidden="true"
                  />
                </div>
                <div className="flex flex-col min-w-0">
                  <span className="text-label-md text-on-surface truncate">
                    {MOCK_UPLOADED_FILE.name}
                  </span>
                  <span className="text-body-sm text-text-secondary tabular-nums">
                    {MOCK_UPLOADED_FILE.format} · {MOCK_UPLOADED_FILE.sizeLabel}{" "}
                    · Sample preview file
                  </span>
                </div>
              </div>
              <Badge variant="subtle" className="self-start sm:self-center">
                Mock attached
              </Badge>
            </div>
          </div>

          <ImportPreviewCard
            data={MOCK_IMPORT_PREVIEW}
            sourceLabel={`File: ${MOCK_UPLOADED_FILE.format}`}
          />
        </section>
      )}

      {/* Mode 3: Paste Syllabus / Course Outline (UI Only) */}
      {mode === "syllabus" && (
        <section className="flex flex-col gap-6">
          <div className="bg-surface border border-border rounded-md p-6 flex flex-col gap-5">
            <div className="flex flex-col gap-1">
              <h3 className="font-title text-title-md text-on-surface">
                Paste Syllabus or Course Outline
              </h3>
              <p className="text-body-sm text-text-secondary">
                Paste module headings, lesson titles, and optional durations to
                preview how CourseTrack structures your curriculum. Automatic
                text extraction is not active in Phase 2.
              </p>
            </div>

            <label className="flex flex-col gap-1.5">
              <span className="text-label-md text-on-surface">
                Course syllabus / outline
              </span>
              <Textarea
                rows={8}
                value={syllabusText}
                onChange={(event) => setSyllabusText(event.target.value)}
                placeholder="Paste modules and lessons here..."
                className="font-mono text-mono-sm leading-relaxed"
              />
            </label>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border">
              <span className="text-label-sm text-text-secondary">
                Showing static sample preview below.
              </span>
              <Button type="button" variant="default">
                Preview Outline
              </Button>
            </div>
          </div>

          <ImportPreviewCard
            data={MOCK_IMPORT_PREVIEW}
            sourceLabel="Pasted syllabus"
          />
        </section>
      )}

      {/* Mode 4: Manual Entry (Exact Stitch Form) */}
      {mode === "manual" && <ManualCourseForm />}
    </div>
  );
}
