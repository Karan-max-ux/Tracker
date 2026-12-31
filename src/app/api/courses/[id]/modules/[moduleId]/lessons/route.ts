import {
  apiJson,
  errorToResponse,
  guardWriteRequest,
  readAndValidateJson,
} from "@/lib/server/api-utils";
import { getPrisma } from "@/lib/server/db";
import { addLessonForUser } from "@/lib/server/repositories/courses-repo";
import { createLessonSchema } from "@/lib/server/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string; moduleId: string }>;
}

export async function POST(req: Request, context: RouteContext) {
  const auth = await guardWriteRequest(req);
  if (!auth.ok) return auth.response;

  const body = await readAndValidateJson(req, createLessonSchema);
  if (!body.ok) return body.response;

  try {
    const { id, moduleId } = await context.params;
    const course = await addLessonForUser(
      getPrisma(),
      auth.user.id,
      id,
      moduleId,
      body.data,
    );
    return apiJson({ ok: true, course }, 201);
  } catch (error) {
    return errorToResponse(error);
  }
}
