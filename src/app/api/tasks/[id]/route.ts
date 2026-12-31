import {
  apiJson,
  errorToResponse,
  guardReadRequest,
  guardWriteRequest,
  readAndValidateJson,
} from "@/lib/server/api-utils";
import { getPrisma } from "@/lib/server/db";
import {
  deleteTaskForUser,
  getTaskForUser,
  updateTaskForUser,
} from "@/lib/server/repositories/tasks-repo";
import { updateTaskSchema } from "@/lib/server/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(req: Request, context: RouteContext) {
  const auth = await guardReadRequest(req);
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;
    const task = await getTaskForUser(getPrisma(), auth.user.id, id);
    if (!task) {
      return apiJson(
        { ok: false, code: "NOT_FOUND", error: "Task not found." },
        404,
      );
    }
    return apiJson({ ok: true, task });
  } catch (error) {
    return errorToResponse(error);
  }
}

export async function PATCH(req: Request, context: RouteContext) {
  const auth = await guardWriteRequest(req);
  if (!auth.ok) return auth.response;

  const body = await readAndValidateJson(req, updateTaskSchema);
  if (!body.ok) return body.response;

  try {
    const { id } = await context.params;
    const task = await updateTaskForUser(
      getPrisma(),
      auth.user.id,
      id,
      body.data,
    );
    return apiJson({ ok: true, task });
  } catch (error) {
    return errorToResponse(error);
  }
}

export async function DELETE(req: Request, context: RouteContext) {
  const auth = await guardWriteRequest(req);
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;
    await deleteTaskForUser(getPrisma(), auth.user.id, id);
    return apiJson({ ok: true });
  } catch (error) {
    return errorToResponse(error);
  }
}
