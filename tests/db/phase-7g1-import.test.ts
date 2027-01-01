import { config as loadEnv } from "dotenv";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { PrismaClient } from "@/generated/prisma/client";

vi.mock("server-only", () => ({}));

loadEnv({ path: ".env.local" });
loadEnv({ path: ".env" });

function resolveTestDatabaseUrl(): string {
  const explicit = process.env.TEST_DATABASE_URL?.trim();
  if (explicit) return explicit;
  const base = process.env.DATABASE_URL?.trim();
  if (!base) throw new Error("DATABASE_URL or TEST_DATABASE_URL required.");
  const parsed = new URL(base);
  parsed.pathname = "/coursetrack_test";
  return parsed.toString();
}

function assertTestDatabase(connectionString: string): void {
  const dbName = new URL(connectionString).pathname.replace(/^\/+/, "");
  if (dbName !== "coursetrack_test") {
    throw new Error(
      `SAFETY ABORT: Phase 7G-1 import tests refuse DB "${dbName}". Only "coursetrack_test" is permitted.`,
    );
  }
}

const testDatabaseUrl = resolveTestDatabaseUrl();
assertTestDatabase(testDatabaseUrl);

const pool = new Pool({ connectionString: testDatabaseUrl });
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

let currentUser: { id: string; email: string; name: string } | null = null;
let dbHealthy = true;

vi.mock("@/lib/server/db", () => ({
  getPrisma: () => prisma,
  checkDatabaseHealth: async () => ({ ok: dbHealthy, configured: true }),
}));

vi.mock("@/lib/auth/auth", () => ({
  getAuth: () => ({
    api: {
      getSession: async () =>
        currentUser
          ? { user: currentUser, session: { id: `sess-${currentUser.id}` } }
          : null,
    },
  }),
}));

import * as importRoute from "@/app/api/import/local-data/route";
import * as exportRoute from "@/app/api/import/export/route";
import {
  BACKUP_KEY_NAMES,
  compareBackupsForVerification,
  computeSha256Hex,
  type BackupKeyName,
  type CourseTrackBackupFile,
  type ImportCommitSummary,
  type ImportPreviewReport,
} from "@/lib/backup-format";
import { WEEKDAY_ORDER } from "@/lib/availability-service";
import { createDefaultPreferencesConfig } from "@/lib/preferences-service";
import { commitLocalDataImport } from "@/lib/server/import-export";
import { resetInMemoryRateLimitsForTests } from "@/lib/server/rate-limit";

const APP_ORIGIN = "http://localhost:3000";

