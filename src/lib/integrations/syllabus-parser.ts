import type { LessonType } from "@/types";

/**
 * Pure, deterministic syllabus parser for converting pasted plain-text
 * course outlines (e.g. Apna College Sigma 8 curriculum) into editable
 * CourseTrack module and lesson structures.
 *
 * Security & accuracy invariants:
 * - Zero network requests, zero scraping, zero code execution.
 * - Never invents module/lesson titles or video durations.
 * - Missing or ambiguous durations stay explicitly unknown (duration = 0, durationKnown = false).
 * - Validates input size to prevent excessive memory/DOM load.
 */

export const MAX_SYLLABUS_CHARS = 50_000;
export const MAX_SYLLABUS_LINES = 1_500;
export const MAX_PARSED_MODULES = 100;
export const MAX_PARSED_LESSONS = 1_000;

export interface ParsedSyllabusLesson {
  id: string;
  title: string;
  chapter?: string; // Preserved optional chapter heading inside the parent module
  duration: number; // minutes (0 when durationKnown is false)
  durationKnown: boolean;
  type: LessonType;
  sourceLine: number;
}

export interface ParsedSyllabusModule {
  id: string;
  title: string;
  lessons: ParsedSyllabusLesson[];
  sourceLine: number;
}

export type SyllabusWarningCode =
  | "AMBIGUOUS_STRUCTURE"
  | "CHAPTERS_PRESERVED"
  | "EMPTY_MODULE_SKIPPED"
  | "EXPLANATORY_LINE_SKIPPED"
  | "DUPLICATE_HEADING"
  | "MALFORMED_LINE"
  | "TRUNCATED_LIMIT";

export interface SyllabusParseWarning {
  code: SyllabusWarningCode;
  message: string;
  line?: number;
}

export interface SyllabusParseResult {
  ok: boolean;
  error?: string;
  modules: ParsedSyllabusModule[];
  warnings: SyllabusParseWarning[];
  moduleCount: number;
  lessonCount: number;
  knownDurationCount: number;
  unknownDurationCount: number;
  totalKnownMinutes: number;
  ambiguous: boolean;
  skippedLines: string[];
}

export const SAMPLE_APNA_COLLEGE_SYLLABUS = `Module 1: Java Basics
  Chapter 1: Introduction
    Variables — 18 min
    Data Types (22 minutes)
    Operators [15m]
  Chapter 2: Control Flow
    If Else Statements — 25 min
    Loops (35 minutes)

Module 2: Object Oriented Programming
  Chapter 1: Classes and Objects
    Constructors
    Inheritance & Polymorphism — 40 min

Module 3: Data Structures & Algorithms
  Arrays — 45 min
  Strings (30 minutes)
  Recursion & Backtracking
  Linked Lists [50m]`;

interface ExtractedDuration {
  title: string;
  duration: number;
  durationKnown: boolean;
}

const CONTROL_CHARS_PATTERN = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const EXPLICIT_MODULE_PATTERN =
  /^(?:module|week|section|unit|part|phase)\s+\d+\b/i;
