import { MAX_SYLLABUS_CHARS } from "@/lib/integrations/syllabus-parser";

/**
 * Browser-only syllabus document text extraction.
 *
 * Privacy & security invariants:
 * - Runs strictly client-side in memory; files are never uploaded or persisted.
 * - Heavy parsers (`pdfjs-dist`, `mammoth`) are dynamically imported ONLY when
 *   the user selects a PDF or DOCX file.
 * - Enforces file size and PDF page count limits to keep the tab responsive.
 * - Does not run OCR; scanned/image-only PDFs return a clear error.
 * - XLSX is intentionally unsupported; users are instructed to export as CSV.
 */

export const MAX_UPLOAD_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_PDF_PAGES = 30;
export const MIN_PDF_TEXT_CHARS = 20;

export type SupportedSyllabusFileKind = "pdf" | "docx" | "txt" | "csv";

export interface PdfTextItemLike {
  str: string;
  transform: readonly number[];
  width?: number;
  height?: number;
  hasEOL?: boolean;
}

export interface FileExtractionSuccess {
  ok: true;
  kind: SupportedSyllabusFileKind;
  fileName: string;
  fileSizeBytes: number;
  text: string;
  suggestedTitle: string;
  pageCount?: number;
  multiColumnDetected?: boolean;
  warnings: string[];
}

export interface FileExtractionFailure {
  ok: false;
  code:
    | "UNSUPPORTED_FORMAT"
    | "XLSX_UNSUPPORTED"
    | "FILE_TOO_LARGE"
    | "EMPTY_FILE"
    | "TOO_MANY_PAGES"
    | "PASSWORD_PROTECTED"
    | "SCANNED_PDF"
    | "CORRUPT_FILE"
    | "EXTRACTION_FAILED";
  error: string;
}

export type FileExtractionResult = FileExtractionSuccess | FileExtractionFailure;

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function deriveSuggestedTitleFromFilename(fileName: string): string {
  const withoutExt = fileName.replace(/\.[^.]+$/, "");
  return withoutExt.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
}

export function detectSyllabusFileKind(
  fileName: string,
):
  | { ok: true; kind: SupportedSyllabusFileKind }
  | { ok: false; code: "XLSX_UNSUPPORTED" | "UNSUPPORTED_FORMAT"; error: string } {
  const lower = fileName.trim().toLowerCase();
  const dotIdx = lower.lastIndexOf(".");
  const ext = dotIdx >= 0 ? lower.slice(dotIdx) : "";

  if (ext === ".pdf") return { ok: true, kind: "pdf" };
  if (ext === ".docx") return { ok: true, kind: "docx" };
  if (ext === ".txt") return { ok: true, kind: "txt" };
  if (ext === ".csv") return { ok: true, kind: "csv" };

  if (ext === ".xlsx" || ext === ".xls" || ext === ".ods") {
    return {
      ok: false,
      code: "XLSX_UNSUPPORTED",
      error:
        "Excel/spreadsheet files (.xlsx, .xls, .ods) are not supported directly. Export your sheet as CSV (.csv) in Excel or Google Sheets, then upload the CSV file here.",
    };
  }

  if (ext === ".doc") {
    return {
      ok: false,
      code: "UNSUPPORTED_FORMAT",
      error:
        "Legacy Word (.doc) files are not supported. Save the document as .docx or .txt and try again.",
    };
  }

  return {
    ok: false,
    code: "UNSUPPORTED_FORMAT",
    error: `Unsupported file type${ext ? ` (${ext})` : ""}. Upload a PDF (.pdf), Word (.docx), CSV (.csv), or plain text (.txt) file.`,
  };
}

function hasBinaryNullBytes(bytes: Uint8Array): boolean {
  const limit = Math.min(bytes.length, 4096);
  for (let i = 0; i < limit; i += 1) {
    if (bytes[i] === 0) return true;
  }
  return false;
}

function normalizeLineEndings(text: string): string {
  return text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
}

