import { afterEach, describe, expect, it, vi } from "vitest";
import { generateLocalFallbackReply } from "@/lib/ai/local-fallback";
import { isOpenAIConfigured, openAIProvider } from "@/lib/ai/openai-provider";
import { buildAssistantSystemPrompt } from "@/lib/ai/prompt";
import { createUnavailableProviderError } from "@/lib/ai/provider";
import type { AssistantContextPayload } from "@/types/assistant";

function makeContext(
  overrides?: Partial<AssistantContextPayload>,
): AssistantContextPayload {
  return {
    todayDate: "2026-12-31",
    timeZone: "Asia/Kolkata",
    courses: [
      {
        id: "c-urgent",
        title: "DSA Bootcamp",
        shortTitle: "DSA",
        platform: "Apna College",
        status: "In Progress",
        priority: "Urgent",
        targetDate: "2027-01-05",
        progress: 40,
        remainingMinutes: 300,
        completedLessons: 4,
        totalLessons: 10,
        nextLessons: ["Binary Trees (45m)"],
      },
      {
        id: "c-low",
        title: "Git Essentials",
        shortTitle: "Git",
        platform: "YouTube",
        status: "In Progress",
        priority: "Low",
        targetDate: "2027-01-20",
        progress: 50,
        remainingMinutes: 60,
        completedLessons: 2,
        totalLessons: 4,
        nextLessons: ["Rebasing (20m)"],
      },
    ],
    tasks: {
      overdue: [
        {
          id: "t-ov",
          title: "Solve 5 array problems",
          dueDate: "2026-12-29",
          priority: "High",
          courseId: "c-urgent",
          courseTitle: "DSA",
        },
      ],
      today: [
        {
          id: "t-td",
          title: "Watch tree traversal",
          status: "Pending",
          priority: "Medium",
          courseId: "c-urgent",
          courseTitle: "DSA",
        },
      ],
      upcoming: [],
    },
    sessions: {
      uncompletedPast: [
        {
          id: "s-past",
          title: "Missed DSA Block",
          date: "2026-12-29",
          startTime: "18:00",
          endTime: "19:00",
          courseId: "c-urgent",
          courseTitle: "DSA",
        },
      ],
      upcomingAndToday: [],
    },
    availability: {
      hasAnyEnabledWindow: true,
      weekly: [
        { day: "thu", enabled: true, windows: [{ startTime: "09:00", endTime: "12:00" }] },
        { day: "fri", enabled: true, windows: [{ startTime: "09:00", endTime: "12:00" }] },
      ],
      blockedSegmentsNext7Days: [],
    },
    preferences: {
      dailyTargetMinutes: 120,
      weeklyTargetMinutes: 600,
      minSessionMinutes: 25,
      preferredSessionMinutes: 45,
      maxSessionMinutes: 90,
      shortBreakMinutes: 10,
      preferredStartTime: "09:00",
      preferredEndTime: "21:00",
      studyTimePreference: "morning",
      schedulingStrategy: "balanced",
    },
    analytics: {
      totalCompletedHours: 12.5,
      weekCompletedHours: 4.0,
      weekPlannedHours: 6.0,
      weeklyTargetPercent: 40,
      overallCourseProgress: 45,
      averageDailyCompletedMinutes: 45,
      taskCompletionRate: 60,
      uncompletedPastSessionsCount: 1,
      mostStudiedCourse: "DSA Bootcamp",
      nextPredictedCompletion: null,
    },
    ...overrides,
  };
}

describe("AI provider utilities & prompt builder", () => {
  it("createUnavailableProviderError returns a safe message", () => {
    const err = createUnavailableProviderError();
    expect(err).toBeInstanceOf(Error);
    expect(err.message).toContain("not configured");
  });

  it("buildAssistantSystemPrompt omits workspace JSON when context is disabled", () => {
    const prompt = buildAssistantSystemPrompt(makeContext(), false);
    expect(prompt).toContain("NOT attached");
    expect(prompt).not.toContain("DSA Bootcamp");
    expect(prompt).toContain("Never invent course progress");
  });

  it("buildAssistantSystemPrompt attaches workspace JSON when enabled", () => {
    const prompt = buildAssistantSystemPrompt(makeContext(), true);
    expect(prompt).toContain("read-only CourseTrack workspace snapshot");
    expect(prompt).toContain("DSA Bootcamp");
    expect(prompt).toContain("proxy, not verified actual study time");
  });
});

