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
    `SAFETY ABORT: Phase 7G-2 DB test refuses DB "${dbName}". Only "coursetrack_test" is permitted.`,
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

import * as conversationsRoute from "@/app/api/assistant/conversations/route";
import * as messagesRoute from "@/app/api/assistant/conversations/[id]/messages/route";
import * as messagePatchRoute from "@/app/api/assistant/conversations/[id]/messages/[messageId]/route";
import { resetInMemoryRateLimitsForTests } from "@/lib/server/rate-limit";

const APP_ORIGIN = "http://localhost:3000";

function makeReq(path: string, method: string, body?: unknown): Request {
  const headers: Record<string, string> = { Origin: APP_ORIGIN };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  return new Request(`${APP_ORIGIN}${path}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

describe("Phase 7G-2 assistant message PATCH & user isolation", () => {
  let userA: { id: string; email: string; name: string };
  let userB: { id: string; email: string; name: string };

  beforeAll(async () => {
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    userA = await prisma.user.create({
      data: { email: `p7g2-a-${suffix}@test.local`, name: "A", emailVerified: true },
      select: { id: true, email: true, name: true },
    });
    userB = await prisma.user.create({
      data: { email: `p7g2-b-${suffix}@test.local`, name: "B", emailVerified: true },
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
    currentUser = userA;
    for (const uid of [userA.id, userB.id]) {
      await prisma.assistantMessage.deleteMany({ where: { userId: uid } });
      await prisma.assistantConversation.deleteMany({ where: { userId: uid } });
    }
  });

  it("updates message content/status/actionProposals and isolates other users with 404", async () => {
    const createRes = await conversationsRoute.POST(
      makeReq("/api/assistant/conversations", "POST", {
        title: "Patch Test",
        initialMessage: { role: "user", content: "Plan today", status: "complete" },
      }),
    );
    expect(createRes.status).toBe(201);
    const { conversation: conv } = (await createRes.json()) as {
      conversation: { id: string };
    };

    const msgRes = await messagesRoute.POST(
      makeReq(`/api/assistant/conversations/${conv.id}/messages`, "POST", {
        role: "assistant",
        content: "Here is a task proposal.",
        status: "complete",
        sourceMode: "local-fallback",
        actionProposals: [
          {
            id: "prop-1",
            kind: "create_task",
            summary: "Add revision task",
            status: "pending",
            payload: { title: "Revise Arrays", dueDate: "2027-01-05", priority: "High" },
          },
        ],
      }),
      { params: Promise.resolve({ id: conv.id }) },
    );
    expect(msgRes.status).toBe(201);
    const { conversation: withReply } = (await msgRes.json()) as {
      conversation: { id: string; messages: Array<{ id: string; role: string }> };
    };
    const assistantMsg = withReply.messages.find((m) => m.role === "assistant")!;

    // User A confirms proposal and clears planCard to null (DbNull check)
    const patchRes = await messagePatchRoute.PATCH(
      makeReq(
        `/api/assistant/conversations/${conv.id}/messages/${assistantMsg.id}`,
        "PATCH",
        {
          planCard: null,
          actionProposals: [
            {
              id: "prop-1",
              kind: "create_task",
              summary: "Add revision task",
              status: "confirmed",
              payload: { title: "Revise Arrays", dueDate: "2027-01-05", priority: "High" },
            },
          ],
        },
      ),
      { params: Promise.resolve({ id: conv.id, messageId: assistantMsg.id }) },
    );
    expect(patchRes.status).toBe(200);
    const { conversation: patched } = (await patchRes.json()) as {
      conversation: {
        messages: Array<{ id: string; actionProposals?: Array<{ status: string }> }>;
      };
    };
    expect(
      patched.messages.find((m) => m.id === assistantMsg.id)?.actionProposals?.[0].status,
    ).toBe("confirmed");

    // User B cannot patch User A's message (404)
    currentUser = userB;
    const crossRes = await messagePatchRoute.PATCH(
      makeReq(
        `/api/assistant/conversations/${conv.id}/messages/${assistantMsg.id}`,
        "PATCH",
        { content: "Hijacked" },
      ),
      { params: Promise.resolve({ id: conv.id, messageId: assistantMsg.id }) },
    );
    expect(crossRes.status).toBe(404);

    // Unauthenticated rejected with 401
    currentUser = null;
    const unauthRes = await messagePatchRoute.PATCH(
      makeReq(
        `/api/assistant/conversations/${conv.id}/messages/${assistantMsg.id}`,
        "PATCH",
        { content: "No auth" },
      ),
      { params: Promise.resolve({ id: conv.id, messageId: assistantMsg.id }) },
    );
    expect(unauthRes.status).toBe(401);
  });
});