function formatDurationCell(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^\d+$/.test(trimmed)) {
    const mins = Number(trimmed);
    return mins > 0 ? `${mins} min` : null;
  }
  if (/^\d{1,3}\s*(?:h|hr|hrs|hour|hours|m|min|mins|minute|minutes)\b/i.test(trimmed)) {
    return trimmed;
  }
  return null;
}

/**
 * Minimal RFC-4180 CSV parser supporting quoted fields, escaped quotes (""),
 * embedded commas/newlines, and CRLF/LF endings.
 */
export function parseCsvRows(input: string): string[][] {
  const text = normalizeLineEndings(input);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field.trim());
      field = "";
    } else if (ch === "\n") {
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) {
        rows.push(row);
      }
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }

  row.push(field.trim());
  if (row.some((cell) => cell.length > 0)) {
    rows.push(row);
  }
  return rows;
}

/**
 * Converts CSV syllabus rows into deterministic indented plain text so the
 * existing syllabus parser preserves modules, chapters, lessons, and unknown
 * durations without duplicating parsing rules.
 */
export function csvTextToSyllabusText(rawCsv: string): string {
  const rows = parseCsvRows(rawCsv);
  if (rows.length === 0) return "";

  const header = rows[0].map((cell) => cell.toLowerCase().trim());
  const findCol = (patterns: RegExp[]): number =>
    header.findIndex((h) => patterns.some((re) => re.test(h)));

  const moduleCol = findCol([/^(module|section|week|unit|part)$/]);
  const chapterCol = findCol([/^(chapter|topic|submodule)$/]);
  const lessonCol = findCol([
    /^(lesson|title|lecture|item|video|name|class|topic name|lesson title)$/,
  ]);
  const durationCol = findCol([
    /^(duration|minutes|min|mins|length|time|duration \(min\)|duration \(minutes\))$/,
  ]);

  const hasRecognizedHeader =
    moduleCol >= 0 || chapterCol >= 0 || lessonCol >= 0 || durationCol >= 0;

  if (hasRecognizedHeader && lessonCol >= 0) {
    const lines: string[] = [];
    let currentModule = "";
    let currentChapter = "";

    for (const r of rows.slice(1)) {
      const modVal = moduleCol >= 0 ? (r[moduleCol] ?? "").trim() : "";
      const chapVal = chapterCol >= 0 ? (r[chapterCol] ?? "").trim() : "";
      const lesVal = (r[lessonCol] ?? "").trim();
      const durVal = durationCol >= 0 ? formatDurationCell(r[durationCol] ?? "") : null;

      if (modVal && modVal !== currentModule) {
        currentModule = modVal;
        currentChapter = "";
        if (lines.length > 0) lines.push("");
        lines.push(
          /^(?:module|week|section|unit|part|phase)\s+\d+/i.test(modVal)
            ? modVal
            : `Module ${lines.filter((l) => l.startsWith("Module ")).length + 1}: ${modVal}`,
        );
      }

      if (chapVal && chapVal !== currentChapter) {
        currentChapter = chapVal;
        const prefix = currentModule ? "  " : "";
        lines.push(
          /^(?:chapter|topic|submodule)\s+\d+/i.test(chapVal)
            ? `${prefix}${chapVal}`
            : `${prefix}Chapter: ${chapVal}`,
        );
      }

      if (lesVal) {
        const indent = currentChapter ? (currentModule ? "    " : "  ") : currentModule ? "  " : "";
        lines.push(durVal ? `${indent}${lesVal} — ${durVal}` : `${indent}${lesVal}`);
      }
    }

    return lines.join("\n").trim();
  }

  // Fallback for headerless CSVs or unrecognized column headers
  const lines: string[] = [];
  for (const r of rows) {
    const nonEmpty = r.filter((cell) => cell.length > 0);
    if (nonEmpty.length === 0) continue;
    if (nonEmpty.length === 1) {
      lines.push(nonEmpty[0]);
      continue;
    }
    const maybeDuration = formatDurationCell(nonEmpty[nonEmpty.length - 1]);
    if (maybeDuration && nonEmpty.length === 2) {
      lines.push(`${nonEmpty[0]} — ${maybeDuration}`);
    } else if (maybeDuration) {
      lines.push(`${nonEmpty.slice(0, -1).join(" — ")} — ${maybeDuration}`);
    } else {
      lines.push(nonEmpty.join(" — "));
    }
  }
  return lines.join("\n").trim();
}

