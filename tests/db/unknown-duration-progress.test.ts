import { config as loadEnv } from "dotenv";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import {
  afterAll,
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

const dbUrl = resolveTestDatabaseUrl();
const dbName = new URL(dbUrl).pathname.replace(/^\/+/, "");
if (dbName !== "coursetrack_test") {
  throw new Error(
    `SAFETY ABORT: unknown-duration DB tests refuse DB "${dbName}". Only "coursetrack_test" is permitted.`,
  );
}

const pool = new Pool({ connectionString: dbUrl });
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

let currentUser: { id: string; email: string; name: string } | null = null;

vi.mock("@/lib/server/db", () => ({
  getPrisma: () => prisma,
  checkDatabaseHealth: async () => ({ ok: true, configured: true }),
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
import { resetInMemoryRateLimitsForTests } from "@/lib/server/rate-limit";

const BASE_URL = "http://localhost:3000";

describe("Live course progress for stale DB records (coursetrack_test)", () => {
  let user: { id: string; email: string; name: string };
  let courseId: string;

  beforeAll(async () => {
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    user = await prisma.user.create({
      data: {
        email: `prog-${suffix}@test.local`,
        name: "Progress Tester",
        emailVerified: true,
      },
      select: { id: true, email: true, name: true },
    });

    // Seed an existing course with STALE stored progress: 0 and 9/168 completed unknown-duration lessons
    const created = await prisma.course.create({
      data: {
        userId: user.id,
        slug: `sigma-8-stale-${suffix}`,
        title: "Sigma 8 Stale",
        shortTitle: "Sigma 8",
        platform: "Apna College",
        status: "In Progress",
        priority: "High",
        targetDate: "2027-06-01",
        totalDuration: 0,
        completedDuration: 0,
        progress: 0,
        modules: {
          create: {
            userId: user.id,
            title: "Module 1",
            order: 0,
            defaultOpen: true,
            lessons: {
              create: Array.from({ length: 168 }, (_, i) => ({
                userId: user.id,
                title: `Lesson ${i + 1}`,
                order: i,
                duration: 0,
                durationKnown: false,
                type: "Video",
                completed: i < 9,
                completedAt: i < 9 ? new Date("2027-01-01T00:00:00.000Z") : null,
              })),
            },
          },
        },
      },
      select: { id: true },
    });
    courseId = created.id;
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { id: user.id } }).catch(() => {});
    await prisma.$disconnect();
    await pool.end();
  });

  beforeEach(() => {
    resetInMemoryRateLimitsForTests();
    currentUser = user;
  });

  it("returns 5% live progress from GET /api/courses and GET /api/courses/[id] without toggling lessons", async () => {
    const listRes = await coursesRoute.GET(
      new Request(`${BASE_URL}/api/courses`),
    );
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as {
      courses: Array<{
        id: string;
        progress: number;
        totalDuration: number;
        completedDuration: number;
        status: string;
      }>;
    };
    const listed = listBody.courses.find((c) => c.id === courseId);
    expect(listed).toBeDefined();
    expect(listed!.progress).toBe(5);
    expect(listed!.totalDuration).toBe(0);
    expect(listed!.completedDuration).toBe(0);
    expect(listed!.status).toBe("In Progress");

    const singleRes = await courseByIdRoute.GET(
      new Request(`${BASE_URL}/api/courses/${courseId}`),
      { params: Promise.resolve({ id: courseId }) },
    );
    expect(singleRes.status).toBe(200);
    const singleBody = (await singleRes.json()) as {
      course: { progress: number; status: string };
    };
    expect(singleBody.course.progress).toBe(5);
    expect(singleBody.course.status).toBe("In Progress");
  });
});
