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
      `SAFETY ABORT: Phase 7F API tests refuse DB "${dbName}". Only "coursetrack_test" is permitted.`,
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

import * as availabilityRoute from "@/app/api/availability/route";
import * as commitmentsRoute from "@/app/api/commitments/route";
import * as commitmentByIdRoute from "@/app/api/commitments/[id]/route";
import * as preferencesRoute from "@/app/api/preferences/route";
import * as integrationPrefsRoute from "@/app/api/integrations/preferences/route";
import * as conversationsRoute from "@/app/api/assistant/conversations/route";
import * as conversationByIdRoute from "@/app/api/assistant/conversations/[id]/route";
import * as messagesRoute from "@/app/api/assistant/conversations/[id]/messages/route";
import { WEEKDAY_ORDER } from "@/lib/availability-service";
import { createDefaultPreferencesConfig } from "@/lib/preferences-service";
import { resetInMemoryRateLimitsForTests } from "@/lib/server/rate-limit";
import { replaceWeeklyAvailabilityForUser } from "@/lib/server/repositories/availability-repo";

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

function makeNeutralWeekly() {
  return WEEKDAY_ORDER.map((day) => ({
    day,
    enabled: false,
    windows: [] as Array<{ startTime: string; endTime: string }>,
  }));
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

describe("Phase 7F Remaining APIs (coursetrack_test)", () => {
  it("enforces 401 unauthenticated, 503 DB down, and 403 cross-origin/missing-origin writes", async () => {
    currentUser = null;
    expect((await availabilityRoute.GET(req("/api/availability"))).status).toBe(401);
    expect((await commitmentsRoute.GET(req("/api/commitments"))).status).toBe(401);
    expect((await preferencesRoute.GET(req("/api/preferences"))).status).toBe(401);
    expect((await integrationPrefsRoute.GET(req("/api/integrations/preferences"))).status).toBe(401);
    expect((await conversationsRoute.GET(req("/api/assistant/conversations"))).status).toBe(401);

    dbHealthy = false;
    currentUser = userA;
    expect((await preferencesRoute.GET(req("/api/preferences"))).status).toBe(503);

    dbHealthy = true;
    expect((await availabilityRoute.PUT(req("/api/availability", "PUT", { weekly: makeNeutralWeekly() }, "https://evil.example"))).status).toBe(403);
    expect((await commitmentsRoute.POST(req("/api/commitments", "POST", {}, null))).status).toBe(403);
    expect((await preferencesRoute.PUT(req("/api/preferences", "PUT", {}, "https://evil.example"))).status).toBe(403);
    expect((await integrationPrefsRoute.PUT(req("/api/integrations/preferences", "PUT", {}, null))).status).toBe(403);
    expect((await conversationsRoute.POST(req("/api/assistant/conversations", "POST", {}, "https://evil.example"))).status).toBe(403);
  });

  it("handles neutral availability defaults, atomic replace, validation, and rollback", async () => {
    // Returns neutral disabled defaults without writing rows
    const getInitial = await availabilityRoute.GET(req("/api/availability"));
    const initBody = await getInitial.json();
    expect(getInitial.status).toBe(200);
    expect(initBody.isDefault).toBe(true);
    expect(initBody.availability.weekly.every((d: { enabled: boolean }) => !d.enabled)).toBe(true);
    expect(await prisma.availabilityDay.count({ where: { userId: userA.id } })).toBe(0);

    // Valid atomic replace
    const weekly = makeNeutralWeekly();
    weekly[0] = {
      day: "mon",
      enabled: true,
      windows: [
        { startTime: "18:00", endTime: "20:00" },
        { startTime: "07:00", endTime: "09:00" },
      ],
    };
    const putOk = await availabilityRoute.PUT(req("/api/availability", "PUT", { weekly }));
    expect(putOk.status).toBe(200);
    const saved = (await putOk.json()).weekly;
    expect(saved[0].windows.map((w: { startTime: string }) => w.startTime)).toEqual([
      "07:00",
      "18:00",
    ]);

    // Reject overlapping windows and enabled day with 0 windows
    const badOverlap = makeNeutralWeekly();
    badOverlap[0] = {
      day: "mon",
      enabled: true,
      windows: [
        { startTime: "09:00", endTime: "11:00" },
        { startTime: "10:00", endTime: "12:00" },
      ],
    };
    expect((await availabilityRoute.PUT(req("/api/availability", "PUT", { weekly: badOverlap }))).status).toBe(400);

    const badEmpty = makeNeutralWeekly();
    badEmpty[0] = { day: "mon", enabled: true, windows: [] };
    expect((await availabilityRoute.PUT(req("/api/availability", "PUT", { weekly: badEmpty }))).status).toBe(400);

    // Mid-transaction failure rolls back without losing previous windows
    const origTx = prisma.$transaction.bind(prisma);
    const spy = vi.spyOn(prisma, "$transaction").mockImplementationOnce(async (fn: unknown) => {
      if (typeof fn === "function") {
        return origTx(async (tx) => {
          const origDelete = tx.availabilityWindow.deleteMany.bind(tx.availabilityWindow);
          let calls = 0;
          tx.availabilityWindow.deleteMany = (async (args: Parameters<typeof tx.availabilityWindow.deleteMany>[0]) => {
            calls += 1;
            const res = await origDelete(args);
            if (calls === 2) throw new Error("Simulated availability failure");
            return res;
          }) as unknown as typeof tx.availabilityWindow.deleteMany;
          return fn(tx);
        });
      }
      throw new Error("Unexpected batch tx");
    });

    await expect(
      replaceWeeklyAvailabilityForUser(prisma, userA.id, makeNeutralWeekly()),
    ).rejects.toThrow("Simulated availability failure");
    spy.mockRestore();

    const afterRollback = (await (await availabilityRoute.GET(req("/api/availability"))).json()).availability.weekly;
    expect(afterRollback[0].enabled).toBe(true);
    expect(afterRollback[0].windows).toHaveLength(2);
  });

  it("handles recurring, one-time, and overnight commitments with conflict rules", async () => {
    // Overnight recurring Monday 23:00-07:00 (continues into Tuesday 00:00-07:00)
    const sleepRes = await commitmentsRoute.POST(
      req("/api/commitments", "POST", {
        title: "Sleep",
        category: "Sleep",
        startTime: "23:00",
        endTime: "07:00",
        recurrence: "recurring",
        weekdays: ["mon"],
      }),
    );
    expect(sleepRes.status).toBe(201);
    const sleep = (await sleepRes.json()).commitment;
    expect(sleep.endTime).toBe("07:00");

    // Equal start/end rejected (400)
    expect(
      (await commitmentsRoute.POST(req("/api/commitments", "POST", {
        title: "Zero",
        category: "Other",
        startTime: "10:00",
        endTime: "10:00",
        recurrence: "one-time",
        specificDate: "2027-01-05",
      }))).status,
    ).toBe(400);

    // One-time Tuesday morning (2027-01-05 is Tuesday!) overlapping 00:00-07:00 continuation -> 409
    const conflictRes = await commitmentsRoute.POST(
      req("/api/commitments", "POST", {
        title: "Early Gym",
        category: "Exercise",
        startTime: "06:00",
        endTime: "08:00",
        recurrence: "one-time",
        specificDate: "2027-01-05",
      }),
    );
    expect(conflictRes.status).toBe(409);
    expect((await conflictRes.json()).code).toBe("COMMITMENT_CONFLICT");

    // Adjacent Tuesday 07:00-09:00 MUST succeed
    const adjacentRes = await commitmentsRoute.POST(
      req("/api/commitments", "POST", {
        title: "Morning Class",
        category: "College",
        startTime: "07:00",
        endTime: "09:00",
        recurrence: "one-time",
        specificDate: "2027-01-05",
      }),
    );
    expect(adjacentRes.status).toBe(201);

    // Editing Sleep itself excludes itself from conflict detection
    const selfEdit = await commitmentByIdRoute.PATCH(
      req(`/api/commitments/${sleep.id}`, "PATCH", {
        title: "Night Sleep",
        category: "Sleep",
        startTime: "23:00",
        endTime: "07:00",
        recurrence: "recurring",
        weekdays: ["mon"],
      }),
      { params: Promise.resolve({ id: sleep.id }) },
    );
    expect(selfEdit.status).toBe(200);
    expect((await selfEdit.json()).commitment.title).toBe("Night Sleep");
  });

  it("returns preference defaults without writing a row and strictly validates integration prefs", async () => {
    // Preferences GET does NOT create a UserPreference row
    const prefGet = await preferencesRoute.GET(req("/api/preferences"));
    const prefInit = await prefGet.json();
    expect(prefGet.status).toBe(200);
    expect(prefInit.isDefault).toBe(true);
    expect(await prisma.userPreference.count({ where: { userId: userA.id } })).toBe(0);

    // Save edited preferences
    const defaults = createDefaultPreferencesConfig();
    const { updatedAt: _unused, ...prefPayload } = defaults;
    void _unused;
    const prefPut = await preferencesRoute.PUT(
      req("/api/preferences", "PUT", { ...prefPayload, displayName: "Updated Name", density: "compact" }),
    );
    expect(prefPut.status).toBe(200);
    expect((await prefPut.json()).isDefault).toBe(false);
    expect(await prisma.userPreference.count({ where: { userId: userA.id } })).toBe(1);

    // Invalid weeklyTarget < dailyTarget rejected
    expect(
      (await preferencesRoute.PUT(req("/api/preferences", "PUT", {
        ...prefPayload,
        dailyTargetMinutes: 180,
        weeklyTargetMinutes: 60,
      }))).status,
    ).toBe(400);

    // Integration prefs GET does NOT write a row
    const intGet = await integrationPrefsRoute.GET(req("/api/integrations/preferences"));
    expect((await intGet.json()).isDefault).toBe(true);
    expect(await prisma.integrationPreference.count({ where: { userId: userA.id } })).toBe(0);

    // Reject tokens, keys, passwords, and unknown fields
    for (const badField of [
      { apiKey: "secret" },
      { accessToken: "tok" },
      { password: "pwd" },
      { unknownExtra: true },
    ]) {
      const bad = await integrationPrefsRoute.PUT(
        req("/api/integrations/preferences", "PUT", {
          preferredImportPlatform: "YouTube",
          autoDetectPlatformFromUrl: true,
          showManualFallbackTips: true,
          dismissedNotices: [],
          ...badField,
        }),
      );
      expect(bad.status).toBe(400);
    }

    const intOk = await integrationPrefsRoute.PUT(
      req("/api/integrations/preferences", "PUT", {
        preferredImportPlatform: "Apna College",
        autoDetectPlatformFromUrl: true,
        showManualFallbackTips: false,
        dismissedNotices: ["notice-1", "notice-1"],
      }),
    );
    expect(intOk.status).toBe(200);
    expect((await intOk.json()).preferences.dismissedNotices).toEqual(["notice-1"]);
  });

  it("enforces assistant limits, streaming recovery, rejects context snapshots, and isolates two users across all Phase 7F routes", async () => {
    // Reject workspace context snapshot on create/append
    const badContext = await conversationsRoute.POST(
      req("/api/assistant/conversations", "POST", {
        initialMessage: {
          role: "user",
          content: "Hi",
          context: { courses: [] },
        },
      }),
    );
    expect(badContext.status).toBe(400);

    // Reject oversized message payload (> 32 KB)
    const huge = await conversationsRoute.POST(
      req("/api/assistant/conversations", "POST", {
        initialMessage: { role: "user", content: "x".repeat(40_000) },
      }),
    );
    expect(huge.status).toBe(413);

    // Create conversation with streaming message and verify recovery to "error" on read
    const convRes = await conversationsRoute.POST(
      req("/api/assistant/conversations", "POST", {
        initialMessage: { role: "assistant", content: "Partial...", status: "streaming" },
      }),
    );
    expect(convRes.status).toBe(201);
    const convA = (await convRes.json()).conversation;
    expect(convA.messages[0].status).toBe("error");
    expect(convA.messages[0].errorMessage).toContain("interrupted");

    // Append message beyond 60 -> capped at 60
    const createdMsgs = Array.from({ length: 62 }, (_, i) => ({
      conversationId: convA.id,
      userId: userA.id,
      role: "user",
      content: `msg-${i}`,
      status: "complete",
      createdAt: new Date(Date.now() - (70 - i) * 1000),
    }));
    await prisma.assistantMessage.createMany({ data: createdMsgs });
    await messagesRoute.POST(
      req(`/api/assistant/conversations/${convA.id}/messages`, "POST", {
        role: "user",
        content: "latest-msg",
      }),
      { params: Promise.resolve({ id: convA.id }) },
    );
    expect(await prisma.assistantMessage.count({ where: { conversationId: convA.id } })).toBe(60);

    // Create commitment for User A to test cross-user isolation
    const comRes = await commitmentsRoute.POST(
      req("/api/commitments", "POST", {
        title: "User A Work",
        category: "Work",
        startTime: "10:00",
        endTime: "12:00",
        recurrence: "one-time",
        specificDate: "2027-01-12",
      }),
    );
    const comA = (await comRes.json()).commitment;

    // Create 26 conversations -> MAX_CONVERSATIONS (25) enforced
    const oldConvs = Array.from({ length: 25 }, (_, i) => ({
      userId: userA.id,
      title: `Old ${i}`,
      updatedAt: new Date(Date.now() - (100 - i) * 1000),
    }));
    await prisma.assistantConversation.createMany({ data: oldConvs });
    await conversationsRoute.POST(
      req("/api/assistant/conversations", "POST", { title: "Newest Conv" }),
    );
    expect(await prisma.assistantConversation.count({ where: { userId: userA.id } })).toBe(25);

    // Switch to User B -> every User A record returns 404 or empty list
    currentUser = userB;
    expect((await (await commitmentsRoute.GET(req("/api/commitments"))).json()).commitments).toEqual([]);
    expect((await (await conversationsRoute.GET(req("/api/assistant/conversations"))).json()).conversations).toEqual([]);
    expect((await (await preferencesRoute.GET(req("/api/preferences"))).json()).isDefault).toBe(true);
    expect((await (await integrationPrefsRoute.GET(req("/api/integrations/preferences"))).json()).isDefault).toBe(true);

    expect((await commitmentByIdRoute.GET(req(`/api/commitments/${comA.id}`), { params: Promise.resolve({ id: comA.id }) })).status).toBe(404);
    expect((await commitmentByIdRoute.PATCH(req(`/api/commitments/${comA.id}`, "PATCH", { title: "Hijack", category: "Work", startTime: "10:00", endTime: "12:00", recurrence: "one-time", specificDate: "2027-01-12" }), { params: Promise.resolve({ id: comA.id }) })).status).toBe(404);
    expect((await commitmentByIdRoute.DELETE(req(`/api/commitments/${comA.id}`, "DELETE"), { params: Promise.resolve({ id: comA.id }) })).status).toBe(404);

    expect((await conversationByIdRoute.GET(req(`/api/assistant/conversations/${convA.id}`), { params: Promise.resolve({ id: convA.id }) })).status).toBe(404);
    expect((await conversationByIdRoute.PATCH(req(`/api/assistant/conversations/${convA.id}`, "PATCH", { title: "Hijack" }), { params: Promise.resolve({ id: convA.id }) })).status).toBe(404);
    expect((await conversationByIdRoute.DELETE(req(`/api/assistant/conversations/${convA.id}`, "DELETE"), { params: Promise.resolve({ id: convA.id }) })).status).toBe(404);
    expect((await messagesRoute.POST(req(`/api/assistant/conversations/${convA.id}/messages`, "POST", { role: "user", content: "Hijack" }), { params: Promise.resolve({ id: convA.id }) })).status).toBe(404);
  });
});