interface PositionedItem {
  str: string;
  x: number;
  endX: number;
  y: number;
  height: number;
}

interface RowBand {
  y: number;
  items: PositionedItem[];
}

function groupIntoRows(items: PositionedItem[], yTolerance: number): RowBand[] {
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  const rows: RowBand[] = [];
  for (const item of sorted) {
    const last = rows[rows.length - 1];
    if (last && Math.abs(last.y - item.y) <= yTolerance) {
      last.items.push(item);
    } else {
      rows.push({ y: item.y, items: [item] });
    }
  }
  for (const row of rows) {
    row.items.sort((a, b) => a.x - b.x);
  }
  return rows;
}

function renderRows(rows: RowBand[], fontHeight: number): string[] {
  if (rows.length === 0) return [];
  const baseLeftX = Math.min(...rows.flatMap((r) => r.items.map((i) => i.x)));
  const charUnit = Math.max(4, fontHeight * 0.6);

  return rows.map((row) => {
    let line = "";
    let prevEndX: number | null = null;
    for (const item of row.items) {
      const piece = item.str;
      if (prevEndX !== null) {
        const gap = item.x - prevEndX;
        if (gap > fontHeight * 0.18 && !line.endsWith(" ") && !piece.startsWith(" ")) {
          line += " ";
        }
      }
      line += piece;
      prevEndX = Math.max(prevEndX ?? item.endX, item.endX);
    }
    const trimmed = line.replace(/[ \t]+/g, " ").trim();
    if (!trimmed) return "";

    const indentSpaces = Math.min(
      8,
      Math.max(0, Math.round((row.items[0].x - baseLeftX) / charUnit)),
    );
    return indentSpaces >= 2 ? `${" ".repeat(indentSpaces)}${trimmed}` : trimmed;
  });
}

function detectColumnSplitX(
  items: PositionedItem[],
  fontHeight: number,
): number | null {
  if (items.length < 6) return null;

  const minX = Math.min(...items.map((i) => i.x));
  const maxX = Math.max(...items.map((i) => i.endX));
  const span = maxX - minX;
  const minGutterWidth = Math.max(16, fontHeight * 1.8);
  if (span < minGutterWidth * 4) return null;

  // Group into rows and find per-row horizontal spans so intra-column spaces
  // aren't mistaken for column gutters.
  const rows = groupIntoRows(items, Math.max(2, fontHeight * 0.45));
  const multiClusterRows = rows.filter((row) => {
    let clusters = 1;
    let prevEnd = row.items[0].endX;
    for (let i = 1; i < row.items.length; i += 1) {
      if (row.items[i].x - prevEnd >= minGutterWidth) {
        clusters += 1;
      }
      prevEnd = Math.max(prevEnd, row.items[i].endX);
    }
    return clusters >= 2;
  });

  if (multiClusterRows.length < 2) return null;

  // Sample coverage strictly from the multi-cluster rows so full-width title
  // rows above/below columns do not hide the true gutter.
  const binSize = 2;
  const binCount = Math.ceil(span / binSize);
  const occupancy = new Int32Array(binCount);

  for (const row of multiClusterRows) {
    // Build merged horizontal clusters within each row
    let cStart = row.items[0].x;
    let cEnd = row.items[0].endX;
    const clusters: Array<[number, number]> = [];
    for (let i = 1; i < row.items.length; i += 1) {
      if (row.items[i].x - cEnd >= minGutterWidth) {
        clusters.push([cStart, cEnd]);
        cStart = row.items[i].x;
        cEnd = row.items[i].endX;
      } else {
        cEnd = Math.max(cEnd, row.items[i].endX);
      }
    }
    clusters.push([cStart, cEnd]);

    for (const [start, end] of clusters) {
      const b0 = Math.max(0, Math.floor((start - minX) / binSize));
      const b1 = Math.min(binCount - 1, Math.floor((end - minX) / binSize));
      for (let b = b0; b <= b1; b += 1) {
        occupancy[b] += 1;
      }
    }
  }

  // Only search the interior 20%..80% of the page width for a true gutter
  const searchStart = Math.floor(binCount * 0.2);
  const searchEnd = Math.ceil(binCount * 0.8);
  let bestStart = -1;
  let bestLen = 0;
  let curStart = -1;
  let curLen = 0;

  for (let b = searchStart; b < searchEnd; b += 1) {
    if (occupancy[b] === 0) {
      if (curStart === -1) curStart = b;
      curLen += 1;
      if (curLen > bestLen) {
        bestStart = curStart;
        bestLen = curLen;
      }
    } else {
      curStart = -1;
      curLen = 0;
    }
  }

  if (bestStart === -1 || bestLen * binSize < minGutterWidth) {
    return null;
  }

  return minX + (bestStart + bestLen / 2) * binSize;
}

