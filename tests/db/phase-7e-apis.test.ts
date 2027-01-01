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
      `SAFETY ABORT: Phase 7E API tests refuse DB "${dbName}". Only "coursetrack_test" is permitted.`,
    );
  }
}

const testDatabaseUrl = resolveTestDatabaseUrl();
assertTestDatabase(testDatabaseUrl);

const pool = new Pool({ connectionString: testDatabaseUrl });
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

const activeUserRef: { id: string; email: string; name: string } | null = null;
let currentUser: { id: string; email: string; name: string } | null =
  activeUserRef;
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

import * as coursesRoute from "@/app/api/courses/route";
import * as courseByIdRoute from "@/app/api/courses/[id]/route";
import * as modulesRoute from "@/app/api/courses/[id]/modules/route";
import * as moduleByIdRoute from "@/app/api/courses/[id]/modules/[moduleId]/route";
import * as lessonsRoute from "@/app/api/courses/[id]/modules/[moduleId]/lessons/route";
import * as lessonByIdRoute from "@/app/api/courses/[id]/modules/[moduleId]/lessons/[lessonId]/route";
import * as tasksRoute from "@/app/api/tasks/route";
import * as taskByIdRoute from "@/app/api/tasks/[id]/route";
import * as sessionsRoute from "@/app/api/study-sessions/route";
import * as sessionByIdRoute from "@/app/api/study-sessions/[id]/route";
import { resetInMemoryRateLimitsForTests } from "@/lib/server/rate-limit";
import { createCourseForUser } from "@/lib/server/repositories/courses-repo";

const APP_ORIGIN = "http://localhost:3000";

