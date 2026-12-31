import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { getDatabaseUrl, isDatabaseConfigured } from "@/lib/env";

const globalForDb = globalThis as unknown as {
  coursetrackPgPool?: Pool;
  coursetrackPgPoolUrl?: string;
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
    connectionTimeoutMillis: 3_000,
    idleTimeoutMillis: 30_000,
  });

  if (process.env.NODE_ENV !== "production") {
    globalForDb.coursetrackPgPool = pool;
    globalForDb.coursetrackPgPoolUrl = connectionString;
  }

  return pool;
}

/**
 * Returns a Prisma 7 PostgreSQL driver adapter ready for PrismaClient once
 * domain models are added in Phase 7B.
 */
export function createPrismaPgAdapter(): PrismaPg {
  return new PrismaPg(getPgPool());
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