/**
 * Reconstructs readable plain text from a single PDF page's positioned text
 * items, reading left-to-right columns top-to-bottom so multi-column syllabi
 * are not scrambled line-by-line.
 */
export function reconstructPdfPageText(rawItems: readonly PdfTextItemLike[]): {
  text: string;
  multiColumnDetected: boolean;
} {
  const items: PositionedItem[] = [];
  for (const raw of rawItems) {
    if (!raw || typeof raw.str !== "string") continue;
    if (!raw.str.trim()) continue;
    const tx = raw.transform;
    if (!tx || tx.length < 6) continue;
    const fontScale = Math.max(Math.abs(tx[0] ?? 0), Math.abs(tx[3] ?? 0), 8);
    const height = raw.height && raw.height > 0 ? raw.height : fontScale;
    const width =
      raw.width && raw.width > 0
        ? raw.width
        : Math.max(height * 0.5 * raw.str.length, 2);
    const x = tx[4];
    const y = tx[5];
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    items.push({ str: raw.str, x, endX: x + width, y, height });
  }

  if (items.length === 0) {
    return { text: "", multiColumnDetected: false };
  }

  const heights = items.map((i) => i.height).sort((a, b) => a - b);
  const fontHeight = heights[Math.floor(heights.length / 2)] || 10;
  const yTolerance = Math.max(2, fontHeight * 0.45);

  const splitX = detectColumnSplitX(items, fontHeight);
  if (splitX === null) {
    const rows = groupIntoRows(items, yTolerance);
    return {
      text: renderRows(rows, fontHeight).filter(Boolean).join("\n"),
      multiColumnDetected: false,
    };
  }

  // Separate full-width spanning rows (e.g. page title/footer) from column rows
  const allRows = groupIntoRows(items, yTolerance);
  const columnItems: PositionedItem[] = [];
  const spanningRows: RowBand[] = [];

  for (const row of allRows) {
    const spansGutter = row.items.some(
      (item) => item.x < splitX - 2 && item.endX > splitX + 2,
    );
    const hasLeft = row.items.some((item) => item.endX <= splitX);
    const hasRight = row.items.some((item) => item.x >= splitX);
    if (spansGutter || (!hasLeft && !hasRight)) {
      spanningRows.push(row);
    } else if (!hasRight) {
      // Single-side row (header above columns, footer below, or shorter column)
      columnItems.push(...row.items);
    } else {
      columnItems.push(...row.items);
    }
  }

  const colTopY =
    columnItems.length > 0 ? Math.max(...columnItems.map((i) => i.y)) : Infinity;
  const headerRows = spanningRows.filter((r) => r.y > colTopY - fontHeight * 0.2);
  const footerRows = spanningRows.filter((r) => r.y <= colTopY - fontHeight * 0.2);

  // Pull pure single-side rows that sit strictly above the first 2-column row into headerRows
  const twoColRowYs = allRows
    .filter(
      (r) =>
        r.items.some((i) => i.endX <= splitX) &&
        r.items.some((i) => i.x >= splitX),
    )
    .map((r) => r.y);
  const firstTwoColY =
    twoColRowYs.length > 0 ? Math.max(...twoColRowYs) : Infinity;

  const promotedHeaderRows: RowBand[] = [];
  const leftItems: PositionedItem[] = [];
  const rightItems: PositionedItem[] = [];

  const colRows = groupIntoRows(columnItems, yTolerance);
  for (const row of colRows) {
    const hasLeft = row.items.some((i) => i.endX <= splitX);
    const hasRight = row.items.some((i) => i.x >= splitX);
    if (row.y > firstTwoColY + yTolerance && !(hasLeft && hasRight)) {
      promotedHeaderRows.push(row);
    } else {
      for (const item of row.items) {
        const centerX = (item.x + item.endX) / 2;
        if (centerX < splitX) leftItems.push(item);
        else rightItems.push(item);
      }
    }
  }

  const combinedHeaders = [...headerRows, ...promotedHeaderRows].sort(
    (a, b) => b.y - a.y,
  );

  // Recurse on the right column in case the page has 3+ columns
  const leftResult = reconstructPdfPageText(
    leftItems.map((i) => ({
      str: i.str,
      transform: [i.height, 0, 0, i.height, i.x, i.y],
      width: i.endX - i.x,
      height: i.height,
    })),
  );
  const rightResult = reconstructPdfPageText(
    rightItems.map((i) => ({
      str: i.str,
      transform: [i.height, 0, 0, i.height, i.x, i.y],
      width: i.endX - i.x,
      height: i.height,
    })),
  );

  const sections = [
    renderRows(combinedHeaders, fontHeight).filter(Boolean).join("\n"),
    leftResult.text,
    rightResult.text,
    renderRows(footerRows, fontHeight).filter(Boolean).join("\n"),
  ].filter(Boolean);

  return {
    text: sections.join("\n\n"),
    multiColumnDetected: true,
  };
}