function req(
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

let userA: { id: string; email: string; name: string };
let userB: { id: string; email: string; name: string };

beforeAll(async () => {
  const res = await pool.query<{ db: string }>("SELECT current_database() AS db");
  if (res.rows[0]?.db !== "coursetrack_test") {
    throw new Error(`SAFETY ABORT: connected to "${res.rows[0]?.db}"`);
  }
});

beforeEach(async () => {
  vi.stubEnv("BETTER_AUTH_URL", APP_ORIGIN);
  vi.stubEnv("WRITE_RATE_LIMIT_PER_MIN", "120");
  resetInMemoryRateLimitsForTests();
  dbHealthy = true;
  await prisma.user.deleteMany({});
  userA = await prisma.user.create({
    data: { name: "User A", email: "a@coursetrack.local" },
  });
  userB = await prisma.user.create({
    data: { name: "User B", email: "b@coursetrack.local" },
  });
  currentUser = userA;
});

afterEach(() => {
  vi.unstubAllEnvs();
});

afterAll(async () => {
  await prisma.user.deleteMany({});
  await prisma.$disconnect();
  await pool.end();
});

describe("Phase 7E Core Domain APIs (coursetrack_test)", () => {
  it("enforces 401 when unauthenticated, 503 when DB down, and 403 on cross-origin or missing-origin writes", async () => {
    currentUser = null;
    expect((await coursesRoute.GET(req("/api/courses"))).status).toBe(401);
    expect((await coursesRoute.POST(req("/api/courses", "POST", {}))).status).toBe(401);
    expect((await tasksRoute.GET(req("/api/tasks"))).status).toBe(401);
    expect((await sessionsRoute.GET(req("/api/study-sessions"))).status).toBe(401);

    dbHealthy = false;
    currentUser = userA;
    expect((await coursesRoute.GET(req("/api/courses"))).status).toBe(503);

    dbHealthy = true;
    expect(
      (await coursesRoute.POST(req("/api/courses", "POST", { title: "X", platform: "YouTube" }, "https://evil.example"))).status,
    ).toBe(403);
    expect(
      (await tasksRoute.POST(req("/api/tasks", "POST", { title: "X", priority: "Low", dueDate: "2027-01-05" }, null))).status,
    ).toBe(403);
    expect(
      (await sessionsRoute.POST(req("/api/study-sessions", "POST", {}, "https://evil.example"))).status,
    ).toBe(403);
  });

  it("rejects injected userId and invalid inputs via strict Zod schemas", async () => {
    const injectedCourse = await coursesRoute.POST(
      req("/api/courses", "POST", {
        title: "Hack",
        platform: "YouTube",
        userId: userB.id,
      }),
    );
    expect(injectedCourse.status).toBe(400);

    const badUrl = await coursesRoute.POST(
      req("/api/courses", "POST", {
        title: "Bad URL",
        platform: "Other",
        courseUrl: "javascript:alert(1)",
      }),
    );
    expect(badUrl.status).toBe(400);

    const badTaskDate = await tasksRoute.POST(
      req("/api/tasks", "POST", {
        title: "Bad date",
        priority: "High",
        dueDate: "2027-02-30",
      }),
    );
    expect(badTaskDate.status).toBe(400);

    const badSessionRange = await sessionsRoute.GET(
      req("/api/study-sessions?from=not-a-date"),
    );
    expect(badSessionRange.status).toBe(400);
  });

  it("handles full course/module/lesson CRUD, chapters, unknown durations, duplicates, edits, and old-link resolution", async () => {
    const sharedUrl = "https://www.youtube.com/playlist?list=PL7ETEST0001";
    const createRes = await coursesRoute.POST(
      req("/api/courses", "POST", {
        title: "Sigma DSA",
        description: "Test course",
        platform: "YouTube",
        courseUrl: sharedUrl,
        modules: [
          {
            title: "Module 1",
            lessons: [
              { title: "Arrays", chapter: "Ch 1", duration: 60, type: "Video" },
              {
                title: "Notes",
                chapter: "Ch 1",
                duration: 0,
                durationKnown: false,
                type: "Reading",
              },
            ],
          },
        ],
      }),
    );
    expect(createRes.status).toBe(201);
    const { course } = await createRes.json();
    expect(course.totalDuration).toBe(60);
    expect(course.status).toBe("Not Started");
    expect(course.modules[0].lessons[0].chapter).toBe("Ch 1");
    expect(course.modules[0].lessons[1].durationKnown).toBe(false);
    expect(course.modules[0].lessons[1].duration).toBe(0);

    // Duplicate URL blocked unless explicitly confirmed
    const dupBlocked = await coursesRoute.POST(
      req("/api/courses", "POST", {
        title: "Sigma DSA Copy",
        platform: "YouTube",
        courseUrl: sharedUrl,
      }),
    );
    expect(dupBlocked.status).toBe(409);
    expect((await dupBlocked.json()).code).toBe("DUPLICATE_COURSE");

    // Confirmed duplicate URL allowed as a separate course
    const dupAllowed = await coursesRoute.POST(
      req("/api/courses", "POST", {
        title: "Sigma DSA Copy",
        platform: "YouTube",
        courseUrl: sharedUrl,
        allowDuplicateUrl: true,
      }),
    );
    expect(dupAllowed.status).toBe(201);
    const copyCourse = (await dupAllowed.json()).course;
    expect(copyCourse.id).not.toBe(course.id);

    // Editing non-URL fields on a course sharing a URL succeeds
    const editPriority = await courseByIdRoute.PATCH(
      req(`/api/courses/${course.id}`, "PATCH", { priority: "Urgent" }),
      { params: Promise.resolve({ id: course.id }) },
    );
    expect(editPriority.status).toBe(200);

    // Changing URL to another course's URL is blocked
    const thirdRes = await coursesRoute.POST(
      req("/api/courses", "POST", {
        title: "Third Course",
        platform: "Other",
        courseUrl: "https://example.com/third",
      }),
    );
    const thirdCourse = (await thirdRes.json()).course;
    const dupEdit = await courseByIdRoute.PATCH(
      req(`/api/courses/${thirdCourse.id}`, "PATCH", { courseUrl: sharedUrl }),
      { params: Promise.resolve({ id: thirdCourse.id }) },
    );
    expect(dupEdit.status).toBe(409);

    // Old course links resolve by slug, id, then clientId within user's data
    await prisma.course.update({
      where: { id: course.id },
      data: { slug: "legacy-sigma-slug", clientId: "legacy-client-id" },
    });
    for (const lookup of ["legacy-sigma-slug", course.id, "legacy-client-id"]) {
      const r = await courseByIdRoute.GET(req(`/api/courses/${lookup}`), {
        params: Promise.resolve({ id: lookup }),
      });
      expect(r.status).toBe(200);
      expect((await r.json()).course.id).toBe(course.id);
    }

    // Complete known lesson in mixed known+unknown course -> 50% lesson-based progress, In Progress
    const modId = course.modules[0].id;
    const les1Id = course.modules[0].lessons[0].id;
    const les2Id = course.modules[0].lessons[1].id;
    const toggle1 = await lessonByIdRoute.PATCH(
      req(`/api/courses/${course.id}/modules/${modId}/lessons/${les1Id}`, "PATCH", {
        completed: true,
      }),
      { params: Promise.resolve({ id: course.id, moduleId: modId, lessonId: les1Id }) },
    );
    expect(toggle1.status).toBe(200);
    const after1 = (await toggle1.json()).course;
    expect(after1.progress).toBe(50);
    expect(after1.status).toBe("In Progress");

    // Pause preserves status on edit
    const paused = await courseByIdRoute.PATCH(
      req(`/api/courses/${course.id}`, "PATCH", { status: "Paused" }),
      { params: Promise.resolve({ id: course.id }) },
    );
    expect((await paused.json()).course.status).toBe("Paused");
    const editWhilePaused = await courseByIdRoute.PATCH(
      req(`/api/courses/${course.id}`, "PATCH", { category: "Algorithms" }),
      { params: Promise.resolve({ id: course.id }) },
    );
    expect((await editWhilePaused.json()).course.status).toBe("Paused");

    // Completing remaining unknown-duration lesson -> Completed
    const toggle2 = await lessonByIdRoute.PATCH(
      req(`/api/courses/${course.id}/modules/${modId}/lessons/${les2Id}`, "PATCH", {
        completed: true,
      }),
      { params: Promise.resolve({ id: course.id, moduleId: modId, lessonId: les2Id }) },
    );
    expect((await toggle2.json()).course.status).toBe("Completed");

    // Add module & lesson, then delete lesson & module
    const addMod = await modulesRoute.POST(
      req(`/api/courses/${course.id}/modules`, "POST", { title: "Module 2" }),
      { params: Promise.resolve({ id: course.id }) },
    );
    expect(addMod.status).toBe(201);
    const mod2Id = (await addMod.json()).course.modules[1].id;
    const addLes = await lessonsRoute.POST(
      req(`/api/courses/${course.id}/modules/${mod2Id}/lessons`, "POST", {
        title: "Graphs",
        duration: 30,
      }),
      { params: Promise.resolve({ id: course.id, moduleId: mod2Id }) },
    );
    expect(addLes.status).toBe(201);
    const les3Id = (await addLes.json()).course.modules[1].lessons[0].id;
    const delLes = await lessonByIdRoute.DELETE(
      req(`/api/courses/${course.id}/modules/${mod2Id}/lessons/${les3Id}`, "DELETE"),
      { params: Promise.resolve({ id: course.id, moduleId: mod2Id, lessonId: les3Id }) },
    );
    expect(delLes.status).toBe(200);
    const delMod = await moduleByIdRoute.DELETE(
      req(`/api/courses/${course.id}/modules/${mod2Id}`, "DELETE"),
      { params: Promise.resolve({ id: course.id, moduleId: mod2Id }) },
    );
    expect(delMod.status).toBe(200);
    expect((await delMod.json()).course.modules).toHaveLength(1);
  });

  it("enforces strict two-user isolation across EVERY method and ID route (404 on other user's data)", async () => {
    currentUser = userA;
    const cRes = await coursesRoute.POST(
      req("/api/courses", "POST", {
        title: "User A Private Course",
        platform: "YouTube",
        modules: [
          {
            title: "Mod A",
            lessons: [{ title: "Lesson A", duration: 30 }],
          },
        ],
      }),
    );
    const courseA = (await cRes.json()).course;
    const modA = courseA.modules[0].id;
    const lesA = courseA.modules[0].lessons[0].id;
    const rowA = await prisma.course.findUnique({ where: { id: courseA.id } });
    const slugA = rowA!.slug;

    const tRes = await tasksRoute.POST(
      req("/api/tasks", "POST", {
        title: "User A Task",
        priority: "High",
        dueDate: "2027-01-10",
        courseId: courseA.id,
      }),
    );
    const taskA = (await tRes.json()).task;

    const sRes = await sessionsRoute.POST(
      req("/api/study-sessions", "POST", {
        title: "User A Session",
        courseId: courseA.id,
        taskId: taskA.id,
        date: "2027-01-10",
        startTime: "09:00",
        endTime: "10:00",
      }),
    );
    const sessionA = (await sRes.json()).session;

    // Switch to User B
    currentUser = userB;
    expect((await (await coursesRoute.GET(req("/api/courses"))).json()).courses).toEqual([]);
    expect((await (await tasksRoute.GET(req("/api/tasks"))).json()).tasks).toEqual([]);
    expect((await (await sessionsRoute.GET(req("/api/study-sessions"))).json()).sessions).toEqual([]);

    // User B tries every Course/Module/Lesson route against User A IDs & slug -> 404
    expect((await courseByIdRoute.GET(req(`/api/courses/${courseA.id}`), { params: Promise.resolve({ id: courseA.id }) })).status).toBe(404);
    expect((await courseByIdRoute.GET(req(`/api/courses/${slugA}`), { params: Promise.resolve({ id: slugA }) })).status).toBe(404);
    expect((await courseByIdRoute.PATCH(req(`/api/courses/${courseA.id}`, "PATCH", { title: "Hijack" }), { params: Promise.resolve({ id: courseA.id }) })).status).toBe(404);
    expect((await courseByIdRoute.DELETE(req(`/api/courses/${courseA.id}`, "DELETE"), { params: Promise.resolve({ id: courseA.id }) })).status).toBe(404);
    expect((await modulesRoute.POST(req(`/api/courses/${courseA.id}/modules`, "POST", { title: "Evil Mod" }), { params: Promise.resolve({ id: courseA.id }) })).status).toBe(404);
    expect((await moduleByIdRoute.DELETE(req(`/api/courses/${courseA.id}/modules/${modA}`, "DELETE"), { params: Promise.resolve({ id: courseA.id, moduleId: modA }) })).status).toBe(404);
    expect((await lessonsRoute.POST(req(`/api/courses/${courseA.id}/modules/${modA}/lessons`, "POST", { title: "Evil Les" }), { params: Promise.resolve({ id: courseA.id, moduleId: modA }) })).status).toBe(404);
    expect((await lessonByIdRoute.PATCH(req(`/api/courses/${courseA.id}/modules/${modA}/lessons/${lesA}`, "PATCH", { completed: true }), { params: Promise.resolve({ id: courseA.id, moduleId: modA, lessonId: lesA }) })).status).toBe(404);
    expect((await lessonByIdRoute.DELETE(req(`/api/courses/${courseA.id}/modules/${modA}/lessons/${lesA}`, "DELETE"), { params: Promise.resolve({ id: courseA.id, moduleId: modA, lessonId: lesA }) })).status).toBe(404);

    // User B tries every Task & Session route against User A -> 404
    expect((await taskByIdRoute.GET(req(`/api/tasks/${taskA.id}`), { params: Promise.resolve({ id: taskA.id }) })).status).toBe(404);
    expect((await taskByIdRoute.PATCH(req(`/api/tasks/${taskA.id}`, "PATCH", { title: "Hijack" }), { params: Promise.resolve({ id: taskA.id }) })).status).toBe(404);
    expect((await taskByIdRoute.DELETE(req(`/api/tasks/${taskA.id}`, "DELETE"), { params: Promise.resolve({ id: taskA.id }) })).status).toBe(404);
    expect((await sessionByIdRoute.GET(req(`/api/study-sessions/${sessionA.id}`), { params: Promise.resolve({ id: sessionA.id }) })).status).toBe(404);
    expect((await sessionByIdRoute.PATCH(req(`/api/study-sessions/${sessionA.id}`, "PATCH", { title: "Hijack" }), { params: Promise.resolve({ id: sessionA.id }) })).status).toBe(404);
    expect((await sessionByIdRoute.DELETE(req(`/api/study-sessions/${sessionA.id}`, "DELETE"), { params: Promise.resolve({ id: sessionA.id }) })).status).toBe(404);

    // User B tries linking User A's course/task -> 404
    expect((await tasksRoute.POST(req("/api/tasks", "POST", { title: "Cross link", priority: "Low", dueDate: "2027-01-10", courseId: courseA.id }))).status).toBe(404);
    expect((await sessionsRoute.POST(req("/api/study-sessions", "POST", { title: "Cross link", date: "2027-01-10", startTime: "11:00", endTime: "12:00", courseId: courseA.id }))).status).toBe(404);
    expect((await sessionsRoute.POST(req("/api/study-sessions", "POST", { title: "Cross link", date: "2027-01-10", startTime: "11:00", endTime: "12:00", taskId: taskA.id }))).status).toBe(404);

    // Verify User A's records are completely intact
    expect((await prisma.course.findUnique({ where: { id: courseA.id } }))?.title).toBe("User A Private Course");
    expect((await prisma.task.findUnique({ where: { id: taskA.id } }))?.title).toBe("User A Task");
    expect((await prisma.studySession.findUnique({ where: { id: sessionA.id } }))?.title).toBe("User A Session");
  });

  it("enforces study session conflicts, adjacent slots, cancelled exclusion, self-exclusion, and write rate limiting", async () => {
    const s1Res = await sessionsRoute.POST(
      req("/api/study-sessions", "POST", {
        title: "Morning Block",
        date: "2027-01-10",
        startTime: "09:00",
        endTime: "10:00",
      }),
    );
    expect(s1Res.status).toBe(201);
    const s1 = (await s1Res.json()).session;

    // Overlapping slot rejected (409)
    const overlap = await sessionsRoute.POST(
      req("/api/study-sessions", "POST", {
        title: "Overlap",
        date: "2027-01-10",
        startTime: "09:30",
        endTime: "10:30",
      }),
    );
    expect(overlap.status).toBe(409);
    expect((await overlap.json()).code).toBe("SCHEDULE_CONFLICT");

    // Adjacent slot allowed (10:00-11:00)
    const adj = await sessionsRoute.POST(
      req("/api/study-sessions", "POST", {
        title: "Adjacent",
        date: "2027-01-10",
        startTime: "10:00",
        endTime: "11:00",
      }),
    );
    expect(adj.status).toBe(201);

    // Self-edit doesn't conflict with itself
    const selfEdit = await sessionByIdRoute.PATCH(
      req(`/api/study-sessions/${s1.id}`, "PATCH", { title: "Updated Morning" }),
      { params: Promise.resolve({ id: s1.id }) },
    );
    expect(selfEdit.status).toBe(200);

    // Cancelled slot doesn't conflict
    const cancelled = await sessionsRoute.POST(
      req("/api/study-sessions", "POST", {
        title: "Cancelled",
        date: "2027-01-10",
        startTime: "09:00",
        endTime: "10:00",
        status: "Cancelled",
      }),
    );
    expect(cancelled.status).toBe(201);

    // End <= Start rejected (400)
    const invalidTime = await sessionsRoute.POST(
      req("/api/study-sessions", "POST", {
        title: "Overnight",
        date: "2027-01-10",
        startTime: "23:00",
        endTime: "07:00",
      }),
    );
    expect(invalidTime.status).toBe(400);

    // Write rate limit returns 429 + Retry-After
    vi.stubEnv("WRITE_RATE_LIMIT_PER_MIN", "1");
    resetInMemoryRateLimitsForTests();
    const okWrite = await tasksRoute.POST(
      req("/api/tasks", "POST", { title: "One", priority: "Low", dueDate: "2027-01-11" }),
    );
    expect(okWrite.status).toBe(201);
    const blockedWrite = await tasksRoute.POST(
      req("/api/tasks", "POST", { title: "Two", priority: "Low", dueDate: "2027-01-11" }),
    );
    expect(blockedWrite.status).toBe(429);
    expect(blockedWrite.headers.get("Retry-After")).toBeTruthy();
  });

  it("rolls back course creation transaction cleanly when a nested write fails", async () => {
    // Inject a failure inside the real Prisma transaction via a spy on tx.course.create
    const origTx = prisma.$transaction.bind(prisma);
    const spy = vi.spyOn(prisma, "$transaction").mockImplementationOnce(
      async (fn: unknown) => {
        if (typeof fn === "function") {
          return origTx(async (tx) => {
            const origCreate = tx.course.create.bind(tx.course);
            tx.course.create = (async (args: Parameters<typeof tx.course.create>[0]) => {
              await origCreate(args);
              throw new Error("Simulated mid-transaction failure");
            }) as unknown as typeof tx.course.create;
            return fn(tx);
          });
        }
        throw new Error("Unexpected batch tx");
      },
    );

    await expect(
      createCourseForUser(prisma, userA.id, {
        title: "Should Roll Back",
        description: "",
        platform: "YouTube",
        modules: [{ title: "M1", lessons: [{ title: "L1", duration: 15 }] }],
      }),
    ).rejects.toThrow("Simulated mid-transaction failure");
    spy.mockRestore();

    expect(await prisma.course.count({ where: { userId: userA.id } })).toBe(0);
    expect(await prisma.courseModule.count({ where: { userId: userA.id } })).toBe(0);
    expect(await prisma.courseLesson.count({ where: { userId: userA.id } })).toBe(0);
  });
});
