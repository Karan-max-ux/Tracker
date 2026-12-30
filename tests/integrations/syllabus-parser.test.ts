import { describe, expect, it } from "vitest";
import { computeAnalyticsSnapshot } from "@/lib/analytics-service";
import { createCourseRecord } from "@/lib/course-service";
import {
  MAX_SYLLABUS_CHARS,
  MAX_SYLLABUS_LINES,
  extractExplicitDuration,
  parseSyllabusText,
} from "@/lib/integrations/syllabus-parser";
import {
  detectCoursePlatformUrl,
  findDuplicateCourse,
} from "@/lib/integrations/url-detector";
import { createDefaultPreferencesConfig } from "@/lib/preferences-service";

const SIGMA_8_URL =
  "https://www.apnacollege.in/path-player?courseid=sigma-8&unit=68319b01405b77fb54006b75Unit";

describe("extractExplicitDuration", () => {
  it("extracts unambiguous trailing durations in supported formats", () => {
    expect(extractExplicitDuration("Arrays — 25 min")).toEqual({
      title: "Arrays",
      duration: 25,
      durationKnown: true,
    });
    expect(extractExplicitDuration("Introduction (18 minutes)")).toEqual({
      title: "Introduction",
      duration: 18,
      durationKnown: true,
    });
    expect(extractExplicitDuration("Loops [35m]")).toEqual({
      title: "Loops",
      duration: 35,
      durationKnown: true,
    });
    expect(extractExplicitDuration("Dynamic Programming - 1h 20m")).toEqual({
      title: "Dynamic Programming",
      duration: 80,
      durationKnown: true,
    });
    expect(extractExplicitDuration("Graphs | 2 hours")).toEqual({
      title: "Graphs",
      duration: 120,
      durationKnown: true,
    });
  });

  it("never treats chapter numbers, bare numbers, or arbitrary digits as durations", () => {
    for (const title of [
      "Chapter 2: Control Flow",
      "Lesson 12",
      "Java 8 Features",
      "Sigma 8 Orientation",
      "React 19 Overview",
      "Top 10 Interview Questions",
      "Operators",
    ]) {
      expect(extractExplicitDuration(title)).toEqual({
        title,
        duration: 0,
        durationKnown: false,
      });
    }
  });
});

