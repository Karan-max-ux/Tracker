import { toNextJsHandler } from "better-auth/next-js";
import { NextResponse } from "next/server";
import { getAuth } from "@/lib/auth/auth";
import { checkDatabaseHealth } from "@/lib/server/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handleAuthRequest(req: Request): Promise<Response> {
  const health = await checkDatabaseHealth();
  if (!health.ok) {
    return NextResponse.json(
      {
        error: "Database is currently unavailable. Please try again later.",
        code: "DATABASE_UNAVAILABLE",
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const handlers = toNextJsHandler(getAuth().handler);
    if (req.method === "GET") {
      return await handlers.GET(req);
    }
    return await handlers.POST(req);
  } catch {
    return NextResponse.json(
      {
        error: "Authentication service is temporarily unavailable.",
        code: "AUTH_UNAVAILABLE",
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}

export async function GET(req: Request): Promise<Response> {
  return handleAuthRequest(req);
}

export async function POST(req: Request): Promise<Response> {
  return handleAuthRequest(req);
}
