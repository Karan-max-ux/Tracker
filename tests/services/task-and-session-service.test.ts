import { describe, expect, it } from "vitest";
import {
  computeWeekSummary,
  findConflictingSession,
  hasTimeOverlap,
  validateStudySessionInput,
} from "@/lib/study-session-service";
import {
  computeTaskSummary,
  createTaskRecord,
  filterAndSortTasks,
  isTaskOverdue,
  isTaskToday,
  isTaskUpcoming,
  toggleTaskCompletionInList,
  updateTaskInList,
} from "@/lib/task-service";
import type { StudySessionRecord } from "@/types/study-session";
import type { TaskRecord } from "@/types/task";

function makeTask(overrides: Partial<TaskRecord> = {}): TaskRecord {
  return {
    id: "t-1",
    title: "Practice Trees",
    description: "Binary search trees",
    status: "Pending",
    priority: "Medium",
    dueDate: "2026-12-31",
    createdAt: "2026-12-20T00:00:00.000Z",
    updatedAt: "2026-12-20T00:00:00.000Z",
    ...overrides,
  };
}

function makeSession(
  overrides: Partial<StudySessionRecord> = {},
): StudySessionRecord {
  return {
    id: "s-1",
    title: "DSA Block",
    date: "2026-12-31",
    startTime: "10:00",
    endTime: "11:30",
    status: "Scheduled",
    createdAt: "2026-12-20T00:00:00.000Z",
    updatedAt: "2026-12-20T00:00:00.000Z",
    ...overrides,
  };
}

describe("task-service date boundaries and mutations", () => {
  it("moves tasks accurately between Overdue, Today, and Upcoming across year rollover", () => {
    const task = makeTask({ dueDate: "2026-12-31" });

    expect(isTaskUpcoming(task, "2026-12-30")).toBe(true);
    expect(isTaskToday(task, "2026-12-30")).toBe(false);
    expect(isTaskOverdue(task, "2026-12-30")).toBe(false);

    expect(isTaskToday(task, "2026-12-31")).toBe(true);
    expect(isTaskOverdue(task, "2026-12-31")).toBe(false);

    expect(isTaskOverdue(task, "2027-01-01")).toBe(true);
    expect(isTaskToday(task, "2027-01-01")).toBe(false);

    // Completed tasks are never overdue or upcoming
    const done = { ...task, status: "Completed" as const };
    expect(isTaskOverdue(done, "2027-01-01")).toBe(false);
    expect(isTaskUpcoming(done, "2026-12-30")).toBe(false);
    expect(isTaskToday(done, "2026-12-31")).toBe(true);
  });

  it("computes summary, handles clearing courseId/duration, and filters/sorts correctly", () => {
    const created = createTaskRecord({
      title: "  Learn Graphs  ",
      priority: "High",
      dueDate: "2027-01-02",
      courseId: "c-dsa",
      durationMinutes: 45,
    });
    expect(created.title).toBe("Learn Graphs");
    expect(created.courseId).toBe("c-dsa");
    expect(created.durationMinutes).toBe(45);

    const cleared = updateTaskInList([created], created.id, {
      courseId: null,
      durationMinutes: null,
    });
    expect(cleared[0].courseId).toBeUndefined();
    expect(cleared[0].durationMinutes).toBeUndefined();

    const toggled = toggleTaskCompletionInList(cleared, created.id);
    expect(toggled[0].status).toBe("Completed");
    expect(toggled[0].completedAt).toBeTruthy();
    const reopened = toggleTaskCompletionInList(toggled, created.id);
    expect(reopened[0].status).toBe("Pending");
    expect(reopened[0].completedAt).toBeUndefined();

    const tasks = [
      makeTask({ id: "a", title: "Overdue", dueDate: "2026-12-29", priority: "Low" }),
      makeTask({ id: "b", title: "Today", dueDate: "2026-12-31", priority: "High", courseId: "removed-course" }),
      makeTask({ id: "c", title: "Done", dueDate: "2026-12-31", status: "Completed" }),
      makeTask({ id: "d", title: "Future", dueDate: "2027-01-05", priority: "Medium" }),
    ];
    const summary = computeTaskSummary(tasks, "2026-12-31");
    expect(summary).toMatchObject({
      total: 4,
      overdue: 1,
      todayTotal: 2,
      todayCompleted: 1,
      upcomingCount: 1,
      completed: 1,
    });

    const filteredByOrphanLookup = filterAndSortTasks(tasks, {
      tab: "today",
      search: "today",
      status: "all",
      priority: "all",
      courseId: "all",
      sortBy: "priority",
      courseTitleLookup: () => undefined,
      referenceDate: "2026-12-31",
    });
    expect(filteredByOrphanLookup.map((t) => t.id)).toEqual(["b"]);
  });
});

