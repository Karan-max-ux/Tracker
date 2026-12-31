import { describe, expect, it } from "vitest";
import { buildAssistantContext } from "@/lib/assistant-context";
import { createDefaultAvailabilityConfig } from "@/lib/availability-service";
import { createDefaultPreferencesConfig } from "@/lib/preferences-service";
import type { AnalyticsSnapshot } from "@/types/analytics";
import type { CourseRecord } from "@/types/course";
import type { StudySessionRecord } from "@/types/study-session";
import type { TaskRecord } from "@/types/task";

function makeCourse(overrides: Partial<CourseRecord> & { id: string }): CourseRecord {
  return {
    title: `Course ${overrides.id}`,
    shortTitle: `C-${overrides.id}`,
    description: "",
    category: "Programming",
    platform: "YouTube",
    courseUrl: `https://example.com/${overrides.id}`,
    thumbnail: "",
    instructor: "Instructor",
    totalDuration: 120,
    completedDuration: 30,
    progress: 25,
    status: "In Progress",
    priority: "Medium",
    targetDate: "2027-01-20",
    createdAt: "2026-12-01T00:00:00.000Z",
    icon: "code-2",
    modules: [
      {
        id: `mod-${overrides.id}`,
        title: "Module 1",
        order: 0,
        lessons: Array.from({ length: 7 }, (_, i) => ({
          id: `les-${overrides.id}-${i}`,
          title: `Lesson ${i + 1}`,
          duration: 15,
          completed: i === 0,
          completedAt: i === 0 ? "2026-12-10T10:00:00.000Z" : null,
          type: "Video" as const,
        })),
      },
    ],
    ...overrides,
  };
}