describe("parseSyllabusText — supported formats", () => {
  it("parses Example A (Module + nested Chapter + indented lessons) without inventing titles", () => {
    const input = `Module 1: Java Basics
  Chapter 1: Introduction
    Variables
    Data Types
    Operators
  Chapter 2: Control Flow
    If Else
    Loops

Module 2: Object Oriented Programming
  Chapter 1: Classes and Objects
    Constructors
    Inheritance`;

    const result = parseSyllabusText(input);
    expect(result.ok).toBe(true);
    expect(result.ambiguous).toBe(false);
    expect(result.moduleCount).toBe(2);
    expect(result.lessonCount).toBe(7);
    expect(result.knownDurationCount).toBe(0);
    expect(result.unknownDurationCount).toBe(7);
    expect(result.totalKnownMinutes).toBe(0);
    expect(result.modules[0].title).toBe("Module 1: Java Basics");
    expect(result.modules[0].lessons.map((l) => l.title)).toEqual([
      "Variables",
      "Data Types",
      "Operators",
      "If Else",
      "Loops",
    ]);
    expect(result.modules[1].title).toBe("Module 2: Object Oriented Programming");
    expect(result.modules[1].lessons.map((l) => l.title)).toEqual([
      "Constructors",
      "Inheritance",
    ]);
    expect(
      result.warnings.some((w) => w.code === "CHAPTERS_PRESERVED"),
    ).toBe(true);
    expect(result.modules[0].lessons.map((l) => l.chapter)).toEqual([
      "Chapter 1: Introduction",
      "Chapter 1: Introduction",
      "Chapter 1: Introduction",
      "Chapter 2: Control Flow",
      "Chapter 2: Control Flow",
    ]);
    expect(result.modules[1].lessons.map((l) => l.chapter)).toEqual([
      "Chapter 1: Classes and Objects",
      "Chapter 1: Classes and Objects",
    ]);
  });

  it("parses Example B (numbered modules + decimal lessons) preserving order and durations", () => {
    const input = `1. Java Basics
   1.1 Introduction (18 minutes)
   1.2 Variables — 25 min
   1.3 Data Types

2. DSA
   2.1 Arrays [35m]
   2.2 Strings
   2.3 Linked Lists - 1h 10m`;

    const result = parseSyllabusText(input);
    expect(result.ok).toBe(true);
    expect(result.ambiguous).toBe(false);
    expect(result.moduleCount).toBe(2);
    expect(result.lessonCount).toBe(6);
    expect(result.knownDurationCount).toBe(4);
    expect(result.unknownDurationCount).toBe(2);
    expect(result.totalKnownMinutes).toBe(18 + 25 + 35 + 70);
    expect(result.modules.map((m) => m.title)).toEqual(["Java Basics", "DSA"]);
    expect(result.modules[0].lessons.map((l) => l.title)).toEqual([
      "Introduction",
      "Variables",
      "Data Types",
    ]);
    expect(result.modules[1].lessons.map((l) => l.duration)).toEqual([
      35, 0, 70,
    ]);
  });

  it("parses Example C (ALL-CAPS headings + bullets) and ignores blank lines", () => {
    const input = `JAVA BASICS

- Introduction
- Variables — 15 min
- Data Types

DATA STRUCTURES
* Arrays
* Strings
• Linked Lists [30m]`;

    const result = parseSyllabusText(input);
    expect(result.ok).toBe(true);
    expect(result.moduleCount).toBe(2);
    expect(result.lessonCount).toBe(6);
    expect(result.modules[0].title).toBe("JAVA BASICS");
    expect(result.modules[1].title).toBe("DATA STRUCTURES");
    expect(result.totalKnownMinutes).toBe(45);
  });

  it("handles mixed formatting, inconsistent tab/space indentation, and skips prose/separators", () => {
    const input = `Note: This batch covers DSA and full-stack web development end to end.
# Module 1: Foundations
\t- Setup & JDK — 20 min
    - First Program
---
This explanatory paragraph explains how alternate-day lecture releases work across the program.

## Module 2: Practice
-
  1.1 Problem Solving (40m)
  1.2 Complexity Analysis`;

    const result = parseSyllabusText(input);
    expect(result.ok).toBe(true);
    expect(result.moduleCount).toBe(2);
    expect(result.lessonCount).toBe(4);
    expect(result.skippedLines).toHaveLength(2);
    expect(
      result.warnings.some((w) => w.code === "EXPLANATORY_LINE_SKIPPED"),
    ).toBe(true);
    expect(result.warnings.some((w) => w.code === "MALFORMED_LINE")).toBe(true);
  });
});

