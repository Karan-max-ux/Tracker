import { describe, expect, it } from "vitest";
import { computeAnalyticsSnapshot } from "@/lib/analytics-service";
import { createCourseRecord } from "@/lib/course-service";
import {
  addLocalDays,
  getIntervalDurationMinutes,
  getLocalDaysUntil,
  isOvernightTimeRange,
  isValidDateString,
} from "@/lib/date";
import { createDefaultPreferencesConfig } from "@/lib/preferences-service";
import type { StudySessionRecord } from "@/types/study-session";
import type { TaskRecord } from "@/types/task";

function makeSession(
  overrides: Partial<StudySessionRecord> = {},
): StudySessionRecord {
  return {
    id: "s-1",
    title: "Study",
    date: "2026-12-29",
    startTime: "09:00",
    endTime: "10:00",
    status: "Completed",
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

function makeTask(overrides: Partial<TaskRecord> = {}): TaskRecord {
  return {
    id: "t-1",
    title: "Task",
    description: "",
    status: "Pending",
    priority: "Medium",
    dueDate: "2026-12-29",
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("date.ts DST, leap-year, and overnight math", () => {
  it("validates real calendar dates including leap years", () => {
    expect(isValidDateString("2024-02-29")).toBe(true);
    expect(isValidDateString("2025-02-29")).toBe(false);
    expect(isValidDateString("2026-13-01")).toBe(false);
    expect(isValidDateString("2026-04-31")).toBe(false);
  });

  it("handles DST transition dates without off-by-one day drift", () => {
    // US spring-forward (2026-03-08) and fall-back (2026-11-01)
    expect(addLocalDays("2026-03-07", 2)).toBe("2026-03-09");
    expect(getLocalDaysUntil("2026-03-09", "2026-03-07")).toBe(2);
    expect(addLocalDays("2026-10-31", 2)).toBe("2026-11-02");
    expect(getLocalDaysUntil("2026-11-02", "2026-10-31")).toBe(2);
  });

  it("calculates overnight interval durations across midnight", () => {
    expect(isOvernightTimeRange("23:00", "07:00")).toBe(true);
    expect(getIntervalDurationMinutes("23:00", "07:00")).toBe(480);
    expect(getIntervalDurationMinutes("09:00", "09:00")).toBe(0);
    expect(getIntervalDurationMinutes("09:00", "10:30")).toBe(90);
  });
});

describe("analytics-service edge cases", () => {
  const prefs = createDefaultPreferencesConfig();

  it("returns hydration-safe empty snapshot when todayDate is empty", () => {
    const snap = computeAnalyticsSnapshot({
      courses: [],
      tasks: [],
      sessions: [makeSession()],
      preferences: prefs,
      timeframe: "7d",
      todayDate: "",
    });
    expect(snap.isReady).toBe(false);
    expect(snap.range).toBeNull();
    expect(snap.consistencyDays).toEqual([]);
    expect(snap.summary.totalCompletedMinutes).toBe(0);
  });

  it("enforces task due-date boundaries and returns null rate when range has no tasks", () => {
    // 7d range ending 2026-12-31 => 2026-12-25 .. 2026-12-31
    const tasks = [
      makeTask({ id: "before", dueDate: "2026-12-24", status: "Completed" }),
      makeTask({ id: "start", dueDate: "2026-12-25", status: "Completed" }),
      makeTask({ id: "end", dueDate: "2026-12-31", status: "Pending" }),
      makeTask({ id: "after", dueDate: "2027-01-01", status: "Pending" }),
    ];
    const snap = computeAnalyticsSnapshot({
      courses: [],
      tasks,
      sessions: [],
      preferences: prefs,
      timeframe: "7d",
      todayDate: "2026-12-31",
    });
    expect(snap.tasks.totalInRange).toBe(2);
    expect(snap.tasks.completedInRange).toBe(1);
    expect(snap.tasks.completionRate).toBe(50);

    const emptySnap = computeAnalyticsSnapshot({
      courses: [],
      tasks: [],
      sessions: [],
      preferences: prefs,
      timeframe: "7d",
      todayDate: "2026-12-31",
    });
    expect(emptySnap.tasks.completionRate).toBeNull();
  });

  it("excludes future completed and cancelled sessions while keeping future scheduled in current week", () => {
    const sessions = [
      makeSession({ id: "hist", date: "2026-12-29", startTime: "09:00", endTime: "10:00", status: "Completed", courseId: "removed-id" }),
      makeSession({ id: "future-done", date: "2027-01-02", startTime: "09:00", endTime: "11:00", status: "Completed" }),
      makeSession({ id: "future-sched", date: "2027-01-02", startTime: "14:00", endTime: "15:00", status: "Scheduled" }),
      makeSession({ id: "cancelled", date: "2026-12-29", startTime: "15:00", endTime: "18:00", status: "Cancelled" }),
      makeSession({ id: "past-uncomp", date: "2026-12-28", startTime: "08:00", endTime: "09:00", status: "Scheduled" }),
      makeSession({ id: "today-uncomp", date: "2026-12-31", startTime: "20:00", endTime: "21:00", status: "Scheduled" }),
    ];

    const snap = computeAnalyticsSnapshot({
      courses: [],
      tasks: [],
      sessions,
      preferences: prefs,
      timeframe: "7d",
      todayDate: "2026-12-31",
    });

    expect(snap.summary.totalCompletedMinutes).toBe(60); // future-done excluded
    expect(snap.summary.weekPlannedMinutes).toBe(360); // 60 hist + 120 future-done + 60 future-sched + 60 past-uncomp + 60 today-uncomp
    expect(snap.insights.mostStudiedCourse?.title).toBe("Removed course");
    expect(snap.insights.mostStudiedCourse?.courseId).toBeNull();
    expect(snap.insights.uncompletedPastSessionsCount).toBe(1); // today-uncomp excluded

    // Future heatmap cells must be marked future with 0 minutes and level 0
    const futureCell = snap.consistencyDays.find((d) => d.date === "2027-01-02");
    expect(futureCell?.isFuture).toBe(true);
    expect(futureCell?.completedMinutes).toBe(0);
    expect(futureCell?.level).toBe(0);
  });

  it("returns null completion prediction with < 3 active days and predicts with >= 3", () => {
    const course = createCourseRecord(
      {
        title: "Forecast Target",
        description: "Course",
        platform: "YouTube",
        estimatedHours: 10,
      },
      [],
    );
    const twoDays = [
      makeSession({ id: "d1", date: "2026-12-29" }),
      makeSession({ id: "d2", date: "2026-12-30" }),
    ];
    expect(
      computeAnalyticsSnapshot({
        courses: [course],
        tasks: [],
        sessions: twoDays,
        preferences: prefs,
        timeframe: "30d",
        todayDate: "2026-12-31",
      }).insights.nextPredictedCompletion,
    ).toBeNull();

    const threeDays = [
      ...twoDays,
      makeSession({ id: "d3", date: "2026-12-31" }),
    ];
    const predicted = computeAnalyticsSnapshot({
      courses: [course],
      tasks: [],
      sessions: threeDays,
      preferences: prefs,
      timeframe: "30d",
      todayDate: "2026-12-31",
    }).insights.nextPredictedCompletion;
    expect(predicted?.courseId).toBe(course.id);
    expect(predicted?.daysRemaining).toBeGreaterThan(0);
  });
});
