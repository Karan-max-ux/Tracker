import { describe, expect, it } from "vitest";
import { computeAnalyticsSnapshot } from "@/lib/analytics-service";
import { buildAssistantContext } from "@/lib/assistant-context";
import { generateLocalFallbackReply } from "@/lib/ai/local-fallback";
import { createDefaultAvailabilityConfig } from "@/lib/availability-service";
import {
  calculateCourseStats,
  calculateModuleStats,
  computeDashboardRecommendation,
  computeUpcomingCourseDeadlines,
  computeWorkspaceSummary,
  formatCourseDurationMetric,
  getCourseDurationDetails,
} from "@/lib/course-service";
import { createDefaultPreferencesConfig } from "@/lib/preferences-service";
import type { CourseRecord, ModuleRecord } from "@/types/course";

function makeCourse(overrides: Partial<CourseRecord> & { modules: ModuleRecord[] }): CourseRecord {
  return {
    id: overrides.id ?? "course-1",
    title: overrides.title ?? "Sample Course",
    shortTitle: overrides.shortTitle ?? overrides.title ?? "Sample Course",
    description: "",
    category: "Programming",
    platform: "Apna College",
    courseUrl: "",
    thumbnail: "",
    instructor: "Instructor",
    totalDuration: overrides.totalDuration ?? 0,
    completedDuration: overrides.completedDuration ?? 0,
    progress: overrides.progress ?? 0, // intentionally stale 0% by default
    status: overrides.status ?? "In Progress",
    priority: overrides.priority ?? "High",
    targetDate: overrides.targetDate ?? "2027-01-15",
    createdAt: "2026-12-01T00:00:00.000Z",
    icon: "code-2",
    isUrgent: overrides.isUrgent ?? false,
    modules: overrides.modules,
  };
}

