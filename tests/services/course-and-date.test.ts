import { describe, expect, it } from "vitest";
import {
  calculateCourseStats,
  calculateModuleStats,
  computeUpcomingCourseDeadlines,
  createCourseRecord,
  updateCourseInList,
} from "@/lib/course-service";
import {
  DEFAULT_TARGET_DATE_OFFSET_DAYS,
  addLocalDays,
  getDefaultTargetDate,
  getLocalDateString,
  isValidDateString,
} from "@/lib/date";
import {
  detectCoursePlatformUrl,
  findDuplicateCourse,
  findDuplicateOnCourseEdit,
} from "@/lib/integrations/url-detector";

describe("default target date", () => {
  it("computes today + 30 local calendar days", () => {
    expect(DEFAULT_TARGET_DATE_OFFSET_DAYS).toBe(30);
    const base = new Date(2026, 11, 31, 23, 55); // Dec 31, 2026 23:55 local
    expect(getDefaultTargetDate(base)).toBe("2027-01-30");
  });

  it("handles month, year, and leap-year boundaries using local dates", () => {
    expect(getDefaultTargetDate(new Date(2026, 0, 15, 0, 5))).toBe(
      "2026-02-14",
    );
    expect(getDefaultTargetDate(new Date(2024, 1, 1, 12, 0))).toBe(
      "2024-03-02",
    ); // 2024 is leap year (Feb has 29 days)
    expect(getDefaultTargetDate(new Date(2025, 1, 1, 12, 0))).toBe(
      "2025-03-03",
    ); // 2025 non-leap year (Feb has 28 days)
  });

  it("uses local date components rather than UTC day shifts", () => {
    const base = new Date(2026, 5, 1, 0, 1);
    expect(getDefaultTargetDate(base)).toBe(
      addLocalDays(getLocalDateString(base), 30),
    );
    expect(isValidDateString(getDefaultTargetDate(base))).toBe(true);
  });

  it("sets default target date on new courses while preserving explicit dates", () => {
    const createdDefault = createCourseRecord(
      {
        title: "Default Target Course",
        description: "Uses dynamic default date",
        platform: "YouTube",
      },
      [],
    );
    expect(createdDefault.targetDate).toBe(getDefaultTargetDate());

    const createdExplicit = createCourseRecord(
      {
        title: "Explicit Target Course",
        description: "Preserves chosen date",
        platform: "YouTube",
        targetDate: "2028-06-15",
      },
      [],
    );
    expect(createdExplicit.targetDate).toBe("2028-06-15");
  });
});

