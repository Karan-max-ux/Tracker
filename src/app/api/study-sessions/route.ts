import { isValidDateString } from "@/lib/date";
import {
  apiJson,
  errorToResponse,
  guardReadRequest,
  guardWriteRequest,
  readAndValidateJson,
} from "@/lib/server/api-utils";
import { getPrisma } from "@/lib/server/db";
import {
  createStudySessionForUser,
  listStudySessionsForUser,
} from "@/lib/server/repositories/study-sessions-repo";
import { createStudySessionSchema } from "@/lib/server/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await guardReadRequest(req);
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(req.url);
  const from = searchParams.get("from")?.trim() || undefined;
  const to = searchParams.get("to")?.trim() || undefined;

  if (from && !isValidDateString(from)) {
    return apiJson(
      {
        ok: false,
        code: "VALIDATION_ERROR",
        error: "Invalid 'from' date parameter (expected YYYY-MM-DD).",
      },
      400,
    );
  }
  if (to && !isValidDateString(to)) {
    return apiJson(
      {
        ok: false,
        code: "VALIDATION_ERROR",
        error: "Invalid 'to' date parameter (expected YYYY-MM-DD).",
      },
      400,
    );
  }

  try {
    const sessions = await listStudySessionsForUser(getPrisma(), auth.user.id, {
      from,
      to,
    });
    return apiJson({ ok: true, sessions });
  } catch (error) {
    return errorToResponse(error);
  }
}

export async function POST(req: Request) {
  const auth = await guardWriteRequest(req);
  if (!auth.ok) return auth.response;

  const body = await readAndValidateJson(req, createStudySessionSchema);
  if (!body.ok) return body.response;

  try {
    const session = await createStudySessionForUser(
      getPrisma(),
      auth.user.id,
      body.data,
    );
    return apiJson({ ok: true, session }, 201);
  } catch (error) {
    return errorToResponse(error);
  }
}