describe("course progress & duration honesty for unknown durations", () => {
  it("calculates progress from completed / total lessons when all durations are unknown (9 of 168 = 5%)", () => {
    const lessons = Array.from({ length: 168 }, (_, i) => ({
      id: `les-${i + 1}`,
      title: `Lesson ${i + 1}`,
      duration: 0,
      durationKnown: false,
      completed: i < 9,
      completedAt: i < 9 ? "2027-01-01T00:00:00.000Z" : null,
      type: "Video" as const,
    }));
    const modules: ModuleRecord[] = [
      { id: "mod-1", title: "Module 1", order: 0, lessons },
    ];

    const stats = calculateCourseStats(modules);
    expect(stats.totalLessons).toBe(168);
    expect(stats.completedLessons).toBe(9);
    expect(stats.progress).toBe(5);
    expect(stats.totalDuration).toBe(0);
    expect(stats.completedDuration).toBe(0);
    expect(stats.status).toBe("In Progress");

    const details = getCourseDurationDetails(modules);
    expect(details.totalState).toBe("all-unknown");
    expect(details.completedState).toBe("all-unknown");
    expect(details.remainingState).toBe("all-unknown");
    expect(formatCourseDurationMetric(details.totalDuration, details.totalState, "hours-fixed")).toBe("Unknown");
    expect(formatCourseDurationMetric(details.completedDuration, details.completedState, "hours-fixed")).toBe("Unknown");
    expect(formatCourseDurationMetric(details.remainingDuration, details.remainingState, "hours-fixed")).toBe("Unknown");
    expect(formatCourseDurationMetric(details.remainingDuration, details.remainingState, "label")).toBe("Unknown");
    expect(calculateModuleStats(modules[0]).durationLabel).toBe("Duration unknown");
  });

  it("uses lesson-based progress for mixed known + unknown durations and labels honestly", () => {
    const modules: ModuleRecord[] = [
      {
        id: "mod-mixed",
        title: "Mixed Module",
        order: 0,
        lessons: [
          {
            id: "l1",
            title: "Short Known",
            duration: 10,
            durationKnown: true,
            completed: true,
            completedAt: "2027-01-01T00:00:00.000Z",
            type: "Video",
          },
          {
            id: "l2",
            title: "Long Known",
            duration: 90,
            durationKnown: true,
            completed: false,
            completedAt: null,
            type: "Video",
          },
          {
            id: "l3",
            title: "Unknown Completed",
            duration: 0,
            durationKnown: false,
            completed: true,
            completedAt: "2027-01-01T00:00:00.000Z",
            type: "Video",
          },
          {
            id: "l4",
            title: "Unknown Pending",
            duration: 0,
            durationKnown: false,
            completed: false,
            completedAt: null,
            type: "Video",
          },
        ],
      },
    ];

    // If duration-based, 10/100 would be 10%. Because any lesson has unknown duration,
    // progress MUST be 2 / 4 = 50%.
    const stats = calculateCourseStats(modules);
    expect(stats.progress).toBe(50);

    const details = getCourseDurationDetails(modules);
    expect(details.totalState).toBe("mixed");
    expect(details.completedState).toBe("mixed");
    expect(details.remainingState).toBe("mixed");
    expect(formatCourseDurationMetric(details.totalDuration, details.totalState, "hours-fixed")).toBe("1.7h + unknown");
    expect(formatCourseDurationMetric(details.completedDuration, details.completedState, "hours-fixed")).toBe("0.2h + unknown");
    expect(formatCourseDurationMetric(details.remainingDuration, details.remainingState, "hours-fixed")).toBe("1.5h + unknown");
    expect(calculateModuleStats(modules[0]).durationLabel).toBe("1h 40m + unknown");
  });

  it("keeps duration-based progress when all lesson durations are known", () => {
    const modules: ModuleRecord[] = [
      {
        id: "mod-known",
        title: "Known Module",
        order: 0,
        lessons: [
          {
            id: "k1",
            title: "Intro",
            duration: 30,
            durationKnown: true,
            completed: true,
            completedAt: "2027-01-01T00:00:00.000Z",
            type: "Video",
          },
          {
            id: "k2",
            title: "Deep Dive",
            duration: 90,
            durationKnown: true,
            completed: false,
            completedAt: null,
            type: "Video",
          },
        ],
      },
    ];

    // 1 of 2 lessons = 50%, but duration-based is 30 / 120 = 25%
    const stats = calculateCourseStats(modules);
    expect(stats.progress).toBe(25);
    expect(getCourseDurationDetails(modules).totalState).toBe("known");
    expect(formatCourseDurationMetric(120, "known", "hours-fixed")).toBe("2.0h");
    expect(calculateModuleStats(modules[0]).durationLabel).toBe("2h");
  });

  it("surfaces live progress and honest Unknown labels for stored 0% courses across summary, deadlines, recommendation, analytics, and assistant", () => {
    const staleUnknownCourse = makeCourse({
      id: "sigma-8",
      title: "Sigma 8 DSA",
      shortTitle: "Sigma 8",
      progress: 0, // stale stored 0%
      totalDuration: 0,
      completedDuration: 0,
      targetDate: "2027-01-20",
      modules: [
        {
          id: "m1",
          title: "Module 1",
          order: 0,
          lessons: Array.from({ length: 168 }, (_, i) => ({
            id: `s-${i}`,
            title: `Lecture ${i + 1}`,
            duration: 0,
            durationKnown: false,
            completed: i < 9,
            completedAt: i < 9 ? "2027-01-01T00:00:00.000Z" : null,
            type: "Video" as const,
          })),
        },
      ],
    });

    // Dashboard & My Courses summary
    const summary = computeWorkspaceSummary([staleUnknownCourse]);
    expect(summary.overallProgress).toBe(5);
    expect(summary.totalRemainingLabel).toBe("Unknown");
    expect(summary.activeRemainingLabel).toBe("Unknown");

    // Upcoming Deadlines
    const deadlines = computeUpcomingCourseDeadlines(
      [staleUnknownCourse],
      "2027-01-01",
    );
    expect(deadlines[0]?.progress).toBe(5);

    // Dashboard recommendation
    const rec = computeDashboardRecommendation([staleUnknownCourse], 45);
    expect(rec.message).toMatch(/159 remaining lessons \(duration unknown\)/i);
    expect(rec.message).not.toMatch(/0h remaining/i);

    // Analytics snapshot
    const prefs = createDefaultPreferencesConfig("Tester");
    const analytics = computeAnalyticsSnapshot({
      courses: [staleUnknownCourse],
      tasks: [],
      sessions: [],
      preferences: prefs,
      timeframe: "30d",
      todayDate: "2027-01-01",
    });
    expect(analytics.overallCourseProgress).toBe(5);
    expect(analytics.courseCompletions[0]?.progress).toBe(5);
    expect(analytics.insights.nextPredictedCompletion).toBeNull();

    // Assistant context & Local Fallback reply
    const ctx = buildAssistantContext({
      courses: [staleUnknownCourse],
      tasks: [],
      sessions: [],
      availability: createDefaultAvailabilityConfig(),
      preferences: prefs,
      analytics,
      todayDate: "2027-01-01",
    });
    expect(ctx.courses[0]?.progress).toBe(5);
    expect(ctx.courses[0]?.remainingDurationState).toBe("all-unknown");
    expect(ctx.courses[0]?.nextLessons[0]).toContain("(duration unknown)");
    expect(ctx.courses[0]?.nextLessons[0]).not.toContain("(0m)");

    const reply = generateLocalFallbackReply({
      messages: [{ role: "user", content: "What should I study next?" }],
      includeContext: true,
      context: ctx,
    });
    expect(reply.content).toContain("duration unknown");
    expect(reply.content).toContain("5% completed");
    expect(reply.content).not.toContain("0.0h remaining");
  });
});
