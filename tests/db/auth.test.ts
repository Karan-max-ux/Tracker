import { config as loadEnv } from "dotenv";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "@better-auth/prisma-adapter";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import { NextRequest } from "next/server";
import { proxy } from "@/proxy";

loadEnv({ path: ".env.local" });
loadEnv({ path: ".env" });

function resolveTestDatabaseUrl(): string {
  const explicit = process.env.TEST_DATABASE_URL?.trim();
  if (explicit) return explicit;

  const base = process.env.DATABASE_URL?.trim();
  if (!base) {
    throw new Error(
      "TEST_DATABASE_URL or DATABASE_URL must be set to run DB auth tests.",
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
      `SAFETY ABORT: Auth DB tests refuse to run against database "${dbName}". Only "coursetrack_test" is permitted.`,
    );
  }
}

const TEST_SECRET = "test-secret-key-for-coursetrack-auth-tests-32chars";
const TEST_BASE_URL = "http://localhost:3000";

const testDatabaseUrl = resolveTestDatabaseUrl();
assertTestDatabase(testDatabaseUrl);

const pool = new Pool({ connectionString: testDatabaseUrl });
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

function makeTestAuth(options?: { disableSignUp?: boolean; expiresIn?: number }) {
  return betterAuth({
    database: prismaAdapter(prisma, { provider: "postgresql" }),
    secret: TEST_SECRET,
    baseURL: TEST_BASE_URL,
    trustedOrigins: [TEST_BASE_URL],
    emailAndPassword: {
      enabled: true,
      disableSignUp: options?.disableSignUp ?? true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
    },
    session: {
      expiresIn: options?.expiresIn ?? 60 * 60,
    },
  });
}

function extractCookieHeader(response: Response): string {
  const setCookies =
    typeof response.headers.getSetCookie === "function"
      ? response.headers.getSetCookie()
      : [];
  if (setCookies.length > 0) {
    return setCookies.map((c) => c.split(";")[0]).join("; ");
  }
  const single = response.headers.get("set-cookie");
  return single ? single.split(";")[0] : "";
}

async function cleanup() {
  await prisma.user.deleteMany({});
  await prisma.verification.deleteMany({});
}

beforeAll(async () => {
  const result = await pool.query<{ db: string }>(
    "SELECT current_database() AS db",
  );
  if (result.rows[0]?.db !== "coursetrack_test") {
    throw new Error(
      `SAFETY ABORT: Connected database is "${result.rows[0]?.db}", expected "coursetrack_test".`,
    );
  }
});

beforeEach(async () => {
  await cleanup();
});

afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
  await pool.end();
});

