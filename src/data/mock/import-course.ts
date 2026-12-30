import type { ImportPreviewData } from "@/types";

export const DEFAULT_IMPORT_URL =
  "https://www.youtube.com/playlist?list=PLillGF-RfqbY3c2r0htQyVbDJJoBFE6Rb";

export const SUPPORTED_UPLOAD_FORMATS = [
  "PDF",
  "DOCX",
  "CSV",
  "XLSX",
  "TXT",
] as const;

export const SAMPLE_SYLLABUS_TEXT = `Module 1 — Foundations & Setup (2h 15m)
- Environment setup and TypeScript configuration (30 min)
- Strict types, interfaces, and module layout (45 min)
- Project structure and linting setup (60 min)

Module 2 — State, Hooks & Routing (4h 30m)
- Client state patterns and reducers (55 min)
- Custom hooks and composition (50 min)
- App Router layouts and navigation (65 min)`;

export const MOCK_IMPORT_PREVIEW: ImportPreviewData = {
  title: "Full-Stack TypeScript & React",
  platform: "YouTube",
  moduleCount: 3,
  lessonCount: 14,
  totalDurationLabel: "9h 40m",
  modules: [
    {
      id: "preview-mod-1",
      title: "Module 1 — Foundations & Setup",
      lessonCount: 4,
      durationLabel: "2h 15m",
      highlighted: true,
    },
    {
      id: "preview-mod-2",
      title: "Module 2 — State, Hooks & Routing",
      lessonCount: 6,
      durationLabel: "4h 30m",
    },
    {
      id: "preview-mod-3",
      title: "Module 3 — Testing & Deployment",
      lessonCount: 4,
      durationLabel: "2h 55m",
    },
  ],
};

export const MOCK_UPLOADED_FILE = {
  name: "FullStack-TypeScript-Syllabus.pdf",
  sizeLabel: "1.4 MB",
  format: "PDF",
};

export type ImportPreviewState =
  | "success"
  | "partial"
  | "loading"
  | "invalid"
  | "failed";

export const IMPORT_STATE_CHIPS: Array<{
  id: ImportPreviewState;
  label: string;
}> = [
  { id: "success", label: "Import successful" },
  { id: "partial", label: "Partial import" },
  { id: "loading", label: "Importing" },
  { id: "invalid", label: "Invalid URL" },
  { id: "failed", label: "Import failed" },
];
