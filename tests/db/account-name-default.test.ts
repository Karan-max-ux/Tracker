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
    `SAFETY ABORT: account-name DB tests refuse DB "${dbName}". Only "coursetrack_test" is permitted.`,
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

import * as preferencesRoute from "@/app/api/preferences/route";
import {
  createDefaultPreferencesConfig,
  getDefaultDisplayNameForAccount,
} from "@/lib/preferences-service";
import { getPreferencesForUser } from "@/lib/server/repositories/preferences-repo";
import { resetInMemoryRateLimitsForTests } from "@/lib/server/rate-limit";

const APP_ORIGIN = "http://localhost:3000";

function req(method = "GET", body?: unknown): Request {
  const headers: Record<string, string> = { Origin: APP_ORIGIN };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  return new Request(`${APP_ORIGIN}/api/preferences`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

describe("Account displayName defaults (coursetrack_test)", () => {
  let namedUser: { id: string; email: string; name: string };
  let blankNameUser: { id: string; email: string; name: string };

  beforeAll(async () => {
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    namedUser = await prisma.user.create({
      data: {
        email: `named-${suffix}@test.local`,
        name: "Priya Sharma",
        emailVerified: true,
      },
      select: { id: true, email: true, name: true },
    });
    blankNameUser = await prisma.user.create({
      data: {
        email: `study.hero-${suffix}@test.local`,
        name: "   ",
        emailVerified: true,
      },
      select: { id: true, email: true, name: true },
    });
  });

  afterAll(async () => {
    await prisma.user
      .deleteMany({ where: { id: { in: [namedUser.id, blankNameUser.id] } } })
      .catch(() => {});
    await prisma.$disconnect();
    await pool.end();
  });

  beforeEach(async () => {
    resetInMemoryRateLimitsForTests();
    await prisma.userPreference.deleteMany({
      where: { userId: { in: [namedUser.id, blankNameUser.id] } },
    });
  });

  it("returns account name without writing a DB row when no preferences are saved", async () => {
    currentUser = namedUser;
    const res = await preferencesRoute.GET(req("GET"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      ok: true;
      isDefault: boolean;
      preferences: { displayName: string };
    };
    expect(body.isDefault).toBe(true);
    expect(body.preferences.displayName).toBe("Priya Sharma");
    expect(body.preferences.displayName).not.toBe("Alex Rivera");
    expect(
      await prisma.userPreference.count({ where: { userId: namedUser.id } }),
    ).toBe(0);

    // Repository called without explicit account arg also resolves from user row
    const direct = await getPreferencesForUser(prisma, namedUser.id);
    expect(direct.isDefault).toBe(true);
    expect(direct.preferences.displayName).toBe("Priya Sharma");
  });

  it("falls back to email prefix before @ when account name is blank", async () => {
    currentUser = blankNameUser;
    const res = await preferencesRoute.GET(req("GET"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      ok: true;
      isDefault: boolean;
      preferences: { displayName: string };
    };
    const expectedPrefix = blankNameUser.email.split("@")[0];
    expect(body.isDefault).toBe(true);
    expect(body.preferences.displayName).toBe(expectedPrefix);
    expect(body.preferences.displayName).not.toBe("Alex Rivera");
  });

  it("keeps a saved Preferences displayName ahead of the account name, including after reset", async () => {
    currentUser = namedUser;
    const { updatedAt: _u1, ...initialPayload } = createDefaultPreferencesConfig("Custom Saved Name");
    void _u1;

    const saveRes = await preferencesRoute.PUT(
      req("PUT", {
        ...initialPayload,
        density: "compact",
        dateFormat: "dmy",
      }),
    );
    expect(saveRes.status).toBe(200);

    const getRes = await preferencesRoute.GET(req("GET"));
    const saved = (await getRes.json()) as {
      isDefault: boolean;
      preferences: { displayName: string; density: string; dateFormat: string };
    };
    expect(saved.isDefault).toBe(false);
    expect(saved.preferences.displayName).toBe("Custom Saved Name");

    // Simulate PreferencesProvider resetPreferences preserving saved displayName
    const preservedName =
      saved.preferences.displayName.trim() ||
      getDefaultDisplayNameForAccount(namedUser);
    const { updatedAt: _u2, ...resetPayload } =
      createDefaultPreferencesConfig(preservedName);
    void _u2;

    const resetRes = await preferencesRoute.PUT(req("PUT", resetPayload));
    expect(resetRes.status).toBe(200);
    const afterReset = (await resetRes.json()) as {
      preferences: { displayName: string; density: string; dateFormat: string };
    };
    expect(afterReset.preferences.displayName).toBe("Custom Saved Name");
    expect(afterReset.preferences.density).toBe("comfortable");
    expect(afterReset.preferences.dateFormat).toBe("mmm");
  });
});
