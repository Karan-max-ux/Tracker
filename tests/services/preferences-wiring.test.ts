import { describe, expect, it } from "vitest";
import { computeAnalyticsSnapshot } from "@/lib/analytics-service";
import { computeUpcomingCourseDeadlines, createCourseRecord } from "@/lib/course-service";
import {
  formatDateWithPreference,
  formatFullDateLabel,
  getLocalMonthGridDates,
  getLocalWeekDates,
  getStartOfLocalWeek,
} from "@/lib/date";
import {
  createDefaultPreferencesConfig,
  getDefaultDisplayNameForAccount,
  getInitialsFromName,
  mapDefaultCoursePriority,
} from "@/lib/preferences-service";

describe("preferences wiring helpers", () => {
  it("derives avatar initials safely from displayName", () => {
    expect(getInitialsFromName("Alex Rivera")).toBe("AR");
    expect(getInitialsFromName("  Maya  Lin  Smith ")).toBe("ML");
    expect(getInitialsFromName("Karan")).toBe("KA");
    expect(getInitialsFromName("   ")).toBe("CT");
  });

  it("derives default displayName from account name or email prefix", () => {
    expect(
      getDefaultDisplayNameForAccount({
        name: "  Maya Lin  ",
        email: "maya@example.com",
      }),
    ).toBe("Maya Lin");
    expect(
      getDefaultDisplayNameForAccount({
        name: "   ",
        email: "study.hero@example.com",
      }),
    ).toBe("study.hero");
    expect(
      getDefaultDisplayNameForAccount({
        name: "",
        email: "   ",
      }),
    ).toBe("CourseTrack User");
    expect(getDefaultDisplayNameForAccount()).toBe("CourseTrack User");
    expect(createDefaultPreferencesConfig("Maya Lin").displayName).toBe(
      "Maya Lin",
    );
  });

  it("maps defaultCoursePriority to Course PriorityLevel", () => {
    expect(mapDefaultCoursePriority("low")).toBe("Low");
    expect(mapDefaultCoursePriority("medium")).toBe("Medium");
    expect(mapDefaultCoursePriority("high")).toBe("High");
  });

  it("formats user-facing dates for mmm, iso, and dmy without altering ISO input", () => {
    const iso = "2026-12-31";
    expect(formatDateWithPreference(iso, "mmm")).toBe("Dec 31, 2026");
    expect(formatDateWithPreference(iso, "iso")).toBe("2026-12-31");
    expect(formatDateWithPreference(iso, "dmy")).toBe("31/12/2026");
    expect(formatDateWithPreference("not-a-date", "dmy")).toBe("not-a-date");

    expect(formatFullDateLabel("2026-12-31", "mmm")).toBe(
      "Thursday, December 31, 2026",
    );
    expect(formatFullDateLabel("2026-12-31", "iso")).toBe(
      "Thursday, 2026-12-31",
    );
    expect(formatFullDateLabel("2026-12-31", "dmy")).toBe(
      "Thursday, 31/12/2026",
    );
  });

  it("formats dashboard upcoming deadline labels using dateFormat preference", () => {
    const course = createCourseRecord(
      {
        title: "Test Course",
        description: "Deadline check",
        platform: "YouTube",
        targetDate: "2027-01-10",
      },
      [],
    );
    const mmm = computeUpcomingCourseDeadlines([course], "2026-12-31", 30, "mmm");
    const iso = computeUpcomingCourseDeadlines([course], "2026-12-31", 30, "iso");
    const dmy = computeUpcomingCourseDeadlines([course], "2026-12-31", 30, "dmy");
    expect(mmm[0].dueDateLabel).toBe("Jan 10, 2027");
    expect(iso[0].dueDateLabel).toBe("2027-01-10");
    expect(dmy[0].dueDateLabel).toBe("10/01/2027");
    expect(course.targetDate).toBe("2027-01-10"); // stored ISO unchanged
  });
});

describe("weekStartDay calculations", () => {
  it("computes Monday vs Sunday week starts and 7-day spans across year boundaries", () => {
    expect(getStartOfLocalWeek("2026-12-31", "mon")).toBe("2026-12-28");
    expect(getStartOfLocalWeek("2026-12-31", "sun")).toBe("2026-12-27");

    // Sunday itself stays in same week under sun, moves to prior Mon week under mon
    expect(getStartOfLocalWeek("2027-01-03", "mon")).toBe("2026-12-28");
    expect(getStartOfLocalWeek("2027-01-03", "sun")).toBe("2027-01-03");

    const monWeek = getLocalWeekDates("2026-12-31", "mon");
    const sunWeek = getLocalWeekDates("2026-12-31", "sun");
    expect(monWeek[0]).toBe("2026-12-28");
    expect(monWeek[6]).toBe("2027-01-03");
    expect(sunWeek[0]).toBe("2026-12-27");
    expect(sunWeek[6]).toBe("2027-01-02");
  });

  it("aligns calendar month grid to Monday or Sunday start", () => {
    const monGrid = getLocalMonthGridDates("2026-12-15", "mon");
    const sunGrid = getLocalMonthGridDates("2026-12-15", "sun");
    expect(monGrid.length % 7).toBe(0);
    expect(sunGrid.length % 7).toBe(0);
    expect(monGrid[0]).toBe("2026-11-30"); // Monday
    expect(sunGrid[0]).toBe("2026-11-29"); // Sunday
  });

  it("aligns analytics weeklyHours and 12-week heatmap to weekStartDay", () => {
    const basePrefs = createDefaultPreferencesConfig();
    const monSnap = computeAnalyticsSnapshot({
      courses: [],
      tasks: [],
      sessions: [],
      preferences: { ...basePrefs, weekStartDay: "mon" },
      timeframe: "30d",
      todayDate: "2026-12-31",
    });
    const sunSnap = computeAnalyticsSnapshot({
      courses: [],
      tasks: [],
      sessions: [],
      preferences: { ...basePrefs, weekStartDay: "sun" },
      timeframe: "30d",
      todayDate: "2026-12-31",
    });

    expect(monSnap.weeklyHours[0].date).toBe("2026-12-28");
    expect(monSnap.weeklyHours[0].label).toBe("Mon");
    expect(monSnap.consistencyDays).toHaveLength(84);
    expect(monSnap.consistencyDays[0].weekday).toBe("mon");

    expect(sunSnap.weeklyHours[0].date).toBe("2026-12-27");
    expect(sunSnap.weeklyHours[0].label).toBe("Sun");
    expect(sunSnap.consistencyDays).toHaveLength(84);
    expect(sunSnap.consistencyDays[0].weekday).toBe("sun");
    expect(sunSnap.consistencyDays[83].date).toBe("2027-01-02");
  });
});