const CHAPTER_HEADING_PATTERN = /^(?:chapter|topic|submodule)\s+\d+\b/i;
const MARKDOWN_MODULE_PATTERN = /^#{1,2}\s+(.+)$/;
const MARKDOWN_SUBHEADING_PATTERN = /^#{3,6}\s+(.+)$/;
const DECIMAL_LESSON_PATTERN = /^(\d+\.\d+(?:\.\d+)*)[.)]?\s+(.+)$/;
const NUMBERED_ITEM_PATTERN = /^(\d+)[.)]\s+(.+)$/;
const BULLET_PATTERN = /^[-*•+]\s+(.+)$/;
const SEPARATOR_ONLY_PATTERN = /^[-*=_~•·|.,:;!?#]+$/;
const PROSE_PREFIX_PATTERN =
  /^(?:note|tip|description|overview|prerequisites?|disclaimer|important|summary)\s*:/i;

function computeIndent(rawLine: string): number {
  const expanded = rawLine.replace(/\t/g, "  ");
  const match = /^ */.exec(expanded);
  return match ? match[0].length : 0;
}

function parseDurationToken(token: string): number | null {
  const normalized = token.trim().toLowerCase();
  const hmMatch =
    /^(?:(\d{1,3})\s*(?:h|hr|hrs|hour|hours))?\s*(?:(\d{1,3})\s*(?:m|min|mins|minute|minutes))?$/.exec(
      normalized,
    );
  if (!hmMatch) return null;

  const hours = hmMatch[1] ? Number(hmMatch[1]) : 0;
  const minutes = hmMatch[2] ? Number(hmMatch[2]) : 0;
  if (!hmMatch[1] && !hmMatch[2]) return null;

  const total = hours * 60 + minutes;
  if (!Number.isFinite(total) || total <= 0 || total > 1440) {
    return null;
  }
  return Math.round(total);
}

/**
 * Extracts only unambiguous explicit trailing durations attached to a lesson
 * (e.g. "Arrays — 25 min", "Intro (18 minutes)", "Loops [35m]", "DP - 1h 20m").
 * Never treats chapter numbers, lesson numbers, or bare numbers as durations.
 */
export function extractExplicitDuration(rawTitle: string): ExtractedDuration {
  const trimmed = rawTitle.trim();
  if (!trimmed) {
    return { title: "", duration: 0, durationKnown: false };
  }

  // Pattern 1: trailing parentheses -> "Introduction (18 minutes)"
  const parenMatch = /^(.*?)\s*\(([^()]{1,24})\)\s*$/.exec(trimmed);
  if (parenMatch) {
    const mins = parseDurationToken(parenMatch[2]);
    if (mins !== null && parenMatch[1].trim()) {
      return {
        title: parenMatch[1].trim(),
        duration: mins,
        durationKnown: true,
      };
    }
  }

  // Pattern 2: trailing square brackets -> "Loops [35m]"
  const bracketMatch = /^(.*?)\s*\[([^\[\]]{1,24})\]\s*$/.exec(trimmed);
  if (bracketMatch) {
    const mins = parseDurationToken(bracketMatch[2]);
    if (mins !== null && bracketMatch[1].trim()) {
      return {
        title: bracketMatch[1].trim(),
        duration: mins,
        durationKnown: true,
      };
    }
  }

  // Pattern 3: trailing dash/pipe separator -> "Arrays — 25 min"
  const sepMatch = /^(.*?)\s*(?:—|–|-|\|)\s*([0-9a-z\s]{1,24})\s*$/i.exec(
    trimmed,
  );
  if (sepMatch) {
    const mins = parseDurationToken(sepMatch[2]);
    if (mins !== null && sepMatch[1].trim()) {
      return {
        title: sepMatch[1].trim(),
        duration: mins,
        durationKnown: true,
      };
    }
  }

  return { title: trimmed, duration: 0, durationKnown: false };
}

function isAllCapsHeading(text: string): boolean {
  if (text.length < 3 || text.length > 80) return false;
  if (/[.!?]$/.test(text)) return false;
  if (/^https?:\/\//i.test(text)) return false;
  const letters = text.match(/[A-Za-z]/g);
  if (!letters || letters.length < 3) return false;
  return text === text.toUpperCase() && !/[a-z]/.test(text);
}

function isExplanatorySentence(text: string, indent: number): boolean {
  if (PROSE_PREFIX_PATTERN.test(text)) return true;
  if (indent > 0) return false;
  const wordCount = text.split(/\s+/).filter(Boolean).length;
  return wordCount >= 8 && /[.!?]$/.test(text);
}

function buildEmptyError(message: string): SyllabusParseResult {
  return {
    ok: false,
    error: message,
    modules: [],
    warnings: [],
    moduleCount: 0,
    lessonCount: 0,
    knownDurationCount: 0,
    unknownDurationCount: 0,
    totalKnownMinutes: 0,
    ambiguous: false,
    skippedLines: [],
  };
}

interface ClassifiedLine {
  lineNumber: number;
  indent: number;
  raw: string;
  text: string;
  kind:
    | "explicit-module"
    | "chapter"
    | "all-caps-module"
    | "numbered-item"
    | "decimal-lesson"
    | "bullet-lesson"
    | "separator"
    | "prose"
    | "plain";
  payload: string;
}

function classifyLine(rawLine: string, lineNumber: number): ClassifiedLine | null {
  const cleaned = rawLine.replace(CONTROL_CHARS_PATTERN, "");
  const text = cleaned.trim();
  if (!text) return null;

  const indent = computeIndent(cleaned);

  if (SEPARATOR_ONLY_PATTERN.test(text)) {
    return { lineNumber, indent, raw: cleaned, text, kind: "separator", payload: "" };
  }

  const mdModule = MARKDOWN_MODULE_PATTERN.exec(text);
  if (mdModule) {
    return {
      lineNumber,
      indent,
      raw: cleaned,
      text,
      kind: "explicit-module",
      payload: mdModule[1].trim(),
    };
  }

  const mdSub = MARKDOWN_SUBHEADING_PATTERN.exec(text);
  if (mdSub) {
    return {
      lineNumber,
      indent,
      raw: cleaned,
      text,
      kind: "chapter",
      payload: mdSub[1].trim(),
    };
  }

  if (EXPLICIT_MODULE_PATTERN.test(text)) {
    return {
      lineNumber,
      indent,
      raw: cleaned,
      text,
      kind: "explicit-module",
      payload: text,
    };
  }

  if (CHAPTER_HEADING_PATTERN.test(text)) {
    return {
      lineNumber,
      indent,
      raw: cleaned,
      text,
      kind: "chapter",
      payload: text,
    };
  }

  const bullet = BULLET_PATTERN.exec(text);
  if (bullet) {
    return {
      lineNumber,
      indent,
      raw: cleaned,
      text,
      kind: "bullet-lesson",
      payload: bullet[1].trim(),
    };
  }

  // Handle empty bullet marker like "-" or "*"
  if (/^[-*•+]\s*$/.test(text)) {
    return { lineNumber, indent, raw: cleaned, text, kind: "separator", payload: "" };
  }

  const decimal = DECIMAL_LESSON_PATTERN.exec(text);
  if (decimal) {
    return {
      lineNumber,
      indent,
      raw: cleaned,
      text,
      kind: "decimal-lesson",
      payload: decimal[2].trim(),
    };
  }

  const numbered = NUMBERED_ITEM_PATTERN.exec(text);
  if (numbered) {
    return {
      lineNumber,
      indent,
      raw: cleaned,
      text,
      kind: "numbered-item",
      payload: numbered[2].trim(),
    };
  }

  if (isAllCapsHeading(text)) {
    return {
      lineNumber,
      indent,
      raw: cleaned,
      text,
      kind: "all-caps-module",
      payload: text,
    };
  }

  if (isExplanatorySentence(text, indent)) {
    return {
      lineNumber,
      indent,
      raw: cleaned,
      text,
      kind: "prose",
      payload: text,
    };
  }

  return {
    lineNumber,
    indent,
    raw: cleaned,
    text,
    kind: "plain",
    payload: text,
  };
}

/**
 * Deterministically parses pasted plain-text curriculum outlines into
 * CourseTrack module and lesson drafts with explicit warnings and zero
 * fabricated titles or durations.
 */
export function parseSyllabusText(rawInput: string): SyllabusParseResult {
  if (typeof rawInput !== "string") {
    return buildEmptyError("Paste your syllabus text before parsing.");
  }

  if (rawInput.length > MAX_SYLLABUS_CHARS) {
    return buildEmptyError(
      `Syllabus text exceeds the ${MAX_SYLLABUS_CHARS.toLocaleString()} character limit.`,
    );
  }

  const normalized = rawInput.replace(/\r\n?/g, "\n");
  if (!normalized.trim()) {
    return buildEmptyError("Paste your syllabus text before parsing.");
  }

  const rawLines = normalized.split("\n");
  const warnings: SyllabusParseWarning[] = [];
  const skippedLines: string[] = [];

  let linesToProcess = rawLines;
  if (rawLines.length > MAX_SYLLABUS_LINES) {
    linesToProcess = rawLines.slice(0, MAX_SYLLABUS_LINES);
    warnings.push({
      code: "TRUNCATED_LIMIT",
      message: `Input exceeded ${MAX_SYLLABUS_LINES} lines; only the first ${MAX_SYLLABUS_LINES} lines were parsed.`,
    });
  }

  const classified: ClassifiedLine[] = [];
  for (let i = 0; i < linesToProcess.length; i += 1) {
    const entry = classifyLine(linesToProcess[i], i + 1);
    if (entry) classified.push(entry);
  }

  if (classified.length === 0) {
    return buildEmptyError("Paste your syllabus text before parsing.");
  }

  const hasExplicitStructure = classified.some(
    (entry) =>
      entry.kind === "explicit-module" ||
      entry.kind === "all-caps-module" ||
      entry.kind === "chapter" ||
      entry.kind === "decimal-lesson" ||
      entry.kind === "bullet-lesson",
  );

  // Determine whether top-level numbered lines act as module headings
  // (true when any numbered line is followed by decimal sub-items, bullets, or deeper indentation)
  const numberedAreModules = classified.some((entry, idx) => {
    if (entry.kind !== "numbered-item") return false;
    const next = classified[idx + 1];
    if (!next) return false;
    return (
      next.kind === "decimal-lesson" ||
      next.kind === "bullet-lesson" ||
      next.indent > entry.indent
    );
  });

  const modules: ParsedSyllabusModule[] = [];
  let currentModule: ParsedSyllabusModule | null = null;
  let currentModuleIndent = 0;
  let pendingChapter: { title: string; indent: number; lineNumber: number; hasChildren: boolean } | null =
    null;
  let chapterPreservedNoted = false;
  let totalLessons = 0;
  let lessonSeq = 0;
  let moduleSeq = 0;
  let ambiguous = false;
  let moduleLimitWarned = false;
  let lessonLimitWarned = false;

  const ensureFallbackModule = (lineNumber: number): ParsedSyllabusModule => {
    if (!currentModule) {
      ambiguous = true;
      moduleSeq += 1;
      currentModule = {
        id: `parsed-mod-${moduleSeq}`,
        title: "Module 1",
        lessons: [],
        sourceLine: lineNumber,
      };
      modules.push(currentModule);
    }
    return currentModule;
  };

  const pushModule = (title: string, lineNumber: number, indent: number) => {
    flushPendingChapter();
    if (modules.length >= MAX_PARSED_MODULES) {
      if (!moduleLimitWarned) {
        moduleLimitWarned = true;
        warnings.push({
          code: "TRUNCATED_LIMIT",
          message: `Reached the ${MAX_PARSED_MODULES}-module limit; remaining headings were skipped.`,
          line: lineNumber,
        });
      }
      return;
    }
    moduleSeq += 1;
    currentModule = {
      id: `parsed-mod-${moduleSeq}`,
      title: title.trim(),
      lessons: [],
      sourceLine: lineNumber,
    };
    currentModuleIndent = indent;
    modules.push(currentModule);
  };

  const pushLesson = (rawTitle: string, lineNumber: number, chapter?: string) => {
    if (totalLessons >= MAX_PARSED_LESSONS) {
      if (!lessonLimitWarned) {
        lessonLimitWarned = true;
        warnings.push({
          code: "TRUNCATED_LIMIT",
          message: `Reached the ${MAX_PARSED_LESSONS}-lesson limit; remaining lessons were skipped.`,
          line: lineNumber,
        });
      }
      return;
    }

    const extracted = extractExplicitDuration(rawTitle);
    if (!extracted.title) {
      warnings.push({
        code: "MALFORMED_LINE",
        message: `Skipped empty or malformed lesson on line ${lineNumber}.`,
        line: lineNumber,
      });
      return;
    }

    const target = ensureFallbackModule(lineNumber);
    lessonSeq += 1;
    totalLessons += 1;
    const lessonRecord: ParsedSyllabusLesson = {
      id: `parsed-les-${lessonSeq}`,
      title: extracted.title,
      duration: extracted.duration,
      durationKnown: extracted.durationKnown,
      type: "Video",
      sourceLine: lineNumber,
    };
    if (chapter?.trim()) {
      lessonRecord.chapter = chapter.trim();
    }
    target.lessons.push(lessonRecord);
  };

  const markChapterUsed = () => {
    if (pendingChapter) {
      pendingChapter.hasChildren = true;
      if (!chapterPreservedNoted) {
        chapterPreservedNoted = true;
        warnings.push({
          code: "CHAPTERS_PRESERVED",
          message:
            "Nested chapter headings were preserved as lesson groupings inside their parent module.",
          line: pendingChapter.lineNumber,
        });
      }
    }
  };

  const flushPendingChapter = () => {
    if (pendingChapter && !pendingChapter.hasChildren) {
      pushLesson(pendingChapter.title, pendingChapter.lineNumber);
    }
    pendingChapter = null;
  };

  for (const entry of classified) {
    if (entry.kind === "separator") {
      warnings.push({
        code: "MALFORMED_LINE",
        message: `Skipped separator/empty marker on line ${entry.lineNumber}.`,
        line: entry.lineNumber,
      });
      continue;
    }

    if (entry.kind === "prose") {
      skippedLines.push(entry.text);
      warnings.push({
        code: "EXPLANATORY_LINE_SKIPPED",
        message: `Skipped explanatory line ${entry.lineNumber}: "${entry.text.slice(0, 60)}${entry.text.length > 60 ? "..." : ""}"`,
        line: entry.lineNumber,
      });
      continue;
    }

    if (entry.kind === "explicit-module" || entry.kind === "all-caps-module") {
      pushModule(entry.payload, entry.lineNumber, entry.indent);
      continue;
    }

    if (entry.kind === "chapter") {
      flushPendingChapter();
      if (!currentModule) {
        pushModule(entry.payload, entry.lineNumber, entry.indent);
      } else {
        pendingChapter = {
          title: entry.payload,
          indent: entry.indent,
          lineNumber: entry.lineNumber,
          hasChildren: false,
        };
      }
      continue;
    }

    if (entry.kind === "numbered-item") {
      if (numberedAreModules) {
        pushModule(entry.payload, entry.lineNumber, entry.indent);
      } else {
        if (pendingChapter && entry.indent > pendingChapter.indent) {
          markChapterUsed();
          pushLesson(entry.payload, entry.lineNumber, pendingChapter.title);
        } else {
          if (pendingChapter) flushPendingChapter();
          pushLesson(entry.payload, entry.lineNumber);
        }
      }
      continue;
    }

    if (entry.kind === "decimal-lesson" || entry.kind === "bullet-lesson") {
      if (pendingChapter) {
        markChapterUsed();
        pushLesson(entry.payload, entry.lineNumber, pendingChapter.title);
      } else {
        pushLesson(entry.payload, entry.lineNumber);
      }
      continue;
    }

    // Plain line handling
    if (pendingChapter && entry.indent > pendingChapter.indent) {
      markChapterUsed();
      pushLesson(entry.payload, entry.lineNumber, pendingChapter.title);
      continue;
    }

    if (currentModule && entry.indent > currentModuleIndent) {
      flushPendingChapter();
      pushLesson(entry.payload, entry.lineNumber);
      continue;
    }

    if (pendingChapter && entry.indent <= pendingChapter.indent) {
      flushPendingChapter();
    }

    if (hasExplicitStructure && currentModule) {
      pushLesson(entry.payload, entry.lineNumber);
    } else {
      ambiguous = true;
      pushLesson(entry.payload, entry.lineNumber);
    }
  }

  flushPendingChapter();

  // Drop empty modules without inventing placeholder lessons
  const nonEmptyModules: ParsedSyllabusModule[] = [];
  for (const mod of modules) {
    if (mod.lessons.length === 0) {
      warnings.push({
        code: "EMPTY_MODULE_SKIPPED",
        message: `Skipped empty module "${mod.title}" (no lessons found).`,
        line: mod.sourceLine,
      });
    } else {
      nonEmptyModules.push(mod);
    }
  }

  if (nonEmptyModules.length === 0) {
    return {
      ok: false,
      error:
        "No valid lessons were found in the pasted text. Check the formatting examples and try again.",
      modules: [],
      warnings,
      moduleCount: 0,
      lessonCount: 0,
      knownDurationCount: 0,
      unknownDurationCount: 0,
      totalKnownMinutes: 0,
      ambiguous: true,
      skippedLines,
    };
  }

  // Detect duplicate module headings and duplicate lesson names within a module
  const seenModules = new Set<string>();
  for (const mod of nonEmptyModules) {
    const modKey = mod.title.toLowerCase();
    if (seenModules.has(modKey)) {
      warnings.push({
        code: "DUPLICATE_HEADING",
        message: `Duplicate module heading detected: "${mod.title}". Review before importing.`,
        line: mod.sourceLine,
      });
    } else {
      seenModules.add(modKey);
    }

    const seenLessons = new Set<string>();
    for (const lesson of mod.lessons) {
      const lessonKey = lesson.title.toLowerCase();
      if (seenLessons.has(lessonKey)) {
        warnings.push({
          code: "DUPLICATE_HEADING",
          message: `Duplicate lesson "${lesson.title}" inside "${mod.title}". Review before importing.`,
          line: lesson.sourceLine,
        });
      } else {
        seenLessons.add(lessonKey);
      }
    }
  }

  if (ambiguous) {
    warnings.unshift({
      code: "AMBIGUOUS_STRUCTURE",
      message:
        "The pasted outline format was ambiguous. Items were preserved in an editable section — review module and lesson names before confirming.",
    });
  }

  const allLessons = nonEmptyModules.flatMap((mod) => mod.lessons);
  const knownDurationCount = allLessons.filter((l) => l.durationKnown).length;
  const unknownDurationCount = allLessons.length - knownDurationCount;
  const totalKnownMinutes = allLessons.reduce(
    (sum, lesson) => sum + (lesson.durationKnown ? lesson.duration : 0),
    0,
  );

  return {
    ok: true,
    modules: nonEmptyModules,
    warnings,
    moduleCount: nonEmptyModules.length,
    lessonCount: allLessons.length,
    knownDurationCount,
    unknownDurationCount,
    totalKnownMinutes,
    ambiguous,
    skippedLines,
  };
}
