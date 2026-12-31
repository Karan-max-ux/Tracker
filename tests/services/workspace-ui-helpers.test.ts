import { describe, expect, it } from "vitest";
import { createCourseRecord } from "@/lib/course-service";
import {
  buildNotificationItems,
  computeRecommendedDailyStudy,
  getLocalGreeting,
  getUpcomingSessionsIncludingToday,
  isSafeExternalHttpUrl,
  searchWorkspaceItems,
} from "@/lib/workspace-ui-helpers";
import type { CourseRecord } from "@/types/course";
import type { StudySessionRecord } from "@/types/study-session";
import type { TaskRecord } from "@/types/task";

function makeCourse(overrides: Partial<CourseRecord> = {}): CourseRecord {
  const base = createCourseRecord(
    {
      title: "System Design Fundamentals",
      description: "Distributed systems",
      platform: "YouTube",
      category: "Architecture",
      instructor: "Gaurav Sen",
      targetDate: "2027-01-10",
      modules: [
        {
          title: "Core",
          lessons: [
            { title: "Caching", duration: 60, durationKnown: true },
            { title: "Sharding", duration: 60, durationKnown: true },
          ],
        },
      ],
    },
    [],
  );
  return { ...base, ...overrides };
}

function makeTask(overrides: Partial<TaskRecord> = {}): TaskRecord {
  return {
    id: "t-1",
    title: "Review React hooks",
    description: "Re-read useEffect notes",
    status: "Pending",
    priority: "Medium",
    dueDate: "2026-12-29",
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
    title: "Evening DSA",
    date: "2026-12-31",
    startTime: "18:00",
    endTime: "19:30",
    status: "Scheduled",
    createdAt: "2026-12-20T00:00:00.000Z",
    updatedAt: "2026-12-20T00:00:00.000Z",
    ...overrides,
  };
}

describe("searchWorkspaceItems", () => {
  it("matches courses and tasks case-insensitively and returns empty for blank/unmatched queries", () => {
    const course = makeCourse({ id: "c-react", title: "React 19 Guide", platform: "Udemy" });
    const task = makeTask({ id: "t-1", title: "Build Todo App", courseId: "c-react" });

    expect(searchWorkspaceItems("   ", [course], [task]).all).toHaveLength(0);
    expect(searchWorkspaceItems("nonexistent-xyz", [course], [task]).all).toHaveLength(0);

    const byCourse = searchWorkspaceItems("react", [course], [task]);
    expect(byCourse.courses).toHaveLength(1);
    expect(byCourse.courses[0].href).toBe("/courses/c-react");
    // Task matches via linked course title
    expect(byCourse.tasks).toHaveLength(1);
    expect(byCourse.tasks[0].href).toBe("/tasks");

    const byInstructor = searchWorkspaceItems("gaurav", [course], [task]);
    expect(byInstructor.courses).toHaveLength(1);
    expect(byInstructor.tasks).toHaveLength(0);
  });

  it("caps results per group", () => {
    const courses = Array.from({ length: 8 }, (_, idx) =>
      makeCourse({ id: `c-${idx}`, title: `Course Alpha ${idx}` }),
    );
    const res = searchWorkspaceItems("alpha", courses, [], 3);
    expect(res.courses).toHaveLength(3);
  });
});

describe("buildNotificationItems", () => {
  const allOn = {
    "daily-reminders": true,
    "deadline-reminders": true,
    "missed-task-reminders": true,
    "revision-reminders": true,
    "weekly-summary": true,
  };

  it("builds items from overdue tasks, upcoming deadlines, and today's scheduled sessions", () => {
    const overdue = makeTask({ id: "t-over", title: "Overdue item", dueDate: "2026-12-29" });
    const completed = makeTask({
      id: "t-done",
      title: "Done item",
      dueDate: "2026-12-28",
      status: "Completed",
    });
    const course = makeCourse({ id: "c-1", targetDate: "2027-01-05" });
    const todayScheduled = makeSession({ id: "s-1", date: "2026-12-31", status: "Scheduled" });
    const todayDone = makeSession({ id: "s-2", date: "2026-12-31", status: "Completed" });
    const todayCancelled = makeSession({ id: "s-3", date: "2026-12-31", status: "Cancelled" });

    const items = buildNotificationItems({
      tasks: [overdue, completed],
      courses: [course],
      sessions: [todayScheduled, todayDone, todayCancelled],
      notifications: allOn,
      todayDate: "2026-12-31",
      dateFormat: "dmy",
    });

    expect(items.map((item) => item.kind)).toEqual([
      "overdue-task",
      "deadline",
      "today-session",
    ]);
    expect(items[1].detail).toContain("05/01/2027");
  });

  it("respects notification preferences and returns empty when toggled off", () => {
    const items = buildNotificationItems({
      tasks: [makeTask({ dueDate: "2026-12-29" })],
      courses: [makeCourse({ targetDate: "2027-01-05" })],
      sessions: [makeSession({ date: "2026-12-31", status: "Scheduled" })],
      notifications: {
        ...allOn,
        "daily-reminders": false,
        "deadline-reminders": false,
        "missed-task-reminders": false,
      },
      todayDate: "2026-12-31",
      dateFormat: "mmm",
    });

    expect(items).toEqual([]);
  });
});

