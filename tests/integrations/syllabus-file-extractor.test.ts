import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import {
  MAX_PDF_PAGES,
  MAX_UPLOAD_FILE_BYTES,
  csvTextToSyllabusText,
  detectSyllabusFileKind,
  extractSyllabusFromBytes,
  reconstructPdfPageText,
} from "@/lib/integrations/syllabus-file-extractor";
import { parseSyllabusText } from "@/lib/integrations/syllabus-parser";

function pdfEscape(str: string): string {
  return str.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

/**
 * Builds a minimal valid PDF 1.4 binary with positioned Helvetica text streams.
 */
function buildSamplePdf(
  pages: Array<Array<{ text: string; x: number; y: number; size?: number }>>,
): Uint8Array {
  const objects: string[] = [];
  const addObj = (body: string): number => {
    objects.push(body);
    return objects.length;
  };

  const catalogId = addObj("");
  const pagesId = addObj("");
  const fontId = addObj(
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  );
  const pageIds: number[] = [];

  for (const entries of pages) {
    const streamBody = entries
      .map((entry) => {
        const size = entry.size ?? 12;
        return `BT /F1 ${size} Tf 1 0 0 1 ${entry.x} ${entry.y} Tm (${pdfEscape(entry.text)}) Tj ET`;
      })
      .join("\n");
    const contentId = addObj(
      `<< /Length ${Buffer.byteLength(streamBody, "utf8")} >>\nstream\n${streamBody}\nendstream`,
    );
    const pageId = addObj(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${contentId} 0 R >>`,
    );
    pageIds.push(pageId);
  }

  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objects[pagesId - 1] =
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (let i = 0; i < objects.length; i += 1) {
    offsets.push(Buffer.byteLength(pdf, "utf8"));
    pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }

  const xrefOffset = Buffer.byteLength(pdf, "utf8");
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i <= objects.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return new TextEncoder().encode(pdf);
}

/**
 * Builds a minimal valid OOXML .docx archive containing paragraph lines.
 */
async function buildSampleDocx(paragraphs: string[]): Promise<Uint8Array> {
  const xmlEscape = (s: string) =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  const body = paragraphs
    .map((p) => `<w:p><w:r><w:t xml:space="preserve">${xmlEscape(p)}</w:t></w:r></w:p>`)
    .join("");

  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`,
  );
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>${body}</w:body>
</w:document>`,
  );

  return zip.generateAsync({ type: "uint8array" });
}

describe("syllabus-file-extractor (client-side extraction)", () => {
  it("detects supported formats, rejects XLSX with CSV guidance, and rejects unsupported types", () => {
    expect(detectSyllabusFileKind("syllabus.PDF")).toEqual({ ok: true, kind: "pdf" });
    expect(detectSyllabusFileKind("plan.docx")).toEqual({ ok: true, kind: "docx" });
    expect(detectSyllabusFileKind("outline.csv")).toEqual({ ok: true, kind: "csv" });
    expect(detectSyllabusFileKind("notes.txt")).toEqual({ ok: true, kind: "txt" });

    const xlsx = detectSyllabusFileKind("schedule.xlsx");
    expect(xlsx.ok).toBe(false);
    if (!xlsx.ok) {
      expect(xlsx.code).toBe("XLSX_UNSUPPORTED");
      expect(xlsx.error).toMatch(/export.*csv/i);
    }

    const doc = detectSyllabusFileKind("old.doc");
    expect(doc.ok).toBe(false);
    if (!doc.ok) expect(doc.error).toMatch(/\.docx/i);

    const png = detectSyllabusFileKind("scan.png");
    expect(png.ok).toBe(false);
    if (!png.ok) expect(png.code).toBe("UNSUPPORTED_FORMAT");
  });

  it("rejects empty files, oversized files, and binary bytes disguised as TXT", async () => {
    const empty = await extractSyllabusFromBytes(new Uint8Array(0), "empty.txt");
    expect(empty.ok).toBe(false);
    if (!empty.ok) expect(empty.code).toBe("EMPTY_FILE");

    const huge = new Uint8Array(MAX_UPLOAD_FILE_BYTES + 1);
    huge.fill(65);
    const tooLarge = await extractSyllabusFromBytes(huge, "huge.txt");
    expect(tooLarge.ok).toBe(false);
    if (!tooLarge.ok) expect(tooLarge.code).toBe("FILE_TOO_LARGE");

    const binary = new Uint8Array([0x4d, 0x5a, 0x00, 0x00, 0x41]);
    const corrupt = await extractSyllabusFromBytes(binary, "fake.txt");
    expect(corrupt.ok).toBe(false);
    if (!corrupt.ok) expect(corrupt.code).toBe("CORRUPT_FILE");
  });

  it("extracts TXT syllabus and preserves chapters and unknown durations via parseSyllabusText", async () => {
    const txt = `Module 1: Java Foundations
  Chapter 1: Basics
    Variables — 20 min
    Operators
  Chapter 2: Flow
    Loops — 35 min`;
    const result = await extractSyllabusFromBytes(
      new TextEncoder().encode(txt),
      "Java_Foundations.txt",
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.suggestedTitle).toBe("Java Foundations");

    const parsed = parseSyllabusText(result.text);
    expect(parsed.ok).toBe(true);
    expect(parsed.modules).toHaveLength(1);
    expect(parsed.modules[0].lessons).toHaveLength(3);
    expect(parsed.modules[0].lessons[0]).toMatchObject({
      title: "Variables",
      chapter: "Chapter 1: Basics",
      duration: 20,
      durationKnown: true,
    });
    expect(parsed.modules[0].lessons[1]).toMatchObject({
      title: "Operators",
      chapter: "Chapter 1: Basics",
      duration: 0,
      durationKnown: false,
    });
    expect(parsed.modules[0].lessons[2]).toMatchObject({
      title: "Loops",
      chapter: "Chapter 2: Flow",
      duration: 35,
      durationKnown: true,
    });
  });

  it("converts CSV with quoted fields, chapters, and blank durations into parseable syllabus text", async () => {
    const csv = [
      'Module,Chapter,Lesson,Duration',
      '"Module 1: Web Dev","Chapter 1: HTML","Semantic tags, forms & ""a11y""",25',
      '"Module 1: Web Dev","Chapter 1: HTML","Tables and media",',
      '"Module 2: CSS","Chapter 1: Layout","Flexbox deep dive",40 min',
    ].join("\r\n");

    const converted = csvTextToSyllabusText(csv);
    expect(converted).toContain('Semantic tags, forms & "a11y" — 25 min');

    const result = await extractSyllabusFromBytes(
      new TextEncoder().encode(csv),
      "web-dev.csv",
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.warnings.some((w) => /CSV/i.test(w))).toBe(true);

    const parsed = parseSyllabusText(result.text);
    expect(parsed.ok).toBe(true);
    expect(parsed.modules).toHaveLength(2);
    expect(parsed.modules[0].lessons[1]).toMatchObject({
      title: "Tables and media",
      chapter: "Chapter 1: HTML",
      durationKnown: false,
    });
  });

  it("extracts real DOCX bytes using mammoth and preserves chapters & unknown durations", async () => {
    const docxBytes = await buildSampleDocx([
      "Module 1: Databases",
      "  Chapter 1: SQL",
      "    - SELECT & Filtering — 30 min",
      "    - JOIN Operations",
    ]);
    const result = await extractSyllabusFromBytes(docxBytes, "sql-syllabus.docx");
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const parsed = parseSyllabusText(result.text);
    expect(parsed.ok).toBe(true);
    expect(parsed.modules).toHaveLength(1);
    expect(parsed.modules[0].lessons[0]).toMatchObject({
      title: "SELECT & Filtering",
      chapter: "Chapter 1: SQL",
      duration: 30,
      durationKnown: true,
    });
    expect(parsed.modules[0].lessons[1]).toMatchObject({
      title: "JOIN Operations",
      chapter: "Chapter 1: SQL",
      durationKnown: false,
    });
  });

  it("rejects corrupt DOCX bytes with a clear CORRUPT_FILE error", async () => {
    const result = await extractSyllabusFromBytes(
      new TextEncoder().encode("not a real zip or docx file"),
      "broken.docx",
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("CORRUPT_FILE");
  });

  it("orders multi-column PDF text items left-column-first before right-column", () => {
    const { text, multiColumnDetected } = reconstructPdfPageText([
      // Left column
      { str: "Module 1: Algorithms", transform: [12, 0, 0, 12, 40, 700], width: 120, height: 12 },
      { str: "Chapter 1: Sorting", transform: [10, 0, 0, 10, 50, 680], width: 100, height: 10 },
      { str: "Merge Sort - 25 min", transform: [10, 0, 0, 10, 60, 660], width: 100, height: 10 },
      { str: "Quick Sort", transform: [10, 0, 0, 10, 60, 640], width: 60, height: 10 },
      // Right column (same Y coordinates!)
      { str: "Module 2: Graphs", transform: [12, 0, 0, 12, 330, 700], width: 110, height: 12 },
      { str: "Chapter 1: Traversal", transform: [10, 0, 0, 10, 340, 680], width: 110, height: 10 },
      { str: "BFS - 30 min", transform: [10, 0, 0, 10, 350, 660], width: 70, height: 10 },
      { str: "DFS - 28 min", transform: [10, 0, 0, 10, 350, 640], width: 70, height: 10 },
    ]);

    expect(multiColumnDetected).toBe(true);
    const mod1Idx = text.indexOf("Module 1: Algorithms");
    const quickIdx = text.indexOf("Quick Sort");
    const mod2Idx = text.indexOf("Module 2: Graphs");
    const dfsIdx = text.indexOf("DFS - 28 min");
    expect(mod1Idx).toBeGreaterThanOrEqual(0);
    expect(quickIdx).toBeGreaterThan(mod1Idx);
    expect(mod2Idx).toBeGreaterThan(quickIdx);
    expect(dfsIdx).toBeGreaterThan(mod2Idx);
  });

  it("extracts real multi-column PDF bytes end-to-end and parses cleanly", async () => {
    const pdfBytes = buildSamplePdf([
      [
        // Full-width title above both columns
        { text: "Sample DSA Bootcamp Syllabus", x: 180, y: 745, size: 16 },
        // Left column
        { text: "Module 1: Arrays", x: 40, y: 690, size: 12 },
        { text: "Chapter 1: Intro", x: 52, y: 670, size: 10 },
        { text: "Two Pointers - 20 min", x: 64, y: 650, size: 10 },
        { text: "Sliding Window", x: 64, y: 630, size: 10 },
        // Right column
        { text: "Module 2: Trees", x: 330, y: 690, size: 12 },
        { text: "Chapter 1: Basics", x: 342, y: 670, size: 10 },
        { text: "Binary Trees - 40 min", x: 354, y: 650, size: 10 },
        { text: "Traversals - 35 min", x: 354, y: 630, size: 10 },
      ],
    ]);

    const result = await extractSyllabusFromBytes(pdfBytes, "dsa-two-column.pdf");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.pageCount).toBe(1);
    expect(result.multiColumnDetected).toBe(true);
    expect(result.warnings.some((w) => /multi-column/i.test(w))).toBe(true);

    const mod1Pos = result.text.indexOf("Module 1: Arrays");
    const slidePos = result.text.indexOf("Sliding Window");
    const mod2Pos = result.text.indexOf("Module 2: Trees");
    expect(mod1Pos).toBeGreaterThanOrEqual(0);
    expect(slidePos).toBeGreaterThan(mod1Pos);
    expect(mod2Pos).toBeGreaterThan(slidePos);

    const parsed = parseSyllabusText(result.text);
    expect(parsed.ok).toBe(true);
    // Title line ("Sample DSA Bootcamp Syllabus") is preserved ahead of Module 1 and Module 2
    const mod1 = parsed.modules.find((m) => m.title.includes("Module 1: Arrays"));
    const mod2 = parsed.modules.find((m) => m.title.includes("Module 2: Trees"));
    expect(mod1).toBeDefined();
    expect(mod2).toBeDefined();
    expect(mod1!.lessons[0]).toMatchObject({
      title: "Two Pointers",
      chapter: "Chapter 1: Intro",
      duration: 20,
      durationKnown: true,
    });
    expect(mod1!.lessons[1]).toMatchObject({
      title: "Sliding Window",
      chapter: "Chapter 1: Intro",
      durationKnown: false,
    });
    expect(mod2!.lessons[0]).toMatchObject({
      title: "Binary Trees",
      chapter: "Chapter 1: Basics",
      duration: 40,
      durationKnown: true,
    });
    expect(mod2!.lessons[1]).toMatchObject({
      title: "Traversals",
      chapter: "Chapter 1: Basics",
      duration: 35,
      durationKnown: true,
    });
  });

  it("returns PASSWORD_PROTECTED when a PDF throws PasswordException", async () => {
    const { vi } = await import("vitest");
    vi.resetModules();
    vi.doMock("pdfjs-dist", () => ({
      GlobalWorkerOptions: { workerSrc: "" },
      getDocument: () => ({
        promise: Promise.reject(
          Object.assign(new Error("No password given"), { name: "PasswordException" }),
        ),
      }),
    }));
    try {
      const mod = await import("@/lib/integrations/syllabus-file-extractor");
      const res = await mod.extractSyllabusFromBytes(
        new TextEncoder().encode("%PDF-1.4\nencrypted"),
        "locked.pdf",
      );
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.code).toBe("PASSWORD_PROTECTED");
        expect(res.error).toMatch(/password-protected/i);
      }
    } finally {
      vi.doUnmock("pdfjs-dist");
      vi.resetModules();
    }
  });

  it("reports SCANNED_PDF, TOO_MANY_PAGES, and CORRUPT_FILE clearly", async () => {
    // Scanned/image-only PDF (zero text items)
    const emptyPdf = buildSamplePdf([[]]);
    const scanned = await extractSyllabusFromBytes(emptyPdf, "scanned.pdf");
    expect(scanned.ok).toBe(false);
    if (!scanned.ok) {
      expect(scanned.code).toBe("SCANNED_PDF");
      expect(scanned.error).toMatch(/OCR/i);
    }

    // Over 30 pages
    const manyPages = Array.from({ length: MAX_PDF_PAGES + 1 }, (_, i) => [
      { text: `Page ${i + 1} content line with enough text`, x: 40, y: 700, size: 12 },
    ]);
    const overLimitPdf = buildSamplePdf(manyPages);
    const tooMany = await extractSyllabusFromBytes(overLimitPdf, "huge-book.pdf");
    expect(tooMany.ok).toBe(false);
    if (!tooMany.ok) {
      expect(tooMany.code).toBe("TOO_MANY_PAGES");
      expect(tooMany.error).toContain(String(MAX_PDF_PAGES + 1));
    }

    // Corrupt PDF
    const corrupt = await extractSyllabusFromBytes(
      new TextEncoder().encode("%PDF-1.4\nnot valid xref data"),
      "corrupt.pdf",
    );
    expect(corrupt.ok).toBe(false);
    if (!corrupt.ok) expect(corrupt.code).toBe("CORRUPT_FILE");
  });
});