describe("Phase 7C Better Auth integration (coursetrack_test)", () => {
  it("blocks public signup server-side when disableSignUp is true", async () => {
    const auth = makeTestAuth({ disableSignUp: true });
    const req = new Request(`${TEST_BASE_URL}/api/auth/sign-up/email`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: TEST_BASE_URL,
      },
      body: JSON.stringify({
        name: "Blocked User",
        email: "blocked@coursetrack.local",
        password: "StrongPassword123!",
      }),
    });

    const res = await auth.handler(req);
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(
      await prisma.user.findUnique({
        where: { email: "blocked@coursetrack.local" },
      }),
    ).toBeNull();
  });

  it("rejects wrong passwords and authenticates with the right password", async () => {
    // Provision user with signup enabled (like scripts/create-user.ts)
    const provisionAuth = makeTestAuth({ disableSignUp: false });
    await provisionAuth.api.signUpEmail({
      body: {
        name: "Test Owner",
        email: "owner@coursetrack.local",
        password: "CorrectPassword123!",
      },
    });

    // Runtime auth has public signup disabled
    const auth = makeTestAuth({ disableSignUp: true });

    const wrongRes = await auth.handler(
      new Request(`${TEST_BASE_URL}/api/auth/sign-in/email`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: TEST_BASE_URL,
        },
        body: JSON.stringify({
          email: "owner@coursetrack.local",
          password: "WrongPassword999!",
        }),
      }),
    );
    expect(wrongRes.status).toBe(401);

    const okRes = await auth.handler(
      new Request(`${TEST_BASE_URL}/api/auth/sign-in/email`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: TEST_BASE_URL,
        },
        body: JSON.stringify({
          email: "owner@coursetrack.local",
          password: "CorrectPassword123!",
        }),
      }),
    );
    expect(okRes.status).toBe(200);
    const cookie = extractCookieHeader(okRes);
    expect(cookie).toContain("better-auth.session_token=");

    const session = await auth.api.getSession({
      headers: new Headers({ cookie }),
    });
    expect(session?.user.email).toBe("owner@coursetrack.local");
  });

  it("rejects expired sessions", async () => {
    const provisionAuth = makeTestAuth({ disableSignUp: false });
    await provisionAuth.api.signUpEmail({
      body: {
        name: "Expiry User",
        email: "expiry@coursetrack.local",
        password: "CorrectPassword123!",
      },
    });

    const auth = makeTestAuth({ disableSignUp: true });
    const signInRes = await auth.handler(
      new Request(`${TEST_BASE_URL}/api/auth/sign-in/email`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: TEST_BASE_URL,
        },
        body: JSON.stringify({
          email: "expiry@coursetrack.local",
          password: "CorrectPassword123!",
        }),
      }),
    );
    const cookie = extractCookieHeader(signInRes);

    // Force session expiry into the past in Postgres
    await prisma.session.updateMany({
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });

    const expiredSession = await auth.api.getSession({
      headers: new Headers({ cookie }),
    });
    expect(expiredSession).toBeNull();
  });

  it("invalidates session in the database on sign-out", async () => {
    const provisionAuth = makeTestAuth({ disableSignUp: false });
    await provisionAuth.api.signUpEmail({
      body: {
        name: "Logout User",
        email: "logout@coursetrack.local",
        password: "CorrectPassword123!",
      },
    });

    const auth = makeTestAuth({ disableSignUp: true });
    const signInRes = await auth.handler(
      new Request(`${TEST_BASE_URL}/api/auth/sign-in/email`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: TEST_BASE_URL,
        },
        body: JSON.stringify({
          email: "logout@coursetrack.local",
          password: "CorrectPassword123!",
        }),
      }),
    );
    const cookie = extractCookieHeader(signInRes);
    const sessionsBeforeSignOut = await prisma.session.count();
    expect(sessionsBeforeSignOut).toBeGreaterThanOrEqual(1);

    const signOutRes = await auth.handler(
      new Request(`${TEST_BASE_URL}/api/auth/sign-out`, {
        method: "POST",
        headers: {
          Origin: TEST_BASE_URL,
          cookie,
        },
      }),
    );
    expect(signOutRes.status).toBe(200);
    expect(await prisma.session.count()).toBe(sessionsBeforeSignOut - 1);

    const afterSignOut = await auth.api.getSession({
      headers: new Headers({ cookie }),
    });
    expect(afterSignOut).toBeNull();
  });

  it("redirects unauthenticated protected routes to /login and never loops /login", () => {
    const dashReq = new NextRequest("http://localhost:3000/dashboard");
    const dashRes = proxy(dashReq);
    expect(dashRes.status).toBe(307);
    expect(dashRes.headers.get("location")).toBe("http://localhost:3000/login");

    const deepReq = new NextRequest("http://localhost:3000/courses/sigma-8?tab=modules");
    const deepRes = proxy(deepReq);
    expect(deepRes.status).toBe(307);
    expect(deepRes.headers.get("location")).toBe(
      "http://localhost:3000/login?next=%2Fcourses%2Fsigma-8%3Ftab%3Dmodules",
    );

    // Never redirect /login away even when a stale cookie exists (prevents DB-down/expired loops)
    const loginReq = new NextRequest("http://localhost:3000/login", {
      headers: { cookie: "better-auth.session_token=stale-token" },
    });
    const loginRes = proxy(loginReq);
    expect(loginRes.status).toBe(200);
  });
});
