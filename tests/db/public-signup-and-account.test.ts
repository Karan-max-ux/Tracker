import { createSign, generateKeyPairSync } from "node:crypto";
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

const dbUrl = resolveTestDatabaseUrl();
const dbName = new URL(dbUrl).pathname.replace(/^\/+/, "");
if (dbName !== "coursetrack_test") {
  throw new Error(
    `SAFETY ABORT: public signup DB tests refuse DB "${dbName}". Only "coursetrack_test" is permitted.`,
  );
}

const pool = new Pool({ connectionString: dbUrl });
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

let currentUser: { id: string; email: string; name: string } | null = null;

vi.mock("@/lib/server/db", () => ({
  getPrisma: () => prisma,
  checkDatabaseHealth: async () => ({ ok: true, configured: true }),
}));

vi.mock("@/lib/auth/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/auth")>();
  return {
    ...actual,
    getAuth: () => ({
      api: {
        getSession: async () =>
          currentUser
            ? { user: currentUser, session: { id: `sess-${currentUser.id}` } }
            : null,
      },
    }),
  };
});

import * as accountRoute from "@/app/api/account/route";
import * as coursesRoute from "@/app/api/courses/route";
import * as tasksRoute from "@/app/api/tasks/route";
import * as sessionsRoute from "@/app/api/study-sessions/route";
import * as commitmentsRoute from "@/app/api/commitments/route";
import * as availabilityRoute from "@/app/api/availability/route";
import * as preferencesRoute from "@/app/api/preferences/route";
import * as assistantConversationsRoute from "@/app/api/assistant/conversations/route";
import { createCourseTrackAuth } from "@/lib/auth/auth";
import { commitLocalDataImport } from "@/lib/server/import-export";
import { resetInMemoryRateLimitsForTests } from "@/lib/server/rate-limit";

const BASE_URL = "http://localhost:3000";
const MOCK_CLIENT_ID = "mock-google-signup-id.apps.googleusercontent.com";
const MOCK_CLIENT_SECRET = "mock-google-signup-secret";
const MOCK_KID = "mock-google-signup-kid";

const { publicKey, privateKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
});
const publicJwk = {
  ...publicKey.export({ format: "jwk" }),
  kid: MOCK_KID,
  use: "sig",
  alg: "RS256",
};

function base64Url(input: string | Buffer): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function signMockGoogleIdToken(claims: {
  sub: string;
  email: string;
  email_verified: boolean;
  name: string;
}): string {
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(
    JSON.stringify({ alg: "RS256", typ: "JWT", kid: MOCK_KID }),
  );
  const payload = base64Url(
    JSON.stringify({
      iss: "https://accounts.google.com",
      aud: MOCK_CLIENT_ID,
      iat: now,
      exp: now + 3600,
      ...claims,
    }),
  );
  const signingInput = `${header}.${payload}`;
  const signer = createSign("RSA-SHA256");
  signer.update(signingInput);
  signer.end();
  return `${signingInput}.${base64Url(signer.sign(privateKey))}`;
}

function extractCookies(res: Response): string {
  const getSetCookie = (
    res.headers as unknown as { getSetCookie?: () => string[] }
  ).getSetCookie;
  const list =
    typeof getSetCookie === "function"
      ? getSetCookie.call(res.headers)
      : res.headers.get("set-cookie")
        ? [res.headers.get("set-cookie")!]
        : [];
  return list.map((c) => c.split(";")[0]).join("; ");
}