function makeReq(
  path: string,
  method = "GET",
  body?: unknown,
  origin: string | null = APP_ORIGIN,
): Request {
  const headers: Record<string, string> = {};
  if (origin !== null) headers.Origin = origin;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  return new Request(`${APP_ORIGIN}${path}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

async function buildBackup(
  overrides: Partial<Record<BackupKeyName, string | null>> = {},
): Promise<CourseTrackBackupFile> {
  const rawKeys: Record<BackupKeyName, string | null> = {
    courses: null,
    tasks: null,
    studySessions: null,
    availability: null,
    preferences: null,
    assistant: null,
    integrations: null,
    ...overrides,
  };
  const checksums = {} as Record<BackupKeyName, string | null>;
  for (const key of BACKUP_KEY_NAMES) {
    checksums[key] = rawKeys[key] === null ? null : await computeSha256Hex(rawKeys[key]!);
  }
  return {
    schemaVersion: 1,
    source: "browser-local-storage",
    exportedAt: "2026-12-31T10:00:00.000Z",
    rawKeys,
    checksums,
  };
}

function makeRealisticRawKeys(): Record<BackupKeyName, string | null> {
  const prefs = createDefaultPreferencesConfig();
  return {
    courses: JSON.stringify([
      {
        id: "local-sigma-8",
        title: "Sigma 8 DSA + Dev",
        shortTitle: "Sigma 8",
        description: "Primary course with chapters and unknown durations",
        category: "Programming",
        platform: "Apna College",
        courseUrl: "https://www.apnacollege.in/path-player?courseid=sigma-8",
        instructor: "Shradha Khapra",
        totalDuration: 60,
        status: "In Progress",
        priority: "Urgent",
        isUrgent: true,
        targetDate: "2027-02-15",
        icon: "code-2",
        modules: [
          {
            id: "mod-1",
            title: "Module 1: Java Basics",
            order: 0,
            defaultOpen: true,
            lessons: [
              {
                id: "les-1",
                title: "Variables",
                chapter: "Chapter 1: Introduction",
                duration: 25,
                durationKnown: true,
                type: "Video",
                completed: true,
                completedAt: "2026-12-20T09:00:00.000Z",
              },
              {
                id: "les-2",
                title: "Operators",
                chapter: "Chapter 1: Introduction",
                duration: 0,
                durationKnown: false,
                type: "Video",
                completed: false,
                completedAt: null,
              },
            ],
          },
        ],
      },
    ]),
    tasks: JSON.stringify([
      {
        id: "local-task-1",
        title: "Solve Arrays Sheet",
        description: "Complete 10 easy problems",
        status: "Completed",
        priority: "High",
        dueDate: "2026-12-30",
        courseId: "local-sigma-8",
        durationMinutes: 45,
        completedAt: "2026-12-30T18:00:00.000Z",
      },
    ]),
    studySessions: JSON.stringify([
      {
        id: "local-sess-1",
        title: "Morning DSA Block",
        description: "Focus on arrays",
        courseId: "local-sigma-8",
        taskId: "local-task-1",
        date: "2026-12-31",
        startTime: "09:00",
        endTime: "10:30",
        status: "Completed",
        completedAt: "2026-12-31T05:00:00.000Z",
      },
    ]),
    availability: JSON.stringify({
      version: 1,
      weekly: WEEKDAY_ORDER.map((day) => ({
        day,
        enabled: day === "mon" || day === "wed",
        windows:
          day === "mon" || day === "wed"
            ? [{ id: `w-${day}`, startTime: "08:00", endTime: "11:00" }]
            : [],
      })),
      commitments: [
        {
          id: "local-sleep",
          title: "Sleep",
          category: "Sleep",
          enabled: true,
          startTime: "23:00",
          endTime: "07:00",
          recurrence: "recurring",
          weekdays: ["mon", "tue", "wed"],
        },
      ],
    }),
    preferences: JSON.stringify({
      ...prefs,
      displayName: "Local Learner",
      dateFormat: "dmy",
      weekStartDay: "sun",
      density: "compact",
      defaultCoursePriority: "high",
    }),
    assistant: JSON.stringify([
      {
        id: "local-conv-1",
        title: "Sigma 8 Study Plan",
        messages: [
          {
            id: "local-msg-1",
            role: "user",
            content: "Plan my DSA week",
            status: "complete",
            createdAt: "2026-12-29T10:00:00.000Z",
          },
          {
            id: "local-msg-2",
            role: "assistant",
            content: "Here is your plan.",
            status: "complete",
            sourceMode: "local-fallback",
            createdAt: "2026-12-29T10:00:05.000Z",
            planCard: {
              title: "Weekly Focus",
              totalLabel: "90 min",
              items: [
                {
                  id: "pi-1",
                  title: "Review Arrays",
                  durationLabel: "90 min",
                  courseId: "local-sigma-8",
                },
              ],
            },
            actionProposals: [
              {
                id: "prop-sess",
                kind: "create_session",
                status: "pending",
                label: "Schedule session",
                summary: "Add 60m DSA session",
                payload: {
                  title: "DSA Practice",
                  date: "2027-01-02",
                  startTime: "10:00",
                  endTime: "11:00",
                  courseId: "local-sigma-8",
                  taskId: "local-task-1",
                },
              },
              {
                id: "prop-task",
                kind: "create_task",
                status: "pending",
                label: "Add task",
                summary: "Add Strings task",
                payload: {
                  title: "Strings Basics",
                  dueDate: "2027-01-03",
                  priority: "Medium",
                  courseId: "local-sigma-8",
                },
              },
              {
                id: "prop-resched",
                kind: "reschedule_session",
                status: "pending",
                label: "Reschedule",
                summary: "Move Morning DSA Block",
                payload: {
                  sessionId: "local-sess-1",
                  sessionTitle: "Morning DSA Block",
                  date: "2027-01-01",
                  startTime: "10:00",
                  endTime: "11:30",
                },
              },
            ],
          },
          {
            id: "local-msg-streaming",
            role: "assistant",
            content: "Partial interrupted reply",
            status: "streaming",
            createdAt: "2026-12-29T10:01:00.000Z",
          },
        ],
      },
    ]),
    integrations: JSON.stringify({
      version: 1,
      preferredImportPlatform: "Apna College",
      autoDetectPlatformFromUrl: true,
      showManualFallbackTips: false,
      dismissedNotices: ["notice-1"],
      updatedAt: "2026-12-30T00:00:00.000Z",
    }),
  };
}

describe("Phase 7G-1 backup, import, export & isolation", () => {
  let userA: { id: string; email: string; name: string };
  let userB: { id: string; email: string; name: string };

  beforeAll(async () => {
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    userA = await prisma.user.create({
      data: {
        email: `phase7g1-a-${suffix}@test.local`,
        name: "User A",
        emailVerified: true,
      },
      select: { id: true, email: true, name: true },
    });
    userB = await prisma.user.create({
      data: {
        email: `phase7g1-b-${suffix}@test.local`,
        name: "User B",
        emailVerified: true,
      },
      select: { id: true, email: true, name: true },
    });
  });

  afterAll(async () => {
    if (userA) await prisma.user.delete({ where: { id: userA.id } }).catch(() => {});
    if (userB) await prisma.user.delete({ where: { id: userB.id } }).catch(() => {});
    await prisma.$disconnect();
    await pool.end();
  });

  beforeEach(async () => {
    resetInMemoryRateLimitsForTests();
    dbHealthy = true;
    currentUser = userA;
    for (const uid of [userA.id, userB.id]) {
      await prisma.dataImportRun.deleteMany({ where: { userId: uid } });
      await prisma.assistantMessage.deleteMany({ where: { userId: uid } });
      await prisma.assistantConversation.deleteMany({ where: { userId: uid } });
      await prisma.studySession.deleteMany({ where: { userId: uid } });
      await prisma.task.deleteMany({ where: { userId: uid } });
      await prisma.course.deleteMany({ where: { userId: uid } });
      await prisma.commitment.deleteMany({ where: { userId: uid } });
      await prisma.availabilityDay.deleteMany({ where: { userId: uid } });
      await prisma.userPreference.deleteMany({ where: { userId: uid } });
      await prisma.integrationPreference.deleteMany({ where: { userId: uid } });
    }
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("enforces 401 unauthenticated, 403 cross-origin, and 400 BACKUP_REQUIRED", async () => {
    const backup = await buildBackup();

    currentUser = null;
    expect(
      (await importRoute.POST(makeReq("/api/import/local-data", "POST", { backup, dryRun: true }))).status,
    ).toBe(401);
    expect((await exportRoute.GET(makeReq("/api/import/export"))).status).toBe(401);

    currentUser = userA;
    expect(
      (
        await importRoute.POST(
          makeReq(
            "/api/import/local-data",
            "POST",
            { backup, dryRun: true },
            "https://evil.example",
          ),
        )
      ).status,
    ).toBe(403);

    const noBackupRes = await importRoute.POST(
      makeReq("/api/import/local-data", "POST", {
        backup,
        dryRun: false,
        backupDownloadedConfirmed: false,
      }),
    );
    expect(noBackupRes.status).toBe(400);
    const noBackupJson = (await noBackupRes.json()) as { code: string };
    expect(noBackupJson.code).toBe("BACKUP_REQUIRED");
  });

  it("performs dry-run preview (0 writes), full atomic round trip, ID remapping, streaming recovery, verification & idempotent retry", async () => {
    const rawKeys = makeRealisticRawKeys();
    const backup = await buildBackup(rawKeys);

    // 1. Preview writes nothing
    const previewRes = await importRoute.POST(
      makeReq("/api/import/local-data", "POST", { backup, dryRun: true }),
    );
    expect(previewRes.status).toBe(200);
    const { preview } = (await previewRes.json()) as { preview: ImportPreviewReport };
    expect(preview.counts.courses).toBe(1);
    expect(preview.counts.lessonsWithChapter).toBe(2);
    expect(preview.counts.lessonsUnknownDuration).toBe(1);
    expect(preview.counts.overnightCommitments).toBe(1);
    expect(preview.counts.remappableRefs).toBe(5);
    expect(preview.warnings.some((w) => w.code === "STREAMING_RECOVERED")).toBe(true);
    expect(preview.invalidRecords).toHaveLength(0);
    expect(await prisma.course.count({ where: { userId: userA.id } })).toBe(0);
    expect(await prisma.dataImportRun.count({ where: { userId: userA.id } })).toBe(0);

    // 2. Commit import
    const commitRes = await importRoute.POST(
      makeReq("/api/import/local-data", "POST", {
        backup,
        dryRun: false,
        backupDownloadedConfirmed: true,
      }),
    );
    expect(commitRes.status).toBe(200);
    const { summary } = (await commitRes.json()) as { summary: ImportCommitSummary };
    expect(summary.alreadyImported).toBe(false);
    expect(summary.created.courses).toBe(1);
    expect(summary.created.tasks).toBe(1);
    expect(summary.created.studySessions).toBe(1);
    expect(summary.created.commitments).toBe(1);
    expect(summary.created.preferences).toBe(1);
    expect(summary.created.integrations).toBe(1);
    expect(summary.created.conversations).toBe(1);
    expect(summary.remappedRefs).toBe(8); // 1 task + 2 session + 1 planCard + 4 proposal refs

    // 3. Check persisted fidelity & assistant ID remapping
    const dbCourse = await prisma.course.findFirstOrThrow({
      where: { userId: userA.id, clientId: "local-sigma-8" },
      include: { modules: { include: { lessons: { orderBy: { order: "asc" } } } } },
    });
    const dbTask = await prisma.task.findFirstOrThrow({
      where: { userId: userA.id, clientId: "local-task-1" },
    });
    const dbSession = await prisma.studySession.findFirstOrThrow({
      where: { userId: userA.id, clientId: "local-sess-1" },
    });
    expect(dbCourse.modules[0].lessons[0].chapter).toBe("Chapter 1: Introduction");
    expect(dbCourse.modules[0].lessons[0].completedAt?.toISOString()).toBe(
      "2026-12-20T09:00:00.000Z",
    );
    expect(dbCourse.modules[0].lessons[1].durationKnown).toBe(false);
    expect(dbCourse.modules[0].lessons[1].duration).toBe(0);
    expect(dbTask.courseId).toBe(dbCourse.id);
    expect(dbTask.completedAt?.toISOString()).toBe("2026-12-30T18:00:00.000Z");
    expect(dbSession.courseId).toBe(dbCourse.id);
    expect(dbSession.taskId).toBe(dbTask.id);
    expect(dbSession.completedAt?.toISOString()).toBe("2026-12-31T05:00:00.000Z");

    const dbCommit = await prisma.commitment.findFirstOrThrow({
      where: { userId: userA.id, clientId: "local-sleep" },
    });
    expect(dbCommit.startTime).toBe("23:00");
    expect(dbCommit.endTime).toBe("07:00");

    const msgWithPlan = await prisma.assistantMessage.findFirstOrThrow({
      where: { userId: userA.id, clientId: "local-msg-2" },
    });
    const planCard = msgWithPlan.planCardJson as { items: Array<{ courseId?: string }> };
    expect(planCard.items[0].courseId).toBe(dbCourse.id);
    const proposals = msgWithPlan.actionProposalsJson as Array<{
      kind: string;
      payload: Record<string, string>;
    }>;
    expect(proposals[0].payload.courseId).toBe(dbCourse.id);
    expect(proposals[0].payload.taskId).toBe(dbTask.id);
    expect(proposals[1].payload.courseId).toBe(dbCourse.id);
    expect(proposals[2].payload.sessionId).toBe(dbSession.id);

    const streamingMsg = await prisma.assistantMessage.findFirstOrThrow({
      where: { userId: userA.id, clientId: "local-msg-streaming" },
    });
    expect(streamingMsg.status).toBe("error");

    // 4. Verify via export endpoint + field-level comparison
    const exportRes = await exportRoute.GET(makeReq("/api/import/export"));
    expect(exportRes.status).toBe(200);
    const { backup: dbExport } = (await exportRes.json()) as {
      backup: CourseTrackBackupFile;
    };
    const verification = compareBackupsForVerification(rawKeys, dbExport.rawKeys);
    // 7 exact matches: course (incl. modules/lessons), task (incl. courseId link),
    // studySession (incl. courseId+taskId links), availability weekly windows,
    // overnight commitment, preferences, integration preferences.
    expect(verification.matches).toBe(7);
    expect(verification.keptExisting).toBe(0);
    expect(verification.copied).toBe(0);
    expect(verification.missingInDb).toBe(0);
    expect(verification.extraInDb).toBe(0);
    // Conversation honestly reports the recovered streaming -> error message
    expect(verification.mismatches).toBe(1);
    const convDiff = verification.diffs.find((d) => d.entity === "Conversation")!;
    expect(convDiff.status).toBe("mismatch");
    expect(convDiff.mismatches).toEqual(
      expect.arrayContaining([
        "message[local-msg-streaming].status(streaming vs error)",
        "message[local-msg-streaming].errorMessage",
      ]),
    );

    // 5. Idempotent retry produces zero duplicates
    const retryRes = await importRoute.POST(
      makeReq("/api/import/local-data", "POST", {
        backup,
        dryRun: false,
        backupDownloadedConfirmed: true,
      }),
    );
    expect(retryRes.status).toBe(200);
    const { summary: retrySummary } = (await retryRes.json()) as {
      summary: ImportCommitSummary;
    };
    expect(retrySummary.alreadyImported).toBe(true);
    expect(await prisma.course.count({ where: { userId: userA.id } })).toBe(1);
    expect(await prisma.task.count({ where: { userId: userA.id } })).toBe(1);
    expect(await prisma.studySession.count({ where: { userId: userA.id } })).toBe(1);
  });

  it("imports two courses sharing the same URL as two separate courses with a SHARED_URL warning", async () => {
    const sharedUrl = "https://www.youtube.com/playlist?list=PL_SHARED_TEST_123";
    const backup = await buildBackup({
      courses: JSON.stringify([
        {
          id: "course-url-1",
          title: "Playlist First Copy",
          platform: "YouTube",
          courseUrl: sharedUrl,
          targetDate: "2027-02-01",
          modules: [],
        },
        {
          id: "course-url-2",
          title: "Playlist Second Copy",
          platform: "YouTube",
          courseUrl: sharedUrl,
          targetDate: "2027-03-01",
          modules: [],
        },
      ]),
    });

    const previewRes = await importRoute.POST(
      makeReq("/api/import/local-data", "POST", { backup, dryRun: true }),
    );
    const { preview } = (await previewRes.json()) as { preview: ImportPreviewReport };
    expect(preview.willCreate.courses).toBe(2);
    expect(preview.warnings.some((w) => w.code === "SHARED_URL")).toBe(true);

    const commitRes = await importRoute.POST(
      makeReq("/api/import/local-data", "POST", {
        backup,
        dryRun: false,
        backupDownloadedConfirmed: true,
      }),
    );
    expect(commitRes.status).toBe(200);
    const courses = await prisma.course.findMany({ where: { userId: userA.id } });
    expect(courses).toHaveLength(2);
  });

  it("handles same-clientId conflicts with 409 when unresolved, plus keep, overwrite and copy choices", async () => {
    const seedCourse = await prisma.course.create({
      data: {
        userId: userA.id,
        slug: "cid-conflict",
        clientId: "cid-conflict",
        title: "Original DB Course",
        shortTitle: "Original DB",
        platform: "Udemy",
        status: "Not Started",
        priority: "Medium",
        targetDate: "2027-01-15",
      },
    });
    await prisma.task.create({
      data: {
        userId: userA.id,
        clientId: "tid-keep",
        title: "Original Keep Task",
        status: "Pending",
        priority: "Low",
        dueDate: "2027-01-10",
      },
    });
    await prisma.task.create({
      data: {
        userId: userA.id,
        clientId: "tid-copy",
        title: "Original Copy Task",
        status: "Pending",
        priority: "Medium",
        dueDate: "2027-01-12",
      },
    });

    const backup = await buildBackup({
      courses: JSON.stringify([
        {
          id: "cid-conflict",
          title: "Updated Backup Course",
          platform: "Udemy",
          targetDate: "2027-02-20",
          modules: [{ id: "m1", title: "New Mod", lessons: [{ id: "l1", title: "New Lesson", duration: 15 }] }],
        },
      ]),
      tasks: JSON.stringify([
        { id: "tid-keep", title: "Incoming Keep Task", status: "Completed", priority: "High", dueDate: "2027-01-10" },
        { id: "tid-copy", title: "Incoming Copy Task", status: "In Progress", priority: "High", dueDate: "2027-01-20" },
      ]),
    });

    // Unresolved -> 409
    const unresolvedRes = await importRoute.POST(
      makeReq("/api/import/local-data", "POST", {
        backup,
        dryRun: false,
        backupDownloadedConfirmed: true,
      }),
    );
    expect(unresolvedRes.status).toBe(409);

    // Apply overwrite + keep + copy
    const resolvedRes = await importRoute.POST(
      makeReq("/api/import/local-data", "POST", {
        backup,
        dryRun: false,
        backupDownloadedConfirmed: true,
        conflictResolutions: {
          "courses:cid-conflict": "overwrite",
          "tasks:tid-keep": "keep",
          "tasks:tid-copy": "copy",
        },
      }),
    );
    expect(resolvedRes.status).toBe(200);
    const { summary } = (await resolvedRes.json()) as { summary: ImportCommitSummary };
    expect(summary.updated.courses).toBe(1);
    expect(summary.keptExisting.tasks).toBe(1);
    expect(summary.copied.tasks).toBe(1);

    const updatedCourse = await prisma.course.findUniqueOrThrow({
      where: { id: seedCourse.id },
      include: { modules: { include: { lessons: true } } },
    });
    expect(updatedCourse.title).toBe("Updated Backup Course");
    expect(updatedCourse.modules[0].lessons).toHaveLength(1);

    const keptTask = await prisma.task.findFirstOrThrow({
      where: { userId: userA.id, clientId: "tid-keep" },
    });
    expect(keptTask.title).toBe("Original Keep Task");

    const copiedTasks = await prisma.task.findMany({
      where: { userId: userA.id, clientId: { startsWith: "tid-copy" } },
    });
    expect(copiedTasks).toHaveLength(2);
    expect(copiedTasks.map((t) => t.clientId).sort()).toEqual(["tid-copy", "tid-copy-copy-2"]);
  });

  it("reports invalid records and malformed JSON without silently dropping valid records", async () => {
    const backup = await buildBackup({
      courses: JSON.stringify([
        { id: "valid-c", title: "Valid Course", platform: "Other", targetDate: "2027-02-01", modules: [] },
        { id: "bad-c", title: "", platform: "InvalidPlatform", targetDate: "not-a-date" },
      ]),
      tasks: "{corrupted-raw-json",
      integrations: JSON.stringify({
        preferredImportPlatform: "YouTube",
        apiKey: "should-be-rejected",
      }),
    });

    const res = await importRoute.POST(
      makeReq("/api/import/local-data", "POST", {
        backup,
        dryRun: false,
        backupDownloadedConfirmed: true,
      }),
    );
    expect(res.status).toBe(200);
    const { summary } = (await res.json()) as { summary: ImportCommitSummary };
    expect(summary.created.courses).toBe(1);
    expect(summary.invalidCount).toBe(3); // bad course + malformed tasks + forbidden integrations key
    expect(summary.warnings.some((w) => w.code === "INVALID_KEY_JSON" && w.key === "tasks")).toBe(true);
    expect(await prisma.course.count({ where: { userId: userA.id } })).toBe(1);
  });

  it("rejects payloads over the default 4 MB limit and accepts > 5 MB when IMPORT_MAX_BYTES is raised to 16 MB", async () => {
    // Generate ~5.5 MB description content inside valid backup JSON
    const largeDescription = "x".repeat(5_500_000);
    const backup = await buildBackup({
      courses: JSON.stringify([
        {
          id: "large-course",
          title: "Large Payload Course",
          description: largeDescription,
          platform: "Other",
          targetDate: "2027-06-01",
          modules: [],
        },
      ]),
    });

    const payloadBytes = new TextEncoder().encode(JSON.stringify({ backup, dryRun: true })).length;
    expect(payloadBytes).toBeGreaterThan(5 * 1024 * 1024);

    // Default 4 MB limit rejects the payload with HTTP 413
    const prevLimit = process.env.IMPORT_MAX_BYTES;
    delete process.env.IMPORT_MAX_BYTES;
    try {
      const rejectedRes = await importRoute.POST(
        makeReq("/api/import/local-data", "POST", { backup, dryRun: true }),
      );
      expect(rejectedRes.status).toBe(413);
      const rejectedBody = (await rejectedRes.json()) as { code: string; error: string };
      expect(rejectedBody.code).toBe("PAYLOAD_TOO_LARGE");
      expect(rejectedBody.error).toMatch(/4 MB/i);

      // Raised self-hosted 16 MB limit accepts the payload
      process.env.IMPORT_MAX_BYTES = String(16 * 1024 * 1024);
      const previewRes = await importRoute.POST(
        makeReq("/api/import/local-data", "POST", { backup, dryRun: true }),
      );
      expect(previewRes.status).toBe(200);
      const { preview } = (await previewRes.json()) as { preview: ImportPreviewReport };
      expect(preview.counts.courses).toBe(1);
      expect(preview.willCreate.courses).toBe(1);
    } finally {
      if (prevLimit === undefined) delete process.env.IMPORT_MAX_BYTES;
      else process.env.IMPORT_MAX_BYTES = prevLimit;
    }
  });

  it("rolls back the entire transaction when a write fails midway", async () => {
    const backup = await buildBackup({
      courses: JSON.stringify([
        { id: "rb-course", title: "Rollback Course", platform: "Other", targetDate: "2027-02-01", modules: [] },
      ]),
      tasks: JSON.stringify([
        { id: "rb-task", title: "Rollback Task", status: "Pending", priority: "Medium", dueDate: "2027-02-02", courseId: "rb-course" },
      ]),
      studySessions: JSON.stringify([
        { id: "rb-sess", title: "Rollback Session", date: "2027-02-03", startTime: "10:00", endTime: "11:00", status: "Scheduled", courseId: "rb-course" },
      ]),
    });

    const originalTx = prisma.$transaction.bind(prisma);
    vi.spyOn(prisma, "$transaction").mockImplementationOnce(
      async (fn: unknown, opts?: unknown) =>
        originalTx(
          async (tx) => {
            tx.studySession.create = (async () => {
              throw new Error("Simulated mid-transaction failure");
            }) as unknown as typeof tx.studySession.create;
            return (fn as (client: typeof tx) => Promise<unknown>)(tx);
          },
          opts as { maxWait?: number; timeout?: number },
        ) as Promise<never>,
    );

    await expect(
      commitLocalDataImport(prisma, userA.id, backup),
    ).rejects.toThrow("Simulated mid-transaction failure");

    expect(await prisma.course.count({ where: { userId: userA.id } })).toBe(0);
    expect(await prisma.task.count({ where: { userId: userA.id } })).toBe(0);
    expect(await prisma.studySession.count({ where: { userId: userA.id } })).toBe(0);
    expect(await prisma.dataImportRun.count({ where: { userId: userA.id } })).toBe(0);
  });

  it("isolates imports and database exports strictly per signed-in user", async () => {
    const sharedBackup = await buildBackup({
      courses: JSON.stringify([
        { id: "iso-course", title: "User A Course", platform: "Other", targetDate: "2027-02-01", modules: [] },
      ]),
    });

    currentUser = userA;
    expect(
      (
        await importRoute.POST(
          makeReq("/api/import/local-data", "POST", {
            backup: sharedBackup,
            dryRun: false,
            backupDownloadedConfirmed: true,
          }),
        )
      ).status,
    ).toBe(200);

    // User B sees empty export
    currentUser = userB;
    const exportBRes = await exportRoute.GET(makeReq("/api/import/export"));
    const { backup: exportB } = (await exportBRes.json()) as { backup: CourseTrackBackupFile };
    expect(JSON.parse(exportB.rawKeys.courses ?? "[]")).toHaveLength(0);

    // User B importing same clientId creates its own separate course
    const backupB = await buildBackup({
      courses: JSON.stringify([
        { id: "iso-course", title: "User B Course", platform: "Other", targetDate: "2027-02-01", modules: [] },
      ]),
    });
    const importBRes = await importRoute.POST(
      makeReq("/api/import/local-data", "POST", {
        backup: backupB,
        dryRun: false,
        backupDownloadedConfirmed: true,
      }),
    );
    expect(importBRes.status).toBe(200);

    const courseA = await prisma.course.findFirstOrThrow({
      where: { userId: userA.id, clientId: "iso-course" },
    });
    const courseB = await prisma.course.findFirstOrThrow({
      where: { userId: userB.id, clientId: "iso-course" },
    });
    expect(courseA.id).not.toBe(courseB.id);
    expect(courseA.title).toBe("User A Course");
    expect(courseB.title).toBe("User B Course");
  });
});
