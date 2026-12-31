import {
  COURSE_MAX_JSON_BYTES,
  apiJson,
  errorToResponse,
  guardWriteRequest,
  readAndValidateJson,
} from "@/lib/server/api-utils";
import { getPrisma } from "@/lib/server/db";
import { addModuleForUser } from "@/lib/server/repositories/courses-repo";
import { createModuleSchema } from "@/lib/server/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(req: Request, context: RouteContext) {
  const auth = await guardWriteRequest(req);
  if (!auth.ok) return auth.response;

  const body = await readAndValidateJson(
    req,
    createModuleSchema,
    COURSE_MAX_JSON_BYTES,
  );
  if (!body.ok) return body.response;

  try {
    const { id } = await context.params;
    const course = await addModuleForUser(
      getPrisma(),
      auth.user.id,
      id,
      body.data,
    );
    return apiJson({ ok: true, course }, 201);
  } catch (error) {
    return errorToResponse(error);
  }
}
