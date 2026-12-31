import { describe, expect, it } from "vitest";
import {
  findNextAvailableSlot,
  generateConversationTitle,
  normalizeLoadedConversations,
  sanitizeProposals,
  validateProposalAgainstStores,
} from "@/lib/assistant-service";
import {
  createDefaultPreferencesConfig,
  isValidPreferencesConfig,
  validatePreferencesConfig,
} from "@/lib/preferences-service";
import type {
  AssistantActionProposal,
  AssistantContextPayload,
  AssistantConversation,
} from "@/types/assistant";

describe("preferences-service validation", () => {
  it("accepts valid defaults and rejects inverted or empty settings", () => {
    const valid = createDefaultPreferencesConfig();
    expect(isValidPreferencesConfig(valid)).toBe(true);
    expect(validatePreferencesConfig(valid)).toEqual({});

    const invalid = {
      ...valid,
      displayName: "   ",
      dailyTargetMinutes: 200,
      weeklyTargetMinutes: 100, // < daily
      preferredStudyDays: [],
      minSessionMinutes: 60,
      preferredSessionMinutes: 45, // < min
      maxSessionMinutes: 30, // < preferred
      shortBreakMinutes: 30,
      longBreakMinutes: 10, // < short
      preferredStartTime: "20:00",
      preferredEndTime: "08:00", // <= start
    };
    const errors = validatePreferencesConfig(invalid);
    expect(errors.displayName).toBeTruthy();
    expect(errors.weeklyTargetMinutes).toBeTruthy();
    expect(errors.preferredStudyDays).toBeTruthy();
    expect(errors.minSessionMinutes).toBeTruthy();
    expect(errors.maxSessionMinutes).toBeTruthy();
    expect(errors.longBreakMinutes).toBeTruthy();
    expect(errors.preferredEndTime).toBeTruthy();

    expect(isValidPreferencesConfig({ ...valid, density: "giant" })).toBe(false);
    expect(isValidPreferencesConfig({ ...valid, version: 2 })).toBe(false);
  });
});

describe("assistant-service normalization, proposal validation, and slot finding", () => {
  it("generates concise titles and turns interrupted streaming messages into error state", () => {
    expect(generateConversationTitle("   ")).toBe("New conversation");
    const longTitle = generateConversationTitle(
      "Plan my entire System Design and DSA revision schedule for the next month",
    );
    expect(longTitle.endsWith("...")).toBe(true);
    expect(longTitle.length).toBeLessThanOrEqual(48);

    const raw: AssistantConversation[] = [
      {
        id: "conv-1",
        title: "Interrupted",
        createdAt: "2026-12-31T00:00:00.000Z",
        updatedAt: "2026-12-31T00:00:00.000Z",
        messages: [
          {
            id: "m-1",
            role: "assistant",
            content: "",
            createdAt: "2026-12-31T00:00:00.000Z",
            status: "streaming",
          },
        ],
      },
    ];
    const normalized = normalizeLoadedConversations(raw);
    expect(normalized[0].messages[0].status).toBe("error");
    expect(normalized[0].messages[0].errorMessage).toMatch(/interrupted/i);
  });

  it("rejects proposals referencing removed courses or overlapping sessions and caps valid proposals to 3", () => {
    const live = {
      courses: [],
      tasks: [],
      sessions: [
        {
          id: "sess-1",
          title: "Existing",
          date: "2026-12-31",
          startTime: "10:00",
          endTime: "11:00",
          status: "Scheduled" as const,
          createdAt: "2026-12-31T00:00:00.000Z",
          updatedAt: "2026-12-31T00:00:00.000Z",
        },
      ],
    };

    const badCourse: AssistantActionProposal = {
      id: "p-bad-course",
      kind: "create_task",
      summary: "Task for removed course",
      status: "pending",
      payload: {
        title: "Watch L1",
        dueDate: "2026-12-31",
        priority: "Medium",
        courseId: "gone",
      },
    };
    expect(validateProposalAgainstStores(badCourse, live)).toMatch(
      /no longer exists/i,
    );

    const badOverlap: AssistantActionProposal = {
      id: "p-bad-overlap",
      kind: "create_session",
      summary: "Overlapping session",
      status: "pending",
      payload: {
        title: "Study",
        date: "2026-12-31",
        startTime: "10:30",
        endTime: "11:30",
      },
    };
    expect(validateProposalAgainstStores(badOverlap, live)).toMatch(/conflicts/i);

    const fourValid: AssistantActionProposal[] = [1, 2, 3, 4].map((i) => ({
      id: `p-${i}`,
      kind: "create_task",
      summary: `Task ${i}`,
      status: "pending",
      payload: {
        title: `Task ${i}`,
        dueDate: "2027-01-02",
        priority: "Low",
      },
    }));
    expect(sanitizeProposals([badCourse, badOverlap, ...fourValid], live)).toHaveLength(
      3,
    );
  });

  it("finds next available slot respecting overnight commitment continuations and ignoring cancelled sessions", () => {
    const context = {
      todayDate: "2026-12-29", // Tuesday
      availability: {
        hasAnyEnabledWindow: true,
        weekly: [
          {
            day: "tue",
            enabled: true,
            windows: [{ startTime: "06:00", endTime: "09:00" }],
          },
        ],
        blockedSegmentsNext7Days: [
          // Sleep continuation from Monday night 23:00-07:00
          {
            title: "Sleep",
            date: "2026-12-29",
            startTime: "00:00",
            endTime: "07:00",
            startMinutes: 0,
            endMinutes: 420,
          },
        ],
      },
      preferences: {
        preferredStartTime: "08:00",
        preferredEndTime: "20:00",
      },
      sessions: {
        upcomingAndToday: [
          {
            id: "s-cancel",
            title: "Cancelled",
            date: "2026-12-29",
            startTime: "07:00",
            endTime: "08:00",
            status: "Cancelled",
          },
        ],
      },
    } as unknown as AssistantContextPayload;

    const slot = findNextAvailableSlot(context, 45);
    expect(slot).toEqual({
      date: "2026-12-29",
      startTime: "07:00",
      endTime: "07:45",
      usedFallbackPreferenceWindow: false,
    });
  });
});
