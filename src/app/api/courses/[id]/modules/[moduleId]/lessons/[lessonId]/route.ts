import {
  apiJson,
  errorToResponse,
  guardWriteRequest,
  readAndValidateJson,
} from "@/lib/server/api-utils";
import { getPrisma } from "@/lib/server/db";
import {
  deleteLessonForUser,
  updateLessonForUser,
} from "@/lib/server/repositories/courses-repo";
import { updateLessonSchema } from "@/lib/server/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string; moduleId: string; lessonId: string }>;
}

export async function PATCH(req: Request, context: RouteContext) {
  const auth = await guardWriteRequest(req);
  if (!auth.ok) return auth.response;

  const body = await readAndValidateJson(req, updateLessonSchema);
  if (!body.ok) return body.response;

  try {
    const { id, moduleId, lessonId } = await context.params;
    const course = await updateLessonForUser(
      getPrisma(),
      auth.user.id,
      id,
      moduleId,
      lessonId,
      body.data,
    );
    return apiJson({ ok: true, course });
  } catch (error) {
    return errorToResponse(error);
  }
}

export async function DELETE(req: Request, context: RouteContext) {
  const auth = await guardWriteRequest(req);
  if (!auth.ok) return auth.response;

  try {
    const { id, moduleId, lessonId } = await context.params;
    const course = await deleteLessonForUser(
      getPrisma(),
      auth.user.id,
      id,
      moduleId,
      lessonId,
    );
    return apiJson({ ok: true, course });
  } catch (error) {
    return errorToResponse(error);
  }
}