describe("getUpcomingSessionsIncludingToday and greeting", () => {
  it("includes later-today scheduled sessions and excludes past/completed/cancelled ones", () => {
    const sessions = [
      makeSession({ id: "past-day", date: "2026-12-30", startTime: "20:00" }),
      makeSession({ id: "earlier-today", date: "2026-12-31", startTime: "09:00" }),
      makeSession({ id: "same-minute", date: "2026-12-31", startTime: "13:00" }),
      makeSession({ id: "later-today", date: "2026-12-31", startTime: "16:30" }),
      makeSession({ id: "later-done", date: "2026-12-31", startTime: "19:00", status: "Completed" }),
      makeSession({ id: "later-cancel", date: "2026-12-31", startTime: "20:00", status: "Cancelled" }),
      makeSession({ id: "tomorrow", date: "2027-01-01", startTime: "08:00" }),
    ];

    const upcoming = getUpcomingSessionsIncludingToday(
      sessions,
      "2026-12-31",
      "13:00",
    );
    expect(upcoming.map((s) => s.id)).toEqual(["later-today", "tomorrow"]);
  });

  it("returns neutral greeting on server and local greeting by hour", () => {
    expect(getLocalGreeting(null)).toBe("Welcome back!");
    expect(getLocalGreeting(8)).toBe("Good morning!");
    expect(getLocalGreeting(14)).toBe("Good afternoon!");
    expect(getLocalGreeting(19)).toBe("Good evening!");
  });
});

describe("isSafeExternalHttpUrl and computeRecommendedDailyStudy", () => {
  it("allows only http/https URLs without embedded credentials", () => {
    expect(isSafeExternalHttpUrl("https://example.com/course")).toBe(true);
    expect(isSafeExternalHttpUrl("http://example.com/course")).toBe(true);
    expect(isSafeExternalHttpUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeExternalHttpUrl("data:text/html,hi")).toBe(false);
    expect(isSafeExternalHttpUrl("https://user:pass@example.com")).toBe(false);
    expect(isSafeExternalHttpUrl("")).toBe(false);
  });

  it("computes remaining known workload / days left honestly across edge cases", () => {
    const course10Days = makeCourse({ targetDate: "2027-01-10" }); // 120m / 10d = 12 min / day
    expect(computeRecommendedDailyStudy(course10Days, "2026-12-31")).toBe(
      "12 min / day",
    );

    const dueToday = makeCourse({ targetDate: "2026-12-31" }); // 120m / max(1, 0) = 2h / day
    expect(computeRecommendedDailyStudy(dueToday, "2026-12-31")).toBe(
      "2h / day",
    );

    const overdue = makeCourse({ targetDate: "2026-12-28" });
    expect(computeRecommendedDailyStudy(overdue, "2026-12-31")).toBe(
      "Overdue (2h left)",
    );

    const completed = makeCourse({ status: "Completed" });
    expect(computeRecommendedDailyStudy(completed, "2026-12-31")).toBe(
      "Completed",
    );

    const allUnknown = createCourseRecord(
      {
        title: "Unknown course",
        description: "No durations",
        platform: "Apna College",
        targetDate: "2027-01-10",
        modules: [
          {
            title: "M1",
            lessons: [{ title: "L1", duration: 0, durationKnown: false }],
          },
        ],
      },
      [],
    );
    expect(computeRecommendedDailyStudy(allUnknown, "2026-12-31")).toBe(
      "Duration unknown",
    );

    const mixedUnknown = createCourseRecord(
      {
        title: "Mixed course",
        description: "Known + unknown",
        platform: "Apna College",
        targetDate: "2027-01-10",
        modules: [
          {
            title: "M1",
            lessons: [
              { title: "L1", duration: 100, durationKnown: true },
              { title: "L2", duration: 0, durationKnown: false },
            ],
          },
        ],
      },
      [],
    );
    expect(computeRecommendedDailyStudy(mixedUnknown, "2026-12-31")).toBe(
      "10 min / day (+ unknown)",
    );

    expect(computeRecommendedDailyStudy(course10Days, "")).toBe("—");
  });
});