async function extractPdfBytes(
  bytes: Uint8Array,
  fileName: string,
): Promise<FileExtractionResult> {
  const originalByteLength = bytes.byteLength;
  let pdfDoc: {
    numPages: number;
    getPage: (pageNum: number) => Promise<{
      getTextContent: () => Promise<{ items: unknown[] }>;
    }>;
    destroy?: () => Promise<void> | void;
  } | null = null;

  try {
    const pdfjs = await import("pdfjs-dist");
    if (typeof window !== "undefined") {
      pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
    }

    const loadingTask = pdfjs.getDocument({
      data: bytes,
      disableAutoFetch: true,
      useSystemFonts: true,
    });
    pdfDoc = await loadingTask.promise;

    if (pdfDoc.numPages > MAX_PDF_PAGES) {
      return {
        ok: false,
        code: "TOO_MANY_PAGES",
        error: `This PDF has ${pdfDoc.numPages} pages, which exceeds the ${MAX_PDF_PAGES}-page limit. Export or split out only the syllabus pages and try again.`,
      };
    }

    const pageTexts: string[] = [];
    let anyMultiColumn = false;

    for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum += 1) {
      const page = await pdfDoc.getPage(pageNum);
      const content = await page.getTextContent();
      const { text, multiColumnDetected } = reconstructPdfPageText(
        content.items as PdfTextItemLike[],
      );
      if (multiColumnDetected) anyMultiColumn = true;
      if (text.trim()) pageTexts.push(text.trim());
    }

    const combined = pageTexts.join("\n\n").trim();
    const nonWhitespaceLen = combined.replace(/\s+/g, "").length;
    if (nonWhitespaceLen < MIN_PDF_TEXT_CHARS) {
      return {
        ok: false,
        code: "SCANNED_PDF",
        error:
          "No readable text was found in this PDF. It appears to be a scanned or image-only document, and CourseTrack does not perform OCR. Export a text-based PDF/TXT or paste the syllabus manually.",
      };
    }

    const warnings: string[] = [];
    if (anyMultiColumn) {
      warnings.push(
        "Multi-column layout detected — columns were ordered left-to-right. Review the extracted text below before parsing.",
      );
    }
    if (combined.length > MAX_SYLLABUS_CHARS) {
      warnings.push(
        `Extracted text is ${combined.length.toLocaleString()} characters, above the ${MAX_SYLLABUS_CHARS.toLocaleString()}-character parser limit. Trim unnecessary sections below before parsing.`,
      );
    }

    return {
      ok: true,
      kind: "pdf",
      fileName,
      fileSizeBytes: originalByteLength,
      text: combined,
      suggestedTitle: deriveSuggestedTitleFromFilename(fileName),
      pageCount: pdfDoc.numPages,
      multiColumnDetected: anyMultiColumn,
      warnings,
    };
  } catch (err) {
    const name = err && typeof err === "object" && "name" in err ? String(err.name) : "";
    const message =
      err && typeof err === "object" && "message" in err ? String(err.message) : "";

    if (
      name === "PasswordException" ||
      /password|encrypted/i.test(message)
    ) {
      return {
        ok: false,
        code: "PASSWORD_PROTECTED",
        error:
          "This PDF is password-protected and cannot be read in the browser. Remove the password or copy the syllabus text into Paste Syllabus.",
      };
    }

    if (
      name === "InvalidPDFException" ||
      /invalid pdf|corrupt|no pdf header|bad xref/i.test(message)
    ) {
      return {
        ok: false,
        code: "CORRUPT_FILE",
        error:
          "This PDF appears to be damaged or unreadable. Try re-exporting it or paste the syllabus text directly.",
      };
    }

    return {
      ok: false,
      code: "EXTRACTION_FAILED",
      error: "Unable to read this PDF in your browser. Try exporting as TXT or use Paste Syllabus.",
    };
  } finally {
    try {
      await pdfDoc?.destroy?.();
    } catch {
      // Ignore cleanup errors
    }
  }
}