describe("parseSyllabusText — edge cases & limits", () => {
  it("rejects empty and whitespace-only input cleanly", () => {
    expect(parseSyllabusText("").ok).toBe(false);
    expect(parseSyllabusText("   \n\t\n  ").ok).toBe(false);
  });

  it("rejects input exceeding MAX_SYLLABUS_CHARS and truncates beyond MAX_SYLLABUS_LINES", () => {
    const oversized = "a".repeat(MAX_SYLLABUS_CHARS + 1);
    const resOver = parseSyllabusText(oversized);
    expect(resOver.ok).toBe(false);
    expect(resOver.error).toContain("50,000");

    const manyLines = [
      "Module 1: Long",
      ...Array.from(
        { length: MAX_SYLLABUS_LINES + 10 },
        (_, i) => `- Lesson ${i + 1}`,
      ),
    ].join("\n");
    const resLines = parseSyllabusText(manyLines);
    expect(resLines.ok).toBe(true);
    expect(
      resLines.warnings.some((w) => w.code === "TRUNCATED_LIMIT"),
    ).toBe(true);
  });

  it("skips empty modules without fabricating placeholder lessons", () => {
    const input = `Module 1: Empty Module

Module 2: Real Module
- Actual Lesson`;

    const result = parseSyllabusText(input);
    expect(result.ok).toBe(true);
    expect(result.moduleCount).toBe(1);
    expect(result.modules[0].title).toBe("Module 2: Real Module");
    expect(
      result.warnings.some((w) => w.code === "EMPTY_MODULE_SKIPPED"),
    ).toBe(true);
  });

  it("warns on duplicate module and lesson headings without silently deleting them", () => {
    const input = `Module 1: Basics
- Arrays
- Arrays

Module 1: Basics
- Strings`;

    const result = parseSyllabusText(input);
    expect(result.ok).toBe(true);
    expect(result.moduleCount).toBe(2);
    expect(result.lessonCount).toBe(3);
    const dupWarnings = result.warnings.filter(
      (w) => w.code === "DUPLICATE_HEADING",
    );
    expect(dupWarnings.length).toBeGreaterThanOrEqual(2);
  });

  it("marks flat ambiguous lines clearly and preserves every line for user editing", () => {
    const input = `Intro
Variables
Loops`;

    const result = parseSyllabusText(input);
    expect(result.ok).toBe(true);
    expect(result.ambiguous).toBe(true);
    expect(result.moduleCount).toBe(1);
    expect(result.modules[0].lessons.map((l) => l.title)).toEqual([
      "Intro",
      "Variables",
      "Loops",
    ]);
    expect(
      result.warnings.some((w) => w.code === "AMBIGUOUS_STRUCTURE"),
    ).toBe(true);
  });

  it("fails gracefully when input contains only malformed separators", () => {
    const result = parseSyllabusText("---\n***\n-\n====");
    expect(result.ok).toBe(false);
    expect(result.moduleCount).toBe(0);
    expect(result.lessonCount).toBe(0);
  });
});

describe("syllabus import → CourseTrack integration & analytics regression", () => {
  it("creates Apna College course cleanly with unknown durations, order preserved, duplicate blocking, and safe analytics", () => {
    const parsed = parseSyllabusText(`Module 1: Java Basics
  1.1 Variables — 20 min
  1.2 Data Types

Module 2: DSA
  2.1 Arrays (40 minutes)`);

    expect(parsed.ok).toBe(true);

    const course = createCourseRecord(
      {
        title: "Sigma 8",
        description: "Imported via deterministic syllabus parser",
        platform: "Apna College",
        courseUrl: SIGMA_8_URL,
        modules: parsed.modules.map((mod) => ({
          title: mod.title,
          lessons: mod.lessons.map((lesson) => ({
            title: lesson.title,
            duration: lesson.durationKnown ? lesson.duration : 0,
            durationKnown: lesson.durationKnown,
            type: lesson.type,
          })),
        })),
      },
      [],
    );

    expect(course.platform).toBe("Apna College");
    expect(course.title).toBe("Sigma 8");
    expect(course.courseUrl).toBe(SIGMA_8_URL);
    expect(course.modules).toHaveLength(2);
    expect(course.modules[0].lessons).toHaveLength(2);
    expect(course.modules[1].lessons).toHaveLength(1);
    expect(course.totalDuration).toBe(60);
    expect(course.completedDuration).toBe(0);
    expect(course.progress).toBe(0);
    expect(
      course.modules.flatMap((m) => m.lessons).every((l) => !l.completed),
    ).toBe(true);
    expect(course.modules[0].lessons[1].durationKnown).toBe(false);

    // Duplicate prevention across unit IDs
    const dupCheck = detectCoursePlatformUrl(
      "https://apnacollege.in/path-player?courseid=sigma-8&unit=OTHERUNIT",
    );
    expect(dupCheck.valid).toBe(true);
    if (dupCheck.valid) {
      expect(findDuplicateCourse(dupCheck, [course])?.courseId).toBe(course.id);
    }

    // Analytics regression: zero NaN/Infinity with unknown-duration lessons
    const snapshot = computeAnalyticsSnapshot({
      courses: [course],
      tasks: [],
      sessions: [],
      preferences: createDefaultPreferencesConfig(),
      timeframe: "30d",
      todayDate: "2026-12-30",
    });
    expect(snapshot.isReady).toBe(true);
    expect(Number.isFinite(snapshot.overallCourseProgress ?? 0)).toBe(true);
    expect(snapshot.courseCompletions[0]).toMatchObject({
      courseId: course.id,
      totalDuration: 60,
      completedDuration: 0,
      totalLessons: 3,
      completedLessons: 0,
      progress: 0,
    });
  });
});

