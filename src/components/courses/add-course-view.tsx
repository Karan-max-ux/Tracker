"use client";

import { useState } from "react";
import {
  FileText,
  FileUp,
  Info,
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
  SAMPLE_SYLLABUS_TEXT,
  SUPPORTED_UPLOAD_FORMATS,
} from "@/data/mock/import-course";
import { cn } from "@/lib/utils";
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

export function AddCourseView() {
  const [mode, setMode] = useState<CreationMode>("manual");
  const [urlValue, setUrlValue] = useState(DEFAULT_IMPORT_URL);
  const [platform, setPlatform] = useState("YouTube");
  const [syllabusText, setSyllabusText] = useState(SAMPLE_SYLLABUS_TEXT);

  return (
    <div className="max-w-[960px] w-full mx-auto flex flex-col gap-6">
      <PageHeader
        title="Add a New Course"
        description="Create a course manually with modules and lessons. Automated import options are reserved for a later milestone."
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

      {/* Mode 1: Import from URL (Planned future service) */}
      {mode === "url" && (
        <section className="flex flex-col gap-6">
          <div className="bg-surface border border-border rounded-md p-6 flex flex-col gap-5">
            <div className="flex flex-col gap-1">
              <h3 className="font-title text-title-md text-on-surface">
                Import Course URL
              </h3>
              <p className="text-body-sm text-text-secondary">
                Automatic extraction from YouTube, Udemy, and Coursera requires
                a backend service and is not enabled yet.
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
                <Button type="button" disabled className="w-full">
                  Import Course
                </Button>
              </div>
            </div>
          </div>

          <NotImplementedNotice
            title="Automatic URL extraction is not implemented yet"
            description="To add a course today with full progress tracking, switch to Manual Entry and paste your URL there."
            onSwitchToManual={() => setMode("manual")}
          />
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
                AI syllabus extraction is planned for a future backend phase.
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

      {/* Mode 4: Manual Entry (Fully Functional) */}
      {mode === "manual" && <ManualCourseForm />}
    </div>
  );
}