describe("course editing and duplicate URL checks", () => {
  it("updates category, priority, targetDate, and pause/unpause status cleanly", () => {
    const course = createCourseRecord(
      {
        title: "DSA Course",
        description: "Algorithms",
        platform: "Apna College",
        courseUrl:
          "https://www.apnacollege.in/path-player?courseid=sigma-8&unit=u1",
        modules: [
          {
            title: "Module 1",
            lessons: [
              { title: "Arrays", duration: 30, durationKnown: true },
              { title: "Strings", duration: 30, durationKnown: true },
            ],
          },
        ],
      },
      [],
    );

    const pausedList = updateCourseInList([course], course.id, {
      category: "Interview Prep",
      priority: "Urgent",
      targetDate: "2027-04-01",
      status: "Paused",
    });
    expect(pausedList[0].category).toBe("Interview Prep");
    expect(pausedList[0].priority).toBe("Urgent");
    expect(pausedList[0].targetDate).toBe("2027-04-01");
    expect(pausedList[0].status).toBe("Paused");

    // Unpausing via automatic status restores Not Started (0 completed)
    const activeAgain = updateCourseInList(pausedList, course.id, {
      status: "Not Started",
    });
    expect(activeAgain[0].status).toBe("Not Started");

    // Partial lesson completion derives In Progress when unpaused
    const partiallyDone = {
      ...pausedList[0],
      modules: [
        {
          ...pausedList[0].modules[0],
          lessons: [
            { ...pausedList[0].modules[0].lessons[0], completed: true },
            pausedList[0].modules[0].lessons[1],
          ],
        },
      ],
    };
    const resumed = updateCourseInList([partiallyDone], course.id, {
      status: "In Progress",
    });
    expect(resumed[0].status).toBe("In Progress");
  });

  it("ignores non-finite or negative totalDuration patches on lesson-free courses", () => {
    const course = createCourseRecord(
      {
        title: "Self Paced",
        description: "No lessons yet",
        platform: "Other",
        estimatedHours: 5,
      },
      [],
    );
    expect(course.totalDuration).toBe(300);

    expect(
      updateCourseInList([course], course.id, { totalDuration: Number.NaN })[0]
        .totalDuration,
    ).toBe(300);
    expect(
      updateCourseInList([course], course.id, {
        totalDuration: Number.POSITIVE_INFINITY,
      })[0].totalDuration,
    ).toBe(300);
    expect(
      updateCourseInList([course], course.id, { totalDuration: -120 })[0]
        .totalDuration,
    ).toBe(300);
    expect(
      updateCourseInList([course], course.id, { totalDuration: 420 })[0]
        .totalDuration,
    ).toBe(420);
  });

  it("blocks duplicate URLs across other courses while allowing a course's own URL", () => {
    const courseA = createCourseRecord(
      {
        title: "Course A",
        description: "First",
        platform: "YouTube",
        courseUrl:
          "https://www.youtube.com/playlist?list=PLillGF-RfqbY3c2r0htQyVbDJJoBFE6Rb",
      },
      [],
    );
    const courseB = createCourseRecord(
      {
        title: "Course B",
        description: "Second",
        platform: "YouTube",
        courseUrl:
          "https://www.youtube.com/playlist?list=PLu0W_9lII9agiCUZYRsvtGTXdxkzPyItg",
      },
      [courseA],
    );

    const selfUrl = detectCoursePlatformUrl(
      "https://youtube.com/playlist?list=PLillGF-RfqbY3c2r0htQyVbDJJoBFE6Rb&si=abc",
    );
    expect(selfUrl.valid).toBe(true);
    if (selfUrl.valid) {
      expect(
        findDuplicateCourse(
          selfUrl,
          [courseA, courseB].filter((c) => c.id !== courseA.id),
        ),
      ).toBeNull();

      const clash = findDuplicateCourse(
        selfUrl,
        [courseA, courseB].filter((c) => c.id !== courseB.id),
      );
      expect(clash?.courseId).toBe(courseA.id);
    }
  });

  it("allows editing priority when two courses share a URL, while blocking changes to another course URL", () => {
    const sharedUrl = "https://www.udemy.com/course/shared-example/";
    const courseA = createCourseRecord(
      {
        title: "Shared A",
        description: "First shared URL course",
        platform: "Udemy",
        courseUrl: sharedUrl,
        priority: "Low",
      },
      [],
    );
    const courseB = createCourseRecord(
      {
        title: "Shared B",
        description: "Second shared URL course",
        platform: "Udemy",
        courseUrl: sharedUrl,
        priority: "Medium",
      },
      [courseA],
    );
    const courseC = createCourseRecord(
      {
        title: "Distinct C",
        description: "Different URL course",
        platform: "YouTube",
        courseUrl:
          "https://www.youtube.com/playlist?list=PLu0W_9lII9agiCUZYRsvtGTXdxkzPyItg",
        priority: "Medium",
      },
      [courseA, courseB],
    );
    const allCourses = [courseA, courseB, courseC];

    // Leaving URL unchanged skips duplicate check even though courseB shares the URL
    expect(
      findDuplicateOnCourseEdit(sharedUrl, courseA.courseUrl, courseA.id, allCourses),
    ).toBeNull();
    const updated = updateCourseInList(allCourses, courseA.id, {
      priority: "High",
      courseUrl: sharedUrl,
    });
    expect(updated.find((c) => c.id === courseA.id)?.priority).toBe("High");

    // Changing courseA's URL to courseC's URL (even an equivalent format) is still blocked
    const clash = findDuplicateOnCourseEdit(
      "https://youtube.com/playlist?list=PLu0W_9lII9agiCUZYRsvtGTXdxkzPyItg&si=xyz",
      courseA.courseUrl,
      courseA.id,
      allCourses,
    );
    expect(clash?.courseId).toBe(courseC.id);
  });

  it("excludes unknown lesson durations from stats and handles deadline boundaries", () => {
    const course = createCourseRecord(
      {
        title: "Unknown Mix",
        description: "Test unknown durations",
        platform: "Apna College",
        targetDate: "2027-01-01",
        modules: [
          {
            title: "M1",
            lessons: [
              { title: "L1", duration: 30, durationKnown: true },
              { title: "L2", duration: 0, durationKnown: false },
            ],
          },
        ],
      },
      [],
    );
    expect(calculateModuleStats(course.modules[0]).totalMinutes).toBe(30);
    expect(calculateModuleStats(course.modules[0]).unknownDurationCount).toBe(1);
    expect(calculateCourseStats(course.modules).totalDuration).toBe(30);

    const allUnknownMod = {
      id: "m-u",
      title: "Unknown Only",
      order: 0,
      lessons: [
        {
          id: "l-u",
          title: "U1",
          duration: 0,
          durationKnown: false,
          completed: false,
          completedAt: null,
          type: "Video" as const,
        },
      ],
    };
    expect(calculateModuleStats(allUnknownMod).durationLabel).toBe(
      "Duration unknown",
    );

    const expired = { ...course, id: "exp", targetDate: "2026-12-30" };
    const dueToday = { ...course, id: "today", targetDate: "2026-12-31" };
    const dueDay30 = { ...course, id: "d30", targetDate: "2027-01-30" };
    const dueDay31 = { ...course, id: "d31", targetDate: "2027-01-31" };
    const completed = { ...course, id: "done", status: "Completed" as const };
    const deadlines = computeUpcomingCourseDeadlines(
      [expired, dueToday, dueDay30, dueDay31, completed],
      "2026-12-31",
      30,
    );
    expect(deadlines.map((d) => d.courseId)).toEqual(["today", "d30"]);
    expect(deadlines[0].daysLeft).toBe(0);
    expect(deadlines[1].daysLeft).toBe(30);
  });
});