describe("study-session-service overlaps, cancelled handling, and orphan validation", () => {
  it("treats adjacent slots as non-overlapping and ignores cancelled sessions for conflicts", () => {
    expect(hasTimeOverlap("10:00", "11:00", "11:00", "12:00")).toBe(false);
    expect(hasTimeOverlap("10:00", "11:01", "11:00", "12:00")).toBe(true);

    const existing = [
      makeSession({ id: "s1", startTime: "10:00", endTime: "11:00" }),
      makeSession({ id: "s2", startTime: "12:00", endTime: "13:00", status: "Cancelled" }),
    ];

    expect(
      findConflictingSession(existing, {
        date: "2026-12-31",
        startTime: "11:00",
        endTime: "12:00",
      }),
    ).toBeUndefined();
    expect(
      findConflictingSession(existing, {
        date: "2026-12-31",
        startTime: "12:15",
        endTime: "12:45",
      }),
    ).toBeUndefined();
    expect(
      findConflictingSession(
        existing,
        { date: "2026-12-31", startTime: "10:00", endTime: "11:00" },
        "s1",
      ),
    ).toBeUndefined();
    expect(
      findConflictingSession(existing, {
        date: "2026-12-31",
        startTime: "10:30",
        endTime: "11:30",
      })?.id,
    ).toBe("s1");
  });

  it("rejects removed course/task IDs unless explicitly allowed as existing orphans", () => {
    const validCourses = new Set(["c-live"]);
    const validTasks = new Set(["t-live"]);

    const errs = validateStudySessionInput(
      {
        title: "Review",
        date: "2026-12-31",
        startTime: "14:00",
        endTime: "15:00",
        status: "Scheduled",
        courseId: "c-removed",
        taskId: "t-removed",
      },
      [],
      { validCourseIds: validCourses, validTaskIds: validTasks },
    );
    expect(errs.courseId).toMatch(/no longer exists/i);
    expect(errs.taskId).toMatch(/no longer exists/i);

    const allowed = validateStudySessionInput(
      {
        title: "Review",
        date: "2026-12-31",
        startTime: "14:00",
        endTime: "15:00",
        status: "Scheduled",
        courseId: "c-removed",
        taskId: "t-removed",
      },
      [],
      {
        validCourseIds: validCourses,
        validTaskIds: validTasks,
        allowedOrphanCourseId: "c-removed",
        allowedOrphanTaskId: "t-removed",
      },
    );
    expect(allowed.courseId).toBeUndefined();
    expect(allowed.taskId).toBeUndefined();
  });

  it("excludes cancelled sessions from week summary planned and completed minutes", () => {
    const sessions = [
      makeSession({ id: "s1", date: "2026-12-28", startTime: "09:00", endTime: "10:00", status: "Completed" }),
      makeSession({ id: "s2", date: "2026-12-29", startTime: "09:00", endTime: "11:00", status: "Scheduled" }),
      makeSession({ id: "s3", date: "2026-12-30", startTime: "09:00", endTime: "12:00", status: "Cancelled" }),
    ];
    const summary = computeWeekSummary(sessions, ["2026-12-28", "2026-12-29", "2026-12-30"]);
    expect(summary.totalPlannedMinutes).toBe(180);
    expect(summary.completedMinutes).toBe(60);
    expect(summary.remainingMinutes).toBe(120);
    expect(summary.cancelledCount).toBe(1);
  });
});