describe("openAIProvider (mocked fetch)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("reports configuration status accurately", () => {
    vi.stubEnv("OPENAI_API_KEY", "   ");
    expect(isOpenAIConfigured()).toBe(false);

    vi.stubEnv("OPENAI_API_KEY", "sk-test-dummy-key");
    expect(isOpenAIConfigured()).toBe(true);
  });

  it("throws without calling fetch when OPENAI_API_KEY is missing", async () => {
    vi.stubEnv("OPENAI_API_KEY", "");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      openAIProvider.generateReply({
        messages: [{ role: "user", content: "Plan my day" }],
        context: null,
        includeContext: false,
      }),
    ).rejects.toThrow("not configured");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("calls chat completions with custom model and returns openai reply", async () => {
    vi.stubEnv("OPENAI_API_KEY", "sk-mock-secret-value");
    vi.stubEnv("OPENAI_MODEL", "gpt-4.1-mini");

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [{ message: { content: "  Focus on DSA today.  " } }],
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const controller = new AbortController();
    const reply = await openAIProvider.generateReply(
      {
        messages: [{ role: "user", content: "What should I study?" }],
        context: makeContext(),
        includeContext: true,
      },
      controller.signal,
    );

    expect(reply).toEqual({
      content: "Focus on DSA today.",
      sourceMode: "openai",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.openai.com/v1/chat/completions");
    expect(init.method).toBe("POST");
    expect(init.signal).toBe(controller.signal);
    const parsedBody = JSON.parse(String(init.body)) as {
      model: string;
      messages: Array<{ role: string; content: string }>;
    };
    expect(parsedBody.model).toBe("gpt-4.1-mini");
    expect(parsedBody.messages[0].role).toBe("system");
    expect(parsedBody.messages[0].content).toContain("DSA Bootcamp");
  });

  it("fails safely on non-2xx HTTP status without leaking the API key", async () => {
    const fakeSecret = "sk-do-not-leak-this-key";
    vi.stubEnv("OPENAI_API_KEY", fakeSecret);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false, status: 429 }),
    );

    await expect(
      openAIProvider.generateReply({
        messages: [{ role: "user", content: "Hi" }],
        context: null,
        includeContext: false,
      }),
    ).rejects.toThrow("429");

    try {
      await openAIProvider.generateReply({
        messages: [{ role: "user", content: "Hi" }],
        context: null,
        includeContext: false,
      });
    } catch (err) {
      expect((err as Error).message).not.toContain(fakeSecret);
    }
  });

  it("rejects an empty OpenAI completion response", async () => {
    vi.stubEnv("OPENAI_API_KEY", "sk-mock");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ choices: [{ message: { content: "   " } }] }),
      }),
    );

    await expect(
      openAIProvider.generateReply({
        messages: [{ role: "user", content: "Hi" }],
        context: null,
        includeContext: false,
      }),
    ).rejects.toThrow("empty response");
  });
});

