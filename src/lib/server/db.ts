import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { PrismaClient } from "@/generated/prisma/client";
import { getDatabaseUrl, isDatabaseConfigured } from "@/lib/env";

const globalForDb = globalThis as unknown as {
  coursetrackPgPool?: Pool;
  coursetrackPgPoolUrl?: string;
  coursetrackPrisma?: PrismaClient;
  coursetrackPrismaUrl?: string;
};

/**
 * Returns a lazy singleton pg.Pool bound to DATABASE_URL.
 * Does not open a network connection until a query is actually executed,
 * allowing builds and non-DB pages to run when PostgreSQL is offline.
 */
export function getPgPool(): Pool {
  const connectionString = getDatabaseUrl();

  if (
    globalForDb.coursetrackPgPool &&
    globalForDb.coursetrackPgPoolUrl === connectionString
  ) {
    return globalForDb.coursetrackPgPool;
  }

  const pool = new Pool({
    connectionString,
    max: 5,
    connectionTimeoutMillis: 10_000, // Accommodate Neon free-tier scale-to-zero wake latency
    idleTimeoutMillis: 30_000,
  });

  // Reuse pool across warm serverless invocations on the same container as well
  // as local dev HMR, avoiding spurious connection churn.
  globalForDb.coursetrackPgPool = pool;
  globalForDb.coursetrackPgPoolUrl = connectionString;

  return pool;
}

/**
 * Returns a Prisma 7 PostgreSQL driver adapter bound to the lazy pg.Pool.
 */
export function createPrismaPgAdapter(): PrismaPg {
  return new PrismaPg(getPgPool());
}

/**
 * Returns a lazy singleton PrismaClient configured with @prisma/adapter-pg.
 */
export function getPrisma(): PrismaClient {
  const connectionString = getDatabaseUrl();

  if (
    globalForDb.coursetrackPrisma &&
    globalForDb.coursetrackPrismaUrl === connectionString
  ) {
    return globalForDb.coursetrackPrisma;
  }

  const client = new PrismaClient({
    adapter: createPrismaPgAdapter(),
  });

  globalForDb.coursetrackPrisma = client;
  globalForDb.coursetrackPrismaUrl = connectionString;

  return client;
}

export interface DatabaseHealthResult {
  ok: boolean;
  configured: boolean;
}

/**
 * Performs a lightweight readiness query without throwing or leaking
 * connection strings, driver errors, server versions, or hostnames.
 */
export async function checkDatabaseHealth(): Promise<DatabaseHealthResult> {
  if (!isDatabaseConfigured()) {
    return { ok: false, configured: false };
  }

  try {
    const pool = getPgPool();
    await pool.query("SELECT 1");
    return { ok: true, configured: true };
  } catch {
    return { ok: false, configured: true };
  }
}
