import { config as loadEnv } from "dotenv";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";

loadEnv({ path: ".env.local" });
loadEnv({ path: ".env" });

function resolveTestDatabaseUrl(): string {
  const explicit = process.env.TEST_DATABASE_URL?.trim();
  if (explicit) return explicit;

  const base = process.env.DATABASE_URL?.trim();
  if (!base) {
    throw new Error(
      "TEST_DATABASE_URL or DATABASE_URL must be set to run DB tests.",
    );
  }

  const parsed = new URL(base);
  parsed.pathname = "/coursetrack_test";
  return parsed.toString();
}

function assertTestDatabase(connectionString: string): void {
  const parsed = new URL(connectionString);
  const dbName = parsed.pathname.replace(/^\/+/, "");
  if (dbName !== "coursetrack_test") {
    throw new Error(
      `SAFETY ABORT: DB tests refuse to run against database "${dbName}". Only "coursetrack_test" is permitted.`,
    );
  }
}

const testDatabaseUrl = resolveTestDatabaseUrl();
assertTestDatabase(testDatabaseUrl);

const pool = new Pool({ connectionString: testDatabaseUrl });
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

async function cleanupTestUsers() {
  // Cascades delete all owned records across every CourseTrack & Better Auth table
  await prisma.user.deleteMany({});
  await prisma.verification.deleteMany({});
}

beforeAll(async () => {
  const result = await pool.query<{ db: string }>(
    "SELECT current_database() AS db",
  );
  const actualDb = result.rows[0]?.db;
  if (actualDb !== "coursetrack_test") {
    throw new Error(
      `SAFETY ABORT: Connected database is "${actualDb}", expected "coursetrack_test".`,
    );
  }
});

beforeEach(async () => {
  await cleanupTestUsers();
});

afterAll(async () => {
  await cleanupTestUsers();
  await prisma.$disconnect();
  await pool.end();
});

