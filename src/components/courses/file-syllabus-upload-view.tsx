"use client";

import { useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  FileText,
  Info,
  Loader2,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { SUPPORTED_UPLOAD_FORMATS } from "@/data/mock/import-course";
import {
  MAX_PDF_PAGES,
  MAX_UPLOAD_FILE_BYTES,
  extractSyllabusFromFile,
  formatFileSize,
  type FileExtractionSuccess,
} from "@/lib/integrations/syllabus-file-extractor";
import { MAX_SYLLABUS_CHARS } from "@/lib/integrations/syllabus-parser";
import { cn } from "@/lib/utils";

interface FileSyllabusUploadViewProps {
  onSendToParser: (payload: {
    text: string;
    fileName: string;
    suggestedTitle: string;
  }) => void;
  onSwitchToPaste: () => void;
  onSwitchToManual: () => void;
}

export function FileSyllabusUploadView({
  onSendToParser,
  onSwitchToPaste,
  onSwitchToManual,
}: FileSyllabusUploadViewProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [extracted, setExtracted] = useState<FileExtractionSuccess | null>(null);
  const [editedText, setEditedText] = useState("");

  async function processFile(file: File | null | undefined) {
    if (!file) return;
    setError(null);
    setIsExtracting(true);
    try {
      const result = await extractSyllabusFromFile(file);
      if (!result.ok) {
        setExtracted(null);
        setEditedText("");
        setError(result.error);
        return;
      }
      setExtracted(result);
      setEditedText(result.text);
    } finally {
      setIsExtracting(false);
      if (inputRef.current) {
        inputRef.current.value = "";
      }
    }
  }

  function handleReset() {
    setExtracted(null);
    setEditedText("");
    setError(null);
    if (inputRef.current) {
      inputRef.current.value = "";
    }
  }

  function handleDrop(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
    if (isExtracting) return;
    const file = event.dataTransfer.files?.[0];
    void processFile(file);
  }

  function handleContinue() {
    if (!editedText.trim() || !extracted) return;
    onSendToParser({
      text: editedText,
      fileName: extracted.fileName,
      suggestedTitle: extracted.suggestedTitle,
    });
  }

  const charCount = editedText.length;
  const exceedsParserLimit = charCount > MAX_SYLLABUS_CHARS;

  return (
    <section className="flex flex-col gap-6">
      <div className="bg-surface border border-border rounded-md p-6 flex flex-col gap-5">
        <div className="flex flex-col gap-1">
          <h3 className="font-title text-title-md text-on-surface">
            Extract Syllabus from File
          </h3>
          <p className="text-body-sm text-text-secondary">
            Choose a PDF, DOCX, CSV, or TXT syllabus file. Text is extracted in
            your browser, placed in an editable box, and sent to the existing
            syllabus parser and preview — nothing is saved until you confirm.
          </p>
        </div>

        <div className="flex items-start gap-2.5 rounded-md border border-border bg-surface-subtle/60 px-3.5 py-2.5 text-body-sm text-on-surface">
          <ShieldCheck
            className="w-4 h-4 shrink-0 mt-0.5 stroke-[1.75]"
            aria-hidden="true"
          />
          <span>
            <strong>Private by design:</strong> Your file is processed locally
            in this browser tab and is never uploaded or stored on our server.
          </span>
        </div>

        <input
          ref={inputRef}
          type="file"
          accept=".pdf,.docx,.csv,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/csv,text/plain"
          aria-label="Choose a syllabus file (PDF, DOCX, CSV, or TXT)"
          className="sr-only"
          onChange={(event) => void processFile(event.target.files?.[0])}
        />

        {!extracted && (
          <div
            onDragOver={(event) => {
              event.preventDefault();
              if (!isExtracting) setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={cn(
              "rounded-md border border-dashed p-8 sm:p-10 flex flex-col items-center text-center gap-3 transition-colors duration-[120ms]",
              isDragging
                ? "border-primary bg-surface-subtle"
                : "border-border-strong bg-surface-subtle/60",
            )}
          >
            <div className="w-10 h-10 rounded-full bg-surface border border-border flex items-center justify-center">
              {isExtracting ? (
                <Loader2
                  className="w-5 h-5 text-on-surface stroke-[1.75] animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <Upload
                  className="w-5 h-5 text-on-surface stroke-[1.75]"
                  aria-hidden="true"
                />
              )}
            </div>
            <div className="flex flex-col gap-1">
              <p className="text-label-lg text-on-surface">
                {isExtracting
                  ? "Extracting text locally in your browser..."
                  : "Drag and drop your syllabus file here"}
              </p>
              <p className="text-body-sm text-text-secondary">
                Max {formatFileSize(MAX_UPLOAD_FILE_BYTES)} · Max {MAX_PDF_PAGES}{" "}
                PDF pages · Text-based PDFs only (no OCR)
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-1.5 pt-0.5">
              {SUPPORTED_UPLOAD_FORMATS.map((fmt) => (
                <Badge key={fmt} variant="outline">
                  {fmt}
                </Badge>
              ))}
            </div>
            <div className="pt-1">
              <Button
                type="button"
                variant="default"
                size="sm"
                disabled={isExtracting}
                onClick={() => inputRef.current?.click()}
              >
                {isExtracting ? "Reading file..." : "Choose file"}
              </Button>
            </div>
          </div>
        )}

        <div className="flex items-start gap-2.5 text-body-sm text-text-secondary">
          <Info
            className="w-4 h-4 shrink-0 mt-0.5 stroke-[1.75]"
            aria-hidden="true"
          />
          <span>
            Have an Excel spreadsheet (<strong>.xlsx</strong> or{" "}
            <strong>.xls</strong>)? Export it as <strong>CSV (.csv)</strong>{" "}
            from Excel or Google Sheets, then upload the CSV file here.
          </span>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-md border border-primary bg-surface-subtle p-4 flex flex-col gap-3"
          >
            <div className="flex items-start gap-2.5 text-body-sm text-on-surface">
              <AlertCircle
                className="w-4 h-4 shrink-0 mt-0.5 stroke-[1.75]"
                aria-hidden="true"
              />
              <span>{error}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2 pl-6">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onSwitchToPaste}
              >
                Use Paste Syllabus
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onSwitchToManual}
              >
                Use Manual Entry
              </Button>
            </div>
          </div>
        )}
      </div>

      {extracted && (
        <div className="bg-surface border border-border rounded-md p-6 flex flex-col gap-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-9 h-9 rounded bg-surface-subtle border border-border flex items-center justify-center shrink-0">
                <FileText
                  className="w-4 h-4 text-on-surface stroke-[1.75]"
                  aria-hidden="true"
                />
              </div>
              <div className="flex flex-col gap-1 min-w-0">
                <p className="text-label-lg text-on-surface truncate">
                  {extracted.fileName}
                </p>
                <div className="flex flex-wrap items-center gap-1.5 text-body-sm text-text-secondary">
                  <Badge variant="outline">
                    {extracted.kind.toUpperCase()}
                  </Badge>
                  <span>{formatFileSize(extracted.fileSizeBytes)}</span>
                  {extracted.pageCount !== undefined && (
                    <span>
                      · {extracted.pageCount}{" "}
                      {extracted.pageCount === 1 ? "page" : "pages"}
                    </span>
                  )}
                  {extracted.multiColumnDetected && (
                    <Badge variant="outline">Multi-column ordered</Badge>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isExtracting}
                onClick={() => inputRef.current?.click()}
              >
                Choose another file
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleReset}
                aria-label="Clear extracted file"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              </Button>
            </div>
          </div>

          {extracted.warnings.length > 0 && (
            <div className="flex flex-col gap-2">
              {extracted.warnings.map((warning) => (
                <div
                  key={warning}
                  role="status"
                  className="rounded border border-border-strong bg-surface-subtle px-3 py-2 text-body-sm text-on-surface flex items-start gap-2"
                >
                  <AlertTriangle
                    className="w-4 h-4 shrink-0 mt-0.5 stroke-[1.75]"
                    aria-hidden="true"
                  />
                  <span>{warning}</span>
                </div>
              ))}
            </div>
          )}

          <label className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-label-md text-on-surface">
                Extracted text (editable before parsing)
              </span>
              <span
                className={cn(
                  "text-label-sm tabular-nums",
                  exceedsParserLimit
                    ? "text-on-surface font-medium"
                    : "text-text-secondary",
                )}
              >
                {charCount.toLocaleString()} /{" "}
                {MAX_SYLLABUS_CHARS.toLocaleString()} chars
              </span>
            </div>
            <Textarea
              value={editedText}
              onChange={(event) => setEditedText(event.target.value)}
              rows={12}
              className="font-mono text-body-sm"
              placeholder="Extracted syllabus text appears here..."
            />
          </label>

          {exceedsParserLimit && (
            <p className="text-body-sm text-on-surface">
              The text exceeds the {MAX_SYLLABUS_CHARS.toLocaleString()}
              -character syllabus parser limit. Remove non-syllabus pages or
              sections above before continuing.
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-body-sm text-text-secondary">
              Review module headings, chapters, and lesson durations before
              sending to preview. Nothing is saved yet.
            </p>
            <Button
              type="button"
              variant="default"
              disabled={!editedText.trim() || exceedsParserLimit}
              onClick={handleContinue}
            >
              <span>Parse &amp; Review Syllabus</span>
              <ArrowRight className="w-4 h-4 stroke-[1.75]" aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
