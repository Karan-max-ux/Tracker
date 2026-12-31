import {
  apiJson,
  errorToResponse,
  guardReadRequest,
  guardWriteRequest,
  readAndValidateJson,
} from "@/lib/server/api-utils";
import { getPrisma } from "@/lib/server/db";
import {
  createTaskForUser,
  listTasksForUser,
} from "@/lib/server/repositories/tasks-repo";
import { createTaskSchema } from "@/lib/server/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await guardReadRequest(req);
  if (!auth.ok) return auth.response;

  try {
    const tasks = await listTasksForUser(getPrisma(), auth.user.id);
    return apiJson({ ok: true, tasks });
  } catch (error) {
    return errorToResponse(error);
  }
}

export async function POST(req: Request) {
  const auth = await guardWriteRequest(req);
  if (!auth.ok) return auth.response;

  const body = await readAndValidateJson(req, createTaskSchema);
  if (!body.ok) return body.response;

  try {
    const task = await createTaskForUser(getPrisma(), auth.user.id, body.data);
    return apiJson({ ok: true, task }, 201);
  } catch (error) {
    return errorToResponse(error);
  }
}