async function extractDocxBytes(
  bytes: Uint8Array,
  fileName: string,
): Promise<FileExtractionResult> {
  try {
    const mammoth = await import("mammoth");
    const copy = bytes.slice();
    const arrayBuffer = copy.buffer.slice(
      copy.byteOffset,
      copy.byteOffset + copy.byteLength,
    );
    const input =
      typeof window === "undefined" && typeof Buffer !== "undefined"
        ? { buffer: Buffer.from(copy) }
        : { arrayBuffer };
    const result = await mammoth.extractRawText(input);
    const text = normalizeLineEndings(result.value ?? "")
      .replace(/\n{2,}/g, "\n")
      .trim();

    if (!text) {
      return {
        ok: false,
        code: "EMPTY_FILE",
        error:
          "No readable text was found inside this DOCX file. It may be empty or contain only images.",
      };
    }

    const warnings: string[] = [];
    if (text.length > MAX_SYLLABUS_CHARS) {
      warnings.push(
        `Extracted text is ${text.length.toLocaleString()} characters, above the ${MAX_SYLLABUS_CHARS.toLocaleString()}-character parser limit. Trim unnecessary sections below before parsing.`,
      );
    }

    return {
      ok: true,
      kind: "docx",
      fileName,
      fileSizeBytes: bytes.byteLength,
      text,
      suggestedTitle: deriveSuggestedTitleFromFilename(fileName),
      warnings,
    };
  } catch (err) {
    const message =
      err && typeof err === "object" && "message" in err ? String(err.message) : "";

    if (/encrypted|password/i.test(message)) {
      return {
        ok: false,
        code: "PASSWORD_PROTECTED",
        error:
          "This DOCX file appears to be password-protected. Remove the password or save it as a plain TXT file.",
      };
    }

    return {
      ok: false,
      code: "CORRUPT_FILE",
      error:
        "This DOCX file could not be read. It may be corrupt, password-protected, or not a valid Word (.docx) file.",
    };
  }
}