describe("chapter hierarchy preservation (Option D)", () => {
  const CHAPTER_EXAMPLE = `Module 1: Java Basics
  Chapter 1: Introduction
    Variables — 20 min
    Data Types — 15 min
    Operators
  Chapter 2: Control Flow
    If Else — 25 min
    Loops — 35 min

Module 2: DSA
  Chapter 1: Arrays
    Array Introduction — 30 min
    Array Operations
  Chapter 2: Strings
    String Basics — 20 min`;

  it("preserves 2 modules, 4 chapter titles, 8 exact lesson titles, 6 known durations (145m), and 2 unknown durations", () => {
    const parsed = parseSyllabusText(CHAPTER_EXAMPLE);
    expect(parsed.ok).toBe(true);
    expect(parsed.ambiguous).toBe(false);
    expect(parsed.moduleCount).toBe(2);
    expect(parsed.lessonCount).toBe(8);
    expect(parsed.knownDurationCount).toBe(6);
    expect(parsed.unknownDurationCount).toBe(2);
    expect(parsed.totalKnownMinutes).toBe(145);

    expect(parsed.modules.map((m) => m.title)).toEqual([
      "Module 1: Java Basics",
      "Module 2: DSA",
    ]);

    const allLessons = parsed.modules.flatMap((m) => m.lessons);
    expect(allLessons.map((l) => l.title)).toEqual([
      "Variables",
      "Data Types",
      "Operators",
      "If Else",
      "Loops",
      "Array Introduction",
      "Array Operations",
      "String Basics",
    ]);

    const uniqueChapters = Array.from(
      new Set(allLessons.map((l) => l.chapter).filter(Boolean)),
    );
    expect(uniqueChapters).toEqual([
      "Chapter 1: Introduction",
      "Chapter 2: Control Flow",
      "Chapter 1: Arrays",
      "Chapter 2: Strings",
    ]);

    expect(parsed.modules[0].lessons.map((l) => l.chapter)).toEqual([
      "Chapter 1: Introduction",
      "Chapter 1: Introduction",
      "Chapter 1: Introduction",
      "Chapter 2: Control Flow",
      "Chapter 2: Control Flow",
    ]);
    expect(parsed.modules[1].lessons.map((l) => l.chapter)).toEqual([
      "Chapter 1: Arrays",
      "Chapter 1: Arrays",
      "Chapter 2: Strings",
    ]);

    expect(parsed.modules[0].lessons.map((l) => [l.duration, l.durationKnown])).toEqual([
      [20, true],
      [15, true],
      [0, false],
      [25, true],
      [35, true],
    ]);
    expect(parsed.modules[1].lessons.map((l) => [l.duration, l.durationKnown])).toEqual([
      [30, true],
      [0, false],
      [20, true],
    ]);
    expect(
      parsed.warnings.some((w) => w.code === "CHAPTERS_PRESERVED"),
    ).toBe(true);
  });

  it("does not assign chapter metadata to lessons parsed outside a chapter", () => {
    const parsed = parseSyllabusText(`Module 1: Intro
  Welcome — 10 min
  Chapter 1: Setup
    Install JDK — 15 min`);

    expect(parsed.ok).toBe(true);
    expect(parsed.modules[0].lessons[0].chapter).toBeUndefined();
    expect(parsed.modules[0].lessons[1].chapter).toBe("Chapter 1: Setup");
  });

  it("persists chapter metadata across createCourseRecord and JSON reload without affecting existing chapter-less courses", () => {
    const parsed = parseSyllabusText(CHAPTER_EXAMPLE);
    const imported = createCourseRecord(
      {
        title: "Sigma 8",
        description: "With chapters",
        platform: "Apna College",
        courseUrl: SIGMA_8_URL,
        modules: parsed.modules.map((mod) => ({
          title: mod.title,
          lessons: mod.lessons.map((lesson) => ({
            title: lesson.title,
            chapter: lesson.chapter,
            duration: lesson.durationKnown ? lesson.duration : 0,
            durationKnown: lesson.durationKnown,
            type: lesson.type,
          })),
        })),
      },
      [],
    );

    const legacy = createCourseRecord(
      {
        title: "Legacy Course",
        description: "No chapters",
        platform: "Other",
        modules: [
          {
            title: "Module 1",
            lessons: [{ title: "Lesson A", duration: 30, type: "Video" }],
          },
        ],
      },
      [imported],
    );

    // Simulate localStorage save + reload
    const reloaded = JSON.parse(JSON.stringify([imported, legacy]));
    const reloadedImported = reloaded[0];
    const reloadedLegacy = reloaded[1];

    expect(reloadedImported.totalDuration).toBe(145);
    expect(reloadedImported.modules).toHaveLength(2);
    expect(reloadedImported.modules[0].lessons[2].chapter).toBe(
      "Chapter 1: Introduction",
    );
    expect(reloadedImported.modules[0].lessons[2].durationKnown).toBe(false);
    expect(reloadedImported.modules[0].lessons[3].chapter).toBe(
      "Chapter 2: Control Flow",
    );
    expect(reloadedImported.modules[1].lessons[1].chapter).toBe(
      "Chapter 1: Arrays",
    );
    expect(reloadedImported.modules[1].lessons[2].chapter).toBe(
      "Chapter 2: Strings",
    );

    // Legacy course remains unchanged with no chapter field
    expect(reloadedLegacy.modules[0].lessons[0].chapter).toBeUndefined();
    expect(reloadedLegacy.totalDuration).toBe(30);

    // Analytics & progress calculations stay identical
    const snapshot = computeAnalyticsSnapshot({
      courses: reloaded,
      tasks: [],
      sessions: [],
      preferences: createDefaultPreferencesConfig(),
      timeframe: "30d",
      todayDate: "2026-12-30",
    });
    expect(snapshot.isReady).toBe(true);
    expect(snapshot.courseCompletions).toHaveLength(2);
    expect(snapshot.courseCompletions.find((c) => c.courseId === reloadedImported.id)).toMatchObject({
      totalDuration: 145,
      totalLessons: 8,
      progress: 0,
    });
  });

  it("supports renaming a consecutive chapter group and preserves chapter when reordering lessons", () => {
    const parsed = parseSyllabusText(CHAPTER_EXAMPLE);
    const mod1Lessons = [...parsed.modules[0].lessons];

    // Rename Chapter 1: Introduction (indices 0..2) -> "Chapter 1: Java Intro"
    const renamed = mod1Lessons.map((lesson, idx) =>
      idx >= 0 && idx < 3
        ? { ...lesson, chapter: "Chapter 1: Java Intro" }
        : lesson,
    );
    expect(renamed.slice(0, 3).every((l) => l.chapter === "Chapter 1: Java Intro")).toBe(true);
    expect(renamed.slice(3).every((l) => l.chapter === "Chapter 2: Control Flow")).toBe(true);

    // Reorder lesson index 2 ("Operators") down one position across boundary
    const reordered = [...renamed];
    const [moved] = reordered.splice(2, 1);
    reordered.splice(3, 0, moved);
    expect(reordered[3]).toMatchObject({
      title: "Operators",
      chapter: "Chapter 1: Java Intro",
    });
    expect(reordered[2]).toMatchObject({
      title: "If Else",
      chapter: "Chapter 2: Control Flow",
    });
  });
});