describe("Phase 7B Prisma schema & PostgreSQL constraints (coursetrack_test)", () => {
  it("refuses non-coursetrack_test database names via safety guard", () => {
    expect(() =>
      assertTestDatabase("postgresql://u:p@127.0.0.1:5434/coursetrack"),
    ).toThrow("SAFETY ABORT");
    expect(() =>
      assertTestDatabase("postgresql://u:p@127.0.0.1:5434/postgres"),
    ).toThrow("SAFETY ABORT");
  });

  it("round-trips full workspace models including chapters, unknown durations, dates/times, Better Auth tables, and DataImportRun", async () => {
    const user = await prisma.user.create({
      data: {
        name: "Test User",
        email: "test-a@coursetrack.local",
        emailVerified: true,
      },
    });

    const session = await prisma.session.create({
      data: {
        userId: user.id,
        token: "tok-test-a-1",
        expiresAt: new Date("2027-01-15T00:00:00.000Z"),
        ipAddress: "127.0.0.1",
        userAgent: "vitest",
      },
    });

    const account = await prisma.account.create({
      data: {
        userId: user.id,
        accountId: user.email,
        providerId: "credential",
        password: "hashed-password-placeholder",
      },
    });

    const verification = await prisma.verification.create({
      data: {
        identifier: user.email,
        value: "verify-tok-1",
        expiresAt: new Date("2027-01-02T00:00:00.000Z"),
      },
    });

    const course = await prisma.course.create({
      data: {
        userId: user.id,
        slug: "sigma-8",
        clientId: "client-c1",
        title: "Sigma 8 Batch",
        shortTitle: "Sigma 8",
        description: "Full-stack + DSA",
        category: "CS",
        platform: "Apna College",
        courseUrl: "https://www.apnacollege.in/path-player?courseid=sigma-8",
        canonicalUrl: "https://www.apnacollege.in/path-player?courseid=sigma-8",
        totalDuration: 45,
        completedDuration: 0,
        progress: 0,
        status: "In Progress",
        priority: "High",
        targetDate: "2027-02-10",
        legacyScheduleJson: { recommendedDaily: "45 min / day" },
        legacyAssignmentsJson: [{ id: "a1", title: "Assignment 1" }],
      },
    });

    const mod = await prisma.courseModule.create({
      data: {
        courseId: course.id,
        userId: user.id,
        clientId: "client-m1",
        title: "Module 1: Java",
        order: 0,
        defaultOpen: true,
      },
    });

    const knownLesson = await prisma.courseLesson.create({
      data: {
        moduleId: mod.id,
        userId: user.id,
        clientId: "client-l1",
        title: "Variables",
        chapter: "Chapter 1: Intro",
        order: 0,
        duration: 45,
        durationKnown: true,
        type: "Video",
        completed: true,
        completedAt: new Date("2026-12-30T10:00:00.000Z"),
      },
    });

    const unknownLesson = await prisma.courseLesson.create({
      data: {
        moduleId: mod.id,
        userId: user.id,
        clientId: "client-l2",
        title: "Operators Notes",
        chapter: "Chapter 1: Intro",
        order: 1,
        duration: 0,
        durationKnown: false,
        sourceUrl: "https://www.apnacollege.in/path-player?courseid=sigma-8&unit=u1",
        type: "Reading",
      },
    });

    const task = await prisma.task.create({
      data: {
        userId: user.id,
        clientId: "client-t1",
        title: "Revise arrays",
        status: "Pending",
        priority: "High",
        dueDate: "2027-01-03",
        courseId: course.id,
        durationMinutes: 40,
      },
    });

    const studySession = await prisma.studySession.create({
      data: {
        userId: user.id,
        clientId: "client-s1",
        title: "Morning DSA",
        courseId: course.id,
        taskId: task.id,
        date: "2027-01-03",
        startTime: "07:00",
        endTime: "08:30",
        status: "Scheduled",
      },
    });

    const availDay = await prisma.availabilityDay.create({
      data: {
        userId: user.id,
        day: "mon",
        enabled: false,
        windows: {
          create: [{ userId: user.id, clientId: "w1", startTime: "18:00", endTime: "20:00" }],
        },
      },
      include: { windows: true },
    });

    const overnight = await prisma.commitment.create({
      data: {
        userId: user.id,
        clientId: "client-com-sleep",
        title: "Sleep",
        category: "Sleep",
        enabled: true,
        startTime: "23:00",
        endTime: "07:00",
        recurrence: "recurring",
        weekdays: ["mon", "tue", "wed"],
      },
    });

    const pref = await prisma.userPreference.create({
      data: {
        userId: user.id,
        displayName: "Test Learner",
        preferredStudyDays: ["mon", "wed", "fri"],
        notifications: {
          "daily-reminders": true,
          "deadline-reminders": true,
          "missed-task-reminders": false,
          "revision-reminders": true,
          "weekly-summary": true,
        },
      },
    });

    const integrationPref = await prisma.integrationPreference.create({
      data: {
        userId: user.id,
        preferredImportPlatform: "YouTube",
        dismissedNotices: ["notice-1"],
      },
    });

    const conv = await prisma.assistantConversation.create({
      data: {
        userId: user.id,
        clientId: "conv-1",
        title: "Study plan",
        messages: {
          create: [
            {
              userId: user.id,
              clientId: "msg-1",
              role: "assistant",
              content: "Focus on Sigma 8",
              status: "complete",
              sourceMode: "local-fallback",
              planCardJson: {
                title: "Plan",
                totalLabel: "45 min",
                items: [{ id: "p1", title: "Variables", durationLabel: "45 min", courseId: course.id }],
              },
              actionProposalsJson: [
                {
                  id: "act-1",
                  kind: "create_task",
                  summary: "Add task",
                  status: "pending",
                  payload: { title: "Revise", dueDate: "2027-01-03", priority: "High", courseId: course.id },
                },
              ],
            },
          ],
        },
      },
      include: { messages: true },
    });

    const importRun = await prisma.dataImportRun.create({
      data: {
        userId: user.id,
        idempotencyKey: "hash-abc-123",
        status: "completed",
        summaryJson: { coursesCreated: 1 },
        completedAt: new Date("2026-12-31T08:00:00.000Z"),
      },
    });

    expect(session.userId).toBe(user.id);
    expect(account.providerId).toBe("credential");
    expect(verification.identifier).toBe(user.email);
    expect(course.targetDate).toBe("2027-02-10");
    expect(knownLesson.chapter).toBe("Chapter 1: Intro");
    expect(unknownLesson.duration).toBe(0);
    expect(unknownLesson.durationKnown).toBe(false);
    expect(task.dueDate).toBe("2027-01-03");
    expect(studySession.date).toBe("2027-01-03");
    expect(studySession.startTime).toBe("07:00");
    expect(studySession.endTime).toBe("08:30");
    expect(availDay.enabled).toBe(false);
    expect(availDay.windows).toHaveLength(1);
    expect(overnight.startTime).toBe("23:00");
    expect(overnight.endTime).toBe("07:00");
    expect(overnight.weekdays).toEqual(["mon", "tue", "wed"]);
    expect(pref.dateFormat).toBe("mmm");
    expect(integrationPref.dismissedNotices).toEqual(["notice-1"]);
    expect(conv.messages).toHaveLength(1);
    expect(importRun.status).toBe("completed");
  });

  it("allows two courses for the same user with the same URL and enforces unique (userId, slug)", async () => {
    const userA = await prisma.user.create({
      data: { name: "User A", email: "a@coursetrack.local" },
    });
    const userB = await prisma.user.create({
      data: { name: "User B", email: "b@coursetrack.local" },
    });

    const sharedUrl = "https://www.youtube.com/playlist?list=PLSHARED123";
    const c1 = await prisma.course.create({
      data: {
        userId: userA.id,
        slug: "dsa-copy-1",
        clientId: "cid-1",
        title: "DSA Copy 1",
        shortTitle: "DSA 1",
        platform: "YouTube",
        courseUrl: sharedUrl,
        canonicalUrl: sharedUrl,
        status: "Not Started",
        priority: "Medium",
        targetDate: "2027-01-30",
      },
    });
    const c2 = await prisma.course.create({
      data: {
        userId: userA.id,
        slug: "dsa-copy-2",
        clientId: "cid-2",
        title: "DSA Copy 2",
        shortTitle: "DSA 2",
        platform: "YouTube",
        courseUrl: sharedUrl,
        canonicalUrl: sharedUrl,
        status: "Not Started",
        priority: "Medium",
        targetDate: "2027-01-30",
      },
    });

    expect(c1.id).not.toBe(c2.id);

    // Same user, duplicate slug MUST fail
    await expect(
      prisma.course.create({
        data: {
          userId: userA.id,
          slug: "dsa-copy-1",
          clientId: "cid-3",
          title: "Duplicate Slug",
          shortTitle: "Dup",
          platform: "YouTube",
          status: "Not Started",
          priority: "Medium",
          targetDate: "2027-01-30",
        },
      }),
    ).rejects.toThrow();

    // Different user, same slug MUST succeed
    const userBCourse = await prisma.course.create({
      data: {
        userId: userB.id,
        slug: "dsa-copy-1",
        clientId: "cid-1",
        title: "User B Course",
        shortTitle: "B1",
        platform: "YouTube",
        status: "Not Started",
        priority: "Low",
        targetDate: "2027-01-30",
      },
    });
    expect(userBCourse.slug).toBe("dsa-copy-1");
  });

  it("enforces StudySession endTime > startTime via SQL CHECK while allowing overnight Commitments", async () => {
    const user = await prisma.user.create({
      data: { name: "Time User", email: "time@coursetrack.local" },
    });

    // Equal start/end rejected
    await expect(
      prisma.studySession.create({
        data: {
          userId: user.id,
          title: "Invalid Zero Session",
          date: "2027-01-05",
          startTime: "10:00",
          endTime: "10:00",
          status: "Scheduled",
        },
      }),
    ).rejects.toThrow();

    // Overnight StudySession rejected
    await expect(
      prisma.studySession.create({
        data: {
          userId: user.id,
          title: "Invalid Overnight Session",
          date: "2027-01-05",
          startTime: "23:00",
          endTime: "07:00",
          status: "Scheduled",
        },
      }),
    ).rejects.toThrow();

    // Overnight Commitment MUST succeed
    const nightShift = await prisma.commitment.create({
      data: {
        userId: user.id,
        title: "Night Shift",
        category: "Work",
        startTime: "22:00",
        endTime: "06:00",
        recurrence: "one-time",
        weekdays: [],
        specificDate: "2027-01-05",
      },
    });
    expect(nightShift.startTime).toBe("22:00");
    expect(nightShift.endTime).toBe("06:00");
  });

  it("sets Task/StudySession foreign keys to NULL on Course/Task delete, and cascades on User/Course delete", async () => {
    const user = await prisma.user.create({
      data: { name: "Cascade User", email: "cascade@coursetrack.local" },
    });

    const course = await prisma.course.create({
      data: {
        userId: user.id,
        slug: "to-delete",
        title: "Delete Me",
        shortTitle: "Del",
        platform: "Other",
        status: "Not Started",
        priority: "Low",
        targetDate: "2027-01-30",
        modules: {
          create: {
            userId: user.id,
            title: "Mod 1",
            order: 0,
            lessons: {
              create: {
                userId: user.id,
                title: "Lesson 1",
                duration: 0,
                durationKnown: false,
              },
            },
          },
        },
      },
    });

    const task = await prisma.task.create({
      data: {
        userId: user.id,
        title: "Linked Task",
        status: "Pending",
        priority: "Medium",
        dueDate: "2027-01-05",
        courseId: course.id,
      },
    });

    const session = await prisma.studySession.create({
      data: {
        userId: user.id,
        title: "Linked Session",
        courseId: course.id,
        taskId: task.id,
        date: "2027-01-05",
        startTime: "10:00",
        endTime: "11:00",
        status: "Scheduled",
      },
    });

    // Deleting course cascades modules/lessons, SetNulls task.courseId and session.courseId
    await prisma.course.delete({ where: { id: course.id } });
    expect(await prisma.courseModule.count({ where: { userId: user.id } })).toBe(0);
    expect(await prisma.courseLesson.count({ where: { userId: user.id } })).toBe(0);
    expect((await prisma.task.findUnique({ where: { id: task.id } }))?.courseId).toBeNull();
    expect((await prisma.studySession.findUnique({ where: { id: session.id } }))?.courseId).toBeNull();
    expect((await prisma.studySession.findUnique({ where: { id: session.id } }))?.taskId).toBe(task.id);

    // Deleting task SetNulls session.taskId
    await prisma.task.delete({ where: { id: task.id } });
    expect((await prisma.studySession.findUnique({ where: { id: session.id } }))?.taskId).toBeNull();

    // Deleting user cascades remaining studySession
    await prisma.user.delete({ where: { id: user.id } });
    expect(await prisma.studySession.count({ where: { id: session.id } })).toBe(0);
  });
});
