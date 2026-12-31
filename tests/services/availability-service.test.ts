import { describe, expect, it } from "vitest";
import {
  createDefaultAvailabilityConfig,
  doCommitmentsConflict,
  doesCommitmentOccurOnDate,
  findSessionCommitmentConflicts,
  getCommitmentSegmentsForDate,
  validateDayWindows,
  validateWeeklyAvailability,
} from "@/lib/availability-service";
import type { CommitmentRecord } from "@/types/availability";
import type { StudySessionRecord } from "@/types/study-session";

function makeCommitment(
  overrides: Partial<CommitmentRecord> = {},
): CommitmentRecord {
  return {
    id: "c-1",
    title: "Sleep",
    category: "Sleep",
    enabled: true,
    recurrence: "recurring",
    weekdays: ["mon"],
    startTime: "23:00",
    endTime: "07:00",
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("availability defaults and window validation", () => {
  it("starts with neutral all-disabled weekly availability and empty commitments", () => {
    const config = createDefaultAvailabilityConfig();
    expect(config.weekly).toHaveLength(7);
    expect(config.weekly.every((d) => !d.enabled && d.windows.length === 0)).toBe(
      true,
    );
    expect(config.commitments).toEqual([]);
    expect(validateWeeklyAvailability(config.weekly)).toEqual({});
  });

  it("allows adjacent windows and rejects overlapping or reversed windows", () => {
    expect(
      validateDayWindows({
        day: "mon",
        enabled: true,
        windows: [
          { id: "w1", startTime: "06:00", endTime: "08:00" },
          { id: "w2", startTime: "08:00", endTime: "10:00" },
        ],
      }),
    ).toBeNull();

    expect(
      validateDayWindows({
        day: "mon",
        enabled: true,
        windows: [
          { id: "w1", startTime: "06:00", endTime: "08:30" },
          { id: "w2", startTime: "08:00", endTime: "10:00" },
        ],
      }),
    ).toMatch(/overlapping/i);

    expect(
      validateDayWindows({
        day: "tue",
        enabled: true,
        windows: [{ id: "w1", startTime: "18:00", endTime: "17:00" }],
      }),
    ).toMatch(/later than start/i);
  });
});

describe("overnight commitments, recurrence, and leap-year boundaries", () => {
  it("splits recurring Monday 23:00-07:00 onto Monday night and Tuesday morning only", () => {
    const sleep = makeCommitment({ weekdays: ["mon"], startTime: "23:00", endTime: "07:00" });

    // 2026-12-28 is Monday, 2026-12-29 is Tuesday, 2026-12-30 is Wednesday
    const monSegs = getCommitmentSegmentsForDate([sleep], "2026-12-28");
    expect(monSegs).toHaveLength(1);
    expect(monSegs[0]).toMatchObject({
      startTime: "23:00",
      endTime: "24:00",
      isOvernightStart: true,
      isOvernightContinuation: false,
    });

    const tueSegs = getCommitmentSegmentsForDate([sleep], "2026-12-29");
    expect(tueSegs).toHaveLength(1);
    expect(tueSegs[0]).toMatchObject({
      startTime: "00:00",
      endTime: "07:00",
      isOvernightStart: false,
      isOvernightContinuation: true,
    });
    expect(doesCommitmentOccurOnDate(sleep, "2026-12-29")).toBe(true);
    // No Tuesday 23:00 occurrence unless Tuesday is also selected
    expect(tueSegs.some((s) => s.isOvernightStart)).toBe(false);
    expect(doesCommitmentOccurOnDate(sleep, "2026-12-30")).toBe(false);
  });

  it("carries overnight continuation past endDate and across leap-year Feb 29", () => {
    const leapShift = makeCommitment({
      id: "leap-1",
      recurrence: "one-time",
      weekdays: [],
      specificDate: "2024-02-28",
      startTime: "22:00",
      endTime: "06:00",
    });
    expect(getCommitmentSegmentsForDate([leapShift], "2024-02-29")).toHaveLength(1);
    expect(getCommitmentSegmentsForDate([leapShift], "2024-02-29")[0]).toMatchObject({
      startTime: "00:00",
      endTime: "06:00",
      isOvernightContinuation: true,
    });

    // Non-leap 2025-02-28 continues onto 2025-03-01
    const nonLeapShift = makeCommitment({
      ...leapShift,
      specificDate: "2025-02-28",
    });
    expect(getCommitmentSegmentsForDate([nonLeapShift], "2025-03-01")).toHaveLength(1);

    // Final permitted recurrence date continuation spills onto the next day
    const bounded = makeCommitment({
      weekdays: ["mon"],
      startDate: "2026-12-28",
      endDate: "2026-12-28",
      startTime: "23:00",
      endTime: "07:00",
    });
    expect(doesCommitmentOccurOnDate(bounded, "2026-12-29")).toBe(true);
    expect(doesCommitmentOccurOnDate(bounded, "2027-01-04")).toBe(false);
  });

  it("detects all overnight vs daytime conflict combinations and treats adjacent boundaries as safe", () => {
    const recOvernight = makeCommitment({
      id: "ro",
      recurrence: "recurring",
      weekdays: ["mon"],
      startTime: "23:00",
      endTime: "07:00",
    });
    const recTueEarly = makeCommitment({
      id: "rt-overlap",
      recurrence: "recurring",
      weekdays: ["tue"],
      startTime: "06:30",
      endTime: "08:00",
    });
    const recTueAdjacent = makeCommitment({
      id: "rt-adj",
      recurrence: "recurring",
      weekdays: ["tue"],
      startTime: "07:00",
      endTime: "08:00",
    });
    const oneTimeTueMorning = makeCommitment({
      id: "ot-tue",
      recurrence: "one-time",
      weekdays: [],
      specificDate: "2026-12-29",
      startTime: "05:00",
      endTime: "06:00",
    });
    const oneTimeOvernight = makeCommitment({
      id: "ot-night",
      recurrence: "one-time",
      weekdays: [],
      specificDate: "2026-12-28",
      startTime: "22:00",
      endTime: "02:00",
    });

    expect(doCommitmentsConflict(recOvernight, recTueEarly)).toBe(true);
    expect(doCommitmentsConflict(recOvernight, recTueAdjacent)).toBe(false);
    expect(doCommitmentsConflict(recOvernight, oneTimeTueMorning)).toBe(true);
    expect(doCommitmentsConflict(oneTimeOvernight, recOvernight)).toBe(true);

    const earlySession: StudySessionRecord = {
      id: "sess-1",
      title: "Early Study",
      date: "2026-12-29",
      startTime: "06:00",
      endTime: "07:30",
      status: "Scheduled",
      createdAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T00:00:00.000Z",
    };
    const cancelledEarly: StudySessionRecord = {
      ...earlySession,
      id: "sess-2",
      status: "Cancelled",
    };
    const conflicts = findSessionCommitmentConflicts(
      [earlySession, cancelledEarly],
      [recOvernight],
    );
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].session.id).toBe("sess-1");
    expect(conflicts[0].commitment.id).toBe("ro");
    expect(conflicts[0].segment.isOvernightContinuation).toBe(true);
  });
});