describe("generateLocalFallbackReply", () => {
  it("explains context OFF honestly and refuses general CS Q&A without OpenAI", () => {
    const workspaceRes = generateLocalFallbackReply({
      messages: [{ role: "user", content: "What should I study today?" }],
      context: makeContext(),
      includeContext: false,
    });
    expect(workspaceRes.sourceMode).toBe("local-fallback");
    expect(workspaceRes.content).toContain("OFF");

    const csRes = generateLocalFallbackReply({
      messages: [{ role: "user", content: "Explain binary search complexity" }],
      context: makeContext(),
      includeContext: true,
    });
    expect(csRes.sourceMode).toBe("local-fallback");
    expect(csRes.content).toContain("OPENAI_API_KEY");
  });

  it("creates a confirmable task proposal linked to the priority course", () => {
    const res = generateLocalFallbackReply({
      messages: [{ role: "user", content: "Create a task to review recursion" }],
      context: makeContext(),
      includeContext: true,
    });

    expect(res.content).toContain("Nothing has been saved yet");
    expect(res.actionProposals).toHaveLength(1);
    expect(res.actionProposals?.[0]).toMatchObject({
      kind: "create_task",
      status: "pending",
      payload: {
        title: "Review recursion",
        dueDate: "2026-12-31",
        courseId: "c-urgent",
        durationMinutes: 45,
      },
    });
  });

  it("proposes rescheduling the earliest uncompleted past session or catching up on overdue tasks", () => {
    const rescheduleRes = generateLocalFallbackReply({
      messages: [{ role: "user", content: "Reschedule my missed session" }],
      context: makeContext(),
      includeContext: true,
    });
    expect(rescheduleRes.actionProposals?.[0]).toMatchObject({
      kind: "reschedule_session",
      payload: { sessionId: "s-past" },
    });

    const overdueOnlyRes = generateLocalFallbackReply({
      messages: [{ role: "user", content: "Help me catch up" }],
      context: makeContext({
        sessions: { uncompletedPast: [], upcomingAndToday: [] },
      }),
      includeContext: true,
    });
    expect(overdueOnlyRes.actionProposals?.[0]).toMatchObject({
      kind: "create_session",
      payload: { taskId: "t-ov", courseId: "c-urgent" },
    });

    const caughtUpRes = generateLocalFallbackReply({
      messages: [{ role: "user", content: "Any missed sessions?" }],
      context: makeContext({
        sessions: { uncompletedPast: [], upcomingAndToday: [] },
        tasks: { overdue: [], today: [], upcoming: [] },
      }),
      includeContext: true,
    });
    expect(caughtUpRes.actionProposals).toBeUndefined();
    expect(caughtUpRes.content).toContain("caught up");
  });

  it("summarizes deadlines, progress, revision, and tasks truthfully", () => {
    const deadlines = generateLocalFallbackReply({
      messages: [{ role: "user", content: "Show my upcoming deadlines" }],
      context: makeContext(),
      includeContext: true,
    });
    expect(deadlines.content).toContain("DSA Bootcamp: 2027-01-05 (5 days left)");

    const progress = generateLocalFallbackReply({
      messages: [{ role: "user", content: "Give me my weekly progress report" }],
      context: makeContext(),
      includeContext: true,
    });
    expect(progress.content).toContain("proxy, not verified timer time");
    expect(progress.content).toContain("40% of your 10.0h weekly target");
    expect(progress.content).toContain("insufficient recent study history");

    const revision = generateLocalFallbackReply({
      messages: [{ role: "user", content: "Suggest revision" }],
      context: makeContext(),
      includeContext: true,
    });
    expect(revision.actionProposals?.[0]?.kind).toBe("create_session");

    const noRev = generateLocalFallbackReply({
      messages: [{ role: "user", content: "Suggest revision" }],
      context: makeContext({
        courses: [
          {
            ...makeContext().courses[0],
            completedLessons: 0,
          },
        ],
      }),
      includeContext: true,
    });
    expect(noRev.content).toContain("None of your courses have completed lessons");

    const tasks = generateLocalFallbackReply({
      messages: [{ role: "user", content: "List my tasks" }],
      context: makeContext(),
      includeContext: true,
    });
    expect(tasks.content).toContain("Overdue: 1");
    expect(tasks.content).toContain("Due today: 1");
  });

  it("builds a focus plan card with fallback-window disclosure and handles empty courses", () => {
    const plan = generateLocalFallbackReply({
      messages: [{ role: "user", content: "Plan my study session today" }],
      context: makeContext({
        availability: {
          hasAnyEnabledWindow: false,
          weekly: [],
          blockedSegmentsNext7Days: [],
        },
      }),
      includeContext: true,
    });
    expect(plan.planCard?.items.length).toBeGreaterThanOrEqual(2);
    expect(plan.actionProposals?.[0]?.kind).toBe("create_session");
    expect(plan.content).toContain("No weekly availability windows are enabled");

    const empty = generateLocalFallbackReply({
      messages: [{ role: "user", content: "Recommend a study plan" }],
      context: makeContext({ courses: [] }),
      includeContext: true,
    });
    expect(empty.content).toContain("don't have any courses yet");
  });
});
