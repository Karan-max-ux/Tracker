import { config as loadEnv } from "dotenv";
import { defineConfig } from "prisma/config";

// Load .env.local first (Next.js convention), then fall back to .env without overriding.
loadEnv({ path: ".env.local" });
loadEnv({ path: ".env" });

// Use DIRECT_URL (unpooled Neon connection) for Prisma CLI migrations when set,
// falling back to DATABASE_URL for local single-endpoint PostgreSQL.
const migrationUrl =
  process.env.DIRECT_URL?.trim() || process.env.DATABASE_URL?.trim();

// Only attach datasource.url when present so `prisma generate` works on a fresh
// clone with no .env.local yet; DB commands (migrate/db execute) still require it.
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  ...(migrationUrl ? { datasource: { url: migrationUrl } } : {}),
});