export async function extractSyllabusFromBytes(
  bytes: Uint8Array,
  fileName: string,
): Promise<FileExtractionResult> {
  const kindCheck = detectSyllabusFileKind(fileName);
  if (!kindCheck.ok) {
    return kindCheck;
  }

  if (bytes.byteLength === 0) {
    return {
      ok: false,
      code: "EMPTY_FILE",
      error: "This file is empty. Choose a file that contains your course syllabus.",
    };
  }

  if (bytes.byteLength > MAX_UPLOAD_FILE_BYTES) {
    return {
      ok: false,
      code: "FILE_TOO_LARGE",
      error: `This file is ${formatFileSize(bytes.byteLength)}, which exceeds the 5 MB limit. Split the syllabus or paste the text directly.`,
    };
  }

  const { kind } = kindCheck;

  if (kind === "pdf") {
    return extractPdfBytes(bytes, fileName);
  }

  if (kind === "docx") {
    return extractDocxBytes(bytes, fileName);
  }

  // TXT or CSV
  if (hasBinaryNullBytes(bytes)) {
    return {
      ok: false,
      code: "CORRUPT_FILE",
      error: `This ${kind.toUpperCase()} file appears to contain binary or corrupted data rather than readable text.`,
    };
  }

  const decoded = normalizeLineEndings(
    new TextDecoder("utf-8", { fatal: false }).decode(bytes),
  );
  const text = kind === "csv" ? csvTextToSyllabusText(decoded) : decoded.trim();

  if (!text.trim()) {
    return {
      ok: false,
      code: "EMPTY_FILE",
      error: `This ${kind.toUpperCase()} file does not contain any readable syllabus text.`,
    };
  }

  const warnings: string[] = [];
  if (kind === "csv") {
    warnings.push(
      "CSV rows were converted into an outline. Review indentation and module headings before parsing.",
    );
  }
  if (text.length > MAX_SYLLABUS_CHARS) {
    warnings.push(
      `Extracted text is ${text.length.toLocaleString()} characters, above the ${MAX_SYLLABUS_CHARS.toLocaleString()}-character parser limit. Trim unnecessary sections below before parsing.`,
    );
  }

  return {
    ok: true,
    kind,
    fileName,
    fileSizeBytes: bytes.byteLength,
    text,
    suggestedTitle: deriveSuggestedTitleFromFilename(fileName),
    warnings,
  };
}

export async function extractSyllabusFromFile(
  file: File,
): Promise<FileExtractionResult> {
  const kindCheck = detectSyllabusFileKind(file.name);
  if (!kindCheck.ok) {
    return kindCheck;
  }

  if (file.size === 0) {
    return {
      ok: false,
      code: "EMPTY_FILE",
      error: "This file is empty. Choose a file that contains your course syllabus.",
    };
  }

  if (file.size > MAX_UPLOAD_FILE_BYTES) {
    return {
      ok: false,
      code: "FILE_TOO_LARGE",
      error: `This file is ${formatFileSize(file.size)}, which exceeds the 5 MB limit. Split the syllabus or paste the text directly.`,
    };
  }

  try {
    const buffer = await file.arrayBuffer();
    return await extractSyllabusFromBytes(new Uint8Array(buffer), file.name);
  } catch {
    return {
      ok: false,
      code: "CORRUPT_FILE",
      error: "Unable to read the selected file from your device. Please try again.",
    };
  }
}