function makeTask(overrides: Partial<TaskRecord> & { id: string; dueDate: string }): TaskRecord {
  return {
    title: `Task ${overrides.id}`,
    description: "",
    status: "Pending",
    priority: "Medium",
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

function makeSession(
  overrides: Partial<StudySessionRecord> & { id: string; date: string },
): StudySessionRecord {
  return {
    title: `Session ${overrides.id}`,
    startTime: "09:00",
    endTime: "10:00",
    status: "Scheduled",
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

function makeAnalytics(overrides?: Partial<AnalyticsSnapshot>): AnalyticsSnapshot {
  return {
    range: { preset: "30d", startDate: "2026-12-02", endDate: "2026-12-31", days: 30 },
    summary: {
      totalCompletedMinutes: 600,
      rangeCompletedMinutes: 300,
      rangePlannedMinutes: 420,
      weekCompletedMinutes: 120,
      weekPlannedMinutes: 180,
      weeklyTargetPercent: 67,
      averageDailyCompletedMinutes: 40,
      activeDaysInRange: 5,
      taskCompletionRate: 75,
    },
    weeklyChart: [],
    courseCompletions: [],
    consistencyHeatmap: [],
    overallCourseProgress: 42,
    insights: {
      uncompletedPastSessionsCount: 2,
      mostStudiedCourse: { courseId: "c1", title: "Alpha", minutes: 180 },
      nextPredictedCompletion: {
        courseId: "c1",
        title: "Alpha",
        estimatedDate: "2027-01-12",
        remainingMinutes: 90,
        dailyPaceMinutes: 30,
      },
      totalActiveDays: 5,
      currentStreakDays: 3,
      longestStreakDays: 4,
    },
    ...overrides,
  } as AnalyticsSnapshot;
}

describe("buildAssistantContext", () => {
  it("handles an invalid todayDate safely without assuming server timezone", () => {
    const ctx = buildAssistantContext({
      courses: [makeCourse({ id: "c1" })],
      tasks: [makeTask({ id: "t1", dueDate: "2026-12-30" })],
      sessions: [makeSession({ id: "s1", date: "2026-12-31" })],
      availability: createDefaultAvailabilityConfig(),
      preferences: createDefaultPreferencesConfig(),
      analytics: makeAnalytics(),
      todayDate: "not-a-date",
    });

    expect(ctx.todayDate).toBe("");
    expect(ctx.tasks.overdue).toEqual([]);
    expect(ctx.tasks.today).toEqual([]);
    expect(ctx.tasks.upcoming).toEqual([]);
    expect(ctx.sessions.uncompletedPast).toEqual([]);
    expect(ctx.sessions.upcomingAndToday).toEqual([]);
    expect(ctx.availability.blockedSegmentsNext7Days).toEqual([]);
  });

  it("sorts active courses first, caps courses at 12, and caps nextLessons at 5", () => {
    const courses: CourseRecord[] = [
      makeCourse({ id: "paused-1", status: "Paused", targetDate: "2027-01-01" }),
      ...Array.from({ length: 13 }, (_, i) =>
        makeCourse({
          id: `active-${i}`,
          status: "In Progress",
          targetDate: `2027-01-${String(28 - i).padStart(2, "0")}`,
        }),
      ),
    ];

    const ctx = buildAssistantContext({
      courses,
      tasks: [],
      sessions: [],
      availability: createDefaultAvailabilityConfig(),
      preferences: createDefaultPreferencesConfig(),
      analytics: makeAnalytics(),
      todayDate: "2026-12-31",
    });

    expect(ctx.courses).toHaveLength(12);
    expect(ctx.courses.every((c) => c.status === "In Progress")).toBe(true);
    // Earliest active targetDate (2027-01-16 -> active-12) comes first
    expect(ctx.courses[0].id).toBe("active-12");
    expect(ctx.courses[0].nextLessons).toHaveLength(5);
    // Lesson 1 was completed, so nextLessons starts at Lesson 2
    expect(ctx.courses[0].nextLessons[0]).toBe("Lesson 2 (15m)");
  });

  it("buckets tasks, caps each bucket at 15, and strips orphaned courseId references", () => {
    const courses = [makeCourse({ id: "live-course", shortTitle: "Live" })];
    const tasks: TaskRecord[] = [
      ...Array.from({ length: 17 }, (_, i) =>
        makeTask({
          id: `ov-${i}`,
          dueDate: `2026-12-${String(10 + i).padStart(2, "0")}`,
          courseId: i === 0 ? "deleted-course" : "live-course",
        }),
      ),
      makeTask({ id: "td-1", dueDate: "2026-12-31", courseId: "live-course" }),
      makeTask({ id: "td-2", dueDate: "2026-12-31", courseId: "gone" }),
      makeTask({ id: "up-1", dueDate: "2027-01-05", courseId: "live-course" }),
      makeTask({ id: "up-done", dueDate: "2027-01-06", status: "Completed" }),
    ];

    const ctx = buildAssistantContext({
      courses,
      tasks,
      sessions: [],
      availability: createDefaultAvailabilityConfig(),
      preferences: createDefaultPreferencesConfig(),
      analytics: makeAnalytics(),
      todayDate: "2026-12-31",
    });

    expect(ctx.tasks.overdue).toHaveLength(15);
    expect(ctx.tasks.overdue[0].courseId).toBeUndefined();
    expect(ctx.tasks.overdue[0].courseTitle).toBeUndefined();
    expect(ctx.tasks.overdue[1].courseId).toBe("live-course");
    expect(ctx.tasks.overdue[1].courseTitle).toBe("Live");

    expect(ctx.tasks.today).toHaveLength(2);
    expect(ctx.tasks.today.find((t) => t.id === "td-2")?.courseId).toBeUndefined();

    expect(ctx.tasks.upcoming).toHaveLength(1);
    expect(ctx.tasks.upcoming[0].id).toBe("up-1");
  });

  it("excludes cancelled sessions and respects the 14-day upcoming horizon", () => {
    const courses = [makeCourse({ id: "c1", shortTitle: "Alpha" })];
    const sessions: StudySessionRecord[] = [
      makeSession({ id: "past-open", date: "2026-12-29", status: "Scheduled", courseId: "c1" }),
      makeSession({ id: "past-done", date: "2026-12-28", status: "Completed" }),
      makeSession({ id: "past-cancel", date: "2026-12-27", status: "Cancelled" }),
      makeSession({ id: "today-open", date: "2026-12-31", status: "Scheduled" }),
      makeSession({ id: "today-cancel", date: "2026-12-31", status: "Cancelled" }),
      makeSession({ id: "edge-in", date: "2027-01-14", status: "Scheduled" }),
      makeSession({ id: "edge-out", date: "2027-01-15", status: "Scheduled" }),
    ];

    const ctx = buildAssistantContext({
      courses,
      tasks: [],
      sessions,
      availability: createDefaultAvailabilityConfig(),
      preferences: createDefaultPreferencesConfig(),
      analytics: makeAnalytics(),
      todayDate: "2026-12-31",
    });

    expect(ctx.sessions.uncompletedPast.map((s) => s.id)).toEqual(["past-open"]);
    expect(ctx.sessions.uncompletedPast[0].courseTitle).toBe("Alpha");
    expect(ctx.sessions.upcomingAndToday.map((s) => s.id)).toEqual([
      "today-open",
      "edge-in",
    ]);
  });

  it("sorts weekly windows and expands overnight commitments across midnight", () => {
    const availability = createDefaultAvailabilityConfig();
    availability.weekly[0] = {
      day: "mon",
      enabled: true,
      windows: [
        { id: "w2", startTime: "18:00", endTime: "20:00" },
        { id: "w1", startTime: "07:00", endTime: "09:00" },
      ],
    };
    availability.commitments = [
      {
        id: "sleep",
        title: "Sleep",
        category: "Sleep",
        enabled: true,
        startTime: "23:00",
        endTime: "07:00",
        recurrence: "recurring",
        weekdays: ["thu"], // 2026-12-31 is Thursday
        createdAt: "2026-12-01T00:00:00.000Z",
        updatedAt: "2026-12-01T00:00:00.000Z",
      },
    ];

    const ctx = buildAssistantContext({
      courses: [],
      tasks: [],
      sessions: [],
      availability,
      preferences: createDefaultPreferencesConfig(),
      analytics: makeAnalytics({
        insights: {
          ...makeAnalytics().insights,
          mostStudiedCourse: null,
          nextPredictedCompletion: null,
        },
      }),
      todayDate: "2026-12-31",
    });

    expect(ctx.availability.hasAnyEnabledWindow).toBe(true);
    expect(ctx.availability.weekly[0].windows.map((w) => w.startTime)).toEqual([
      "07:00",
      "18:00",
    ]);

    const thu = ctx.availability.blockedSegmentsNext7Days.filter(
      (s) => s.date === "2026-12-31",
    );
    const fri = ctx.availability.blockedSegmentsNext7Days.filter(
      (s) => s.date === "2027-01-01",
    );
    expect(thu).toEqual([
      expect.objectContaining({
        title: "Sleep",
        startTime: "23:00",
        endTime: "24:00",
        startMinutes: 1380,
        endMinutes: 1440,
      }),
    ]);
    expect(fri).toEqual([
      expect.objectContaining({
        title: "Sleep",
        startTime: "00:00",
        endTime: "07:00",
        startMinutes: 0,
        endMinutes: 420,
      }),
    ]);
    expect(ctx.analytics.mostStudiedCourse).toBeNull();
    expect(ctx.analytics.nextPredictedCompletion).toBeNull();
  });
});