function mockGoogleEndpoints(claims: {
  sub: string;
  email: string;
  email_verified: boolean;
  name: string;
}) {
  const idToken = signMockGoogleIdToken(claims);
  const originalFetch = globalThis.fetch;
  return vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async (input, init) => {
      const url =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;
      if (url.startsWith("https://oauth2.googleapis.com/token")) {
        return new Response(
          JSON.stringify({
            access_token: "mock-access-token",
            id_token: idToken,
            expires_in: 3600,
            token_type: "Bearer",
            scope: "openid email profile",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.startsWith("https://www.googleapis.com/oauth2/v3/certs")) {
        return new Response(JSON.stringify({ keys: [publicJwk] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.startsWith("https://openidconnect.googleapis.com/v1/userinfo")) {
        return new Response(
          JSON.stringify({
            sub: claims.sub,
            email: claims.email,
            email_verified: claims.email_verified,
            name: claims.name,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return originalFetch(input, init);
    });
}

async function runGoogleSignInCallback(
  auth: ReturnType<typeof createCourseTrackAuth>,
) {
  const initRes = await auth.handler(
    new Request(`${BASE_URL}/api/auth/sign-in/social`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE_URL },
      body: JSON.stringify({
        provider: "google",
        callbackURL: "/dashboard",
        errorCallbackURL: "/login",
      }),
    }),
  );
  expect(initRes.status).toBe(200);
  const { url } = (await initRes.json()) as { url: string };
  const state = new URL(url).searchParams.get("state")!;
  const stateCookie = extractCookies(initRes);

  return auth.handler(
    new Request(
      `${BASE_URL}/api/auth/callback/google?code=mock-code&state=${encodeURIComponent(state)}`,
      {
        method: "GET",
        headers: { Cookie: stateCookie },
      },
    ),
  );
}

function apiReq(path: string, method = "GET", body?: unknown): Request {
  const headers: Record<string, string> = { Origin: BASE_URL };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  return new Request(`${BASE_URL}${path}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

describe("Public Google signup, limits, empty isolation & account deletion", () => {
  const createdUserIds: string[] = [];
  const createdEmails: string[] = [];
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  beforeAll(async () => {
    resetInMemoryRateLimitsForTests();
  });

  beforeEach(() => {
    resetInMemoryRateLimitsForTests();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    delete process.env.MAX_COURSES_PER_USER;
    delete process.env.MAX_TASKS_PER_USER;
    delete process.env.MAX_STUDY_SESSIONS_PER_USER;
    delete process.env.MAX_COMMITMENTS_PER_USER;
  });

  afterAll(async () => {
    if (createdEmails.length > 0) {
      await prisma.verification.deleteMany({
        where: { identifier: { in: createdEmails } },
      });
    }
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    await prisma.$disconnect();
    await pool.end();
  });

  it("allows Google-only signup when allowGoogleSignUp=true while email/password signup stays disabled", async () => {
    const googleEmail = `gnew-${suffix}@test.local`;
    const pwdEmail = `pnew-${suffix}@test.local`;
    createdEmails.push(googleEmail, pwdEmail);

    const auth = createCourseTrackAuth(prisma, {
      secret: "test-secret-key-at-least-32-characters-long!",
      baseURL: BASE_URL,
      disableSignUp: true,
      allowGoogleSignUp: true,
      maxUsers: 500,
      includeNextCookies: false,
      google: {
        clientId: MOCK_CLIENT_ID,
        clientSecret: MOCK_CLIENT_SECRET,
      },
    });

    // Email/password signup remains blocked
    const emailSignUpRes = await auth.handler(
      new Request(`${BASE_URL}/api/auth/sign-up/email`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: BASE_URL },
        body: JSON.stringify({
          name: "Blocked User",
          email: pwdEmail,
          password: "StrongPassword123!",
        }),
      }),
    );
    expect(emailSignUpRes.status).toBeGreaterThanOrEqual(400);
    expect(await prisma.user.findUnique({ where: { email: pwdEmail } })).toBeNull();

    // Google signup creates the new user
    mockGoogleEndpoints({
      sub: `google-sub-new-${suffix}`,
      email: googleEmail,
      email_verified: true,
      name: "Google New User",
    });

    const callbackRes = await runGoogleSignInCallback(auth);
    expect(callbackRes.status).toBe(302);
    expect(callbackRes.headers.get("location")).toContain("/dashboard");

    const createdUser = await prisma.user.findUnique({
      where: { email: googleEmail },
      include: { accounts: true },
    });
    expect(createdUser).not.toBeNull();
    expect(createdUser!.accounts[0]?.providerId).toBe("google");
    createdUserIds.push(createdUser!.id);
  });

  it("enforces MAX_USERS on new Google signups while existing users can still sign in", async () => {
    const existingEmail = `existing-cap-${suffix}@test.local`;
    const blockedEmail = `blocked-cap-${suffix}@test.local`;
    createdEmails.push(existingEmail, blockedEmail);

    const existingUser = await prisma.user.create({
      data: {
        email: existingEmail,
        name: "Existing User",
        emailVerified: true,
        accounts: {
          create: {
            accountId: `sub-existing-${suffix}`,
            providerId: "google",
          },
        },
      },
    });
    createdUserIds.push(existingUser.id);

    const currentCount = await prisma.user.count();
    const auth = createCourseTrackAuth(prisma, {
      secret: "test-secret-key-at-least-32-characters-long!",
      baseURL: BASE_URL,
      disableSignUp: true,
      allowGoogleSignUp: true,
      maxUsers: currentCount,
      includeNextCookies: false,
      google: {
        clientId: MOCK_CLIENT_ID,
        clientSecret: MOCK_CLIENT_SECRET,
      },
    });

    // New user blocked by MAX_USERS
    const newSpy = mockGoogleEndpoints({
      sub: `sub-blocked-${suffix}`,
      email: blockedEmail,
      email_verified: true,
      name: "Blocked Cap User",
    });
    const blockedRes = await runGoogleSignInCallback(auth);
    expect(blockedRes.status).toBe(302);
    expect(blockedRes.headers.get("location")).toContain("user_limit_reached");
    expect(await prisma.user.findUnique({ where: { email: blockedEmail } })).toBeNull();
    newSpy.mockRestore();

    // Existing linked Google user can still sign in at capacity
    mockGoogleEndpoints({
      sub: `sub-existing-${suffix}`,
      email: existingEmail,
      email_verified: true,
      name: "Existing User",
    });
    const existingRes = await runGoogleSignInCallback(auth);
    expect(existingRes.status).toBe(302);
    expect(existingRes.headers.get("location")).toContain("/dashboard");
  });

  it("starts new users completely empty and isolates them from another user's data", async () => {
    const userA = await prisma.user.create({
      data: { email: `iso-a-${suffix}@test.local`, name: "Owner A", emailVerified: true },
    });
    const userB = await prisma.user.create({
      data: { email: `iso-b-${suffix}@test.local`, name: "Brand New B", emailVerified: true },
    });
    createdUserIds.push(userA.id, userB.id);

    // Seed User A with data across every domain
    currentUser = userA;
    const courseRes = await coursesRoute.POST(
      apiReq("/api/courses", "POST", {
        title: "Owner A Private Course",
        platform: "Other",
        targetDate: "2027-06-01",
      }),
    );
    expect(courseRes.status).toBe(201);

    const taskRes = await tasksRoute.POST(
      apiReq("/api/tasks", "POST", {
        title: "Owner A Private Task",
        priority: "High",
        dueDate: "2027-06-01",
      }),
    );
    expect(taskRes.status).toBe(201);

    const sessionRes = await sessionsRoute.POST(
      apiReq("/api/study-sessions", "POST", {
        title: "Owner A Session",
        date: "2027-06-01",
        startTime: "09:00",
        endTime: "10:00",
      }),
    );
    expect(sessionRes.status).toBe(201);

    const commitRes = await commitmentsRoute.POST(
      apiReq("/api/commitments", "POST", {
        title: "Owner A Shift",
        category: "Work",
        startTime: "18:00",
        endTime: "20:00",
        recurrence: "one-time",
        weekdays: [],
        specificDate: "2027-06-01",
      }),
    );
    expect(commitRes.status).toBe(201);

    const convRes = await assistantConversationsRoute.POST(
      apiReq("/api/assistant/conversations", "POST", { title: "A Private Chat" }),
    );
    expect(convRes.status).toBe(201);

    // Brand-new User B sees completely empty workspace & own name default
    currentUser = userB;
    const [bCourses, bTasks, bSessions, bCommits, bAvail, bPrefs, bConvs] =
      await Promise.all([
        coursesRoute.GET(apiReq("/api/courses")),
        tasksRoute.GET(apiReq("/api/tasks")),
        sessionsRoute.GET(apiReq("/api/study-sessions")),
        commitmentsRoute.GET(apiReq("/api/commitments")),
        availabilityRoute.GET(apiReq("/api/availability")),
        preferencesRoute.GET(apiReq("/api/preferences")),
        assistantConversationsRoute.GET(apiReq("/api/assistant/conversations")),
      ]);

    expect(((await bCourses.json()) as { courses: unknown[] }).courses).toEqual([]);
    expect(((await bTasks.json()) as { tasks: unknown[] }).tasks).toEqual([]);
    expect(((await bSessions.json()) as { sessions: unknown[] }).sessions).toEqual([]);
    expect(((await bCommits.json()) as { commitments: unknown[] }).commitments).toEqual([]);
    expect(((await bAvail.json()) as { isDefault: boolean }).isDefault).toBe(true);
    const prefsBody = (await bPrefs.json()) as {
      isDefault: boolean;
      preferences: { displayName: string };
    };
    expect(prefsBody.isDefault).toBe(true);
    expect(prefsBody.preferences.displayName).toBe("Brand New B");
    expect(((await bConvs.json()) as { conversations: unknown[] }).conversations).toEqual([]);
  });

  it("enforces per-user record limits on create and atomic import", async () => {
    const user = await prisma.user.create({
      data: { email: `limits-${suffix}@test.local`, name: "Limit Tester", emailVerified: true },
    });
    createdUserIds.push(user.id);
    currentUser = user;

    process.env.MAX_COURSES_PER_USER = "1";
    process.env.MAX_TASKS_PER_USER = "1";
    process.env.MAX_STUDY_SESSIONS_PER_USER = "1";
    process.env.MAX_COMMITMENTS_PER_USER = "1";

    expect(
      (
        await coursesRoute.POST(
          apiReq("/api/courses", "POST", {
            title: "Course 1",
            platform: "Other",
            targetDate: "2027-06-01",
          }),
        )
      ).status,
    ).toBe(201);
    const c2 = await coursesRoute.POST(
      apiReq("/api/courses", "POST", {
        title: "Course 2",
        platform: "Other",
        targetDate: "2027-06-01",
      }),
    );
    expect(c2.status).toBe(403);
    expect(((await c2.json()) as { code: string }).code).toBe("LIMIT_REACHED");

    expect(
      (
        await tasksRoute.POST(
          apiReq("/api/tasks", "POST", {
            title: "Task 1",
            priority: "Low",
            dueDate: "2027-06-01",
          }),
        )
      ).status,
    ).toBe(201);
    expect(
      (
        await tasksRoute.POST(
          apiReq("/api/tasks", "POST", {
            title: "Task 2",
            priority: "Low",
            dueDate: "2027-06-01",
          }),
        )
      ).status,
    ).toBe(403);

    expect(
      (
        await sessionsRoute.POST(
          apiReq("/api/study-sessions", "POST", {
            title: "Session 1",
            date: "2027-06-01",
            startTime: "08:00",
            endTime: "09:00",
          }),
        )
      ).status,
    ).toBe(201);
    expect(
      (
        await sessionsRoute.POST(
          apiReq("/api/study-sessions", "POST", {
            title: "Session 2",
            date: "2027-06-01",
            startTime: "10:00",
            endTime: "11:00",
          }),
        )
      ).status,
    ).toBe(403);

    expect(
      (
        await commitmentsRoute.POST(
          apiReq("/api/commitments", "POST", {
            title: "Commit 1",
            category: "Work",
            startTime: "12:00",
            endTime: "13:00",
            recurrence: "one-time",
            weekdays: [],
            specificDate: "2027-06-01",
          }),
        )
      ).status,
    ).toBe(201);
    expect(
      (
        await commitmentsRoute.POST(
          apiReq("/api/commitments", "POST", {
            title: "Commit 2",
            category: "Work",
            startTime: "14:00",
            endTime: "15:00",
            recurrence: "one-time",
            weekdays: [],
            specificDate: "2027-06-01",
          }),
        )
      ).status,
    ).toBe(403);

    // Import exceeding MAX_COURSES_PER_USER rolls back cleanly
    await expect(
      commitLocalDataImport(prisma, user.id, {
        schemaVersion: 1,
        source: "browser-local-storage",
        exportedAt: new Date().toISOString(),
        rawKeys: {
          courses: JSON.stringify([
            {
              id: "imp-c1",
              title: "Imported Overflow Course",
              platform: "Other",
              targetDate: "2027-06-01",
              modules: [],
            },
          ]),
          tasks: null,
          studySessions: null,
          availability: null,
          preferences: null,
          assistant: null,
          integrations: null,
        },
        checksums: {
          courses: null,
          tasks: null,
          studySessions: null,
          availability: null,
          preferences: null,
          assistant: null,
          integrations: null,
        },
      }),
    ).rejects.toThrow(/maximum|limit/i);
    expect(await prisma.course.count({ where: { userId: user.id } })).toBe(1);
  });

  it("DELETE /api/account requires confirmation and removes all user data without affecting others", async () => {
    const keepEmail = `keep-${suffix}@test.local`;
    const delEmail = `delete-${suffix}@test.local`;
    createdEmails.push(keepEmail, delEmail);

    const keepUser = await prisma.user.create({
      data: { email: keepEmail, name: "Keep User", emailVerified: true },
    });
    const delUser = await prisma.user.create({
      data: { email: delEmail, name: "Delete Me", emailVerified: true },
    });
    createdUserIds.push(keepUser.id, delUser.id);

    await prisma.course.create({
      data: {
        userId: keepUser.id,
        slug: "keep-course",
        title: "Keep Course",
        shortTitle: "Keep Course",
        platform: "Other",
        status: "Not Started",
        priority: "Medium",
        targetDate: "2027-06-01",
      },
    });
    await prisma.course.create({
      data: {
        userId: delUser.id,
        slug: "del-course",
        title: "Delete Course",
        shortTitle: "Delete Course",
        platform: "Other",
        status: "Not Started",
        priority: "Medium",
        targetDate: "2027-06-01",
      },
    });
    await prisma.task.create({
      data: {
        userId: delUser.id,
        title: "Delete Task",
        status: "Pending",
        priority: "Low",
        dueDate: "2027-06-01",
      },
    });
    await prisma.verification.create({
      data: {
        identifier: delEmail,
        value: "tok-val",
        expiresAt: new Date(Date.now() + 3600_000),
      },
    });

    currentUser = delUser;

    // Missing/wrong confirmation rejected
    const badRes = await accountRoute.DELETE(
      apiReq("/api/account", "DELETE", { confirm: "nope" }),
    );
    expect(badRes.status).toBe(400);
    expect(await prisma.user.findUnique({ where: { id: delUser.id } })).not.toBeNull();

    // Exact confirmation deletes user and all related rows
    const okRes = await accountRoute.DELETE(
      apiReq("/api/account", "DELETE", { confirm: "DELETE" }),
    );
    expect(okRes.status).toBe(200);
    expect(await okRes.json()).toEqual({ ok: true, deleted: true });
    expect(okRes.headers.get("set-cookie")).toContain("Max-Age=0");

    expect(await prisma.user.findUnique({ where: { id: delUser.id } })).toBeNull();
    expect(await prisma.course.count({ where: { userId: delUser.id } })).toBe(0);
    expect(await prisma.task.count({ where: { userId: delUser.id } })).toBe(0);
    expect(await prisma.verification.count({ where: { identifier: delEmail } })).toBe(0);

    // Other user remains untouched
    expect(await prisma.user.findUnique({ where: { id: keepUser.id } })).not.toBeNull();
    expect(await prisma.course.count({ where: { userId: keepUser.id } })).toBe(1);
  });
});
