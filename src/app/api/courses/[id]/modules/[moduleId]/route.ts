import {
  apiJson,
  errorToResponse,
  guardWriteRequest,
} from "@/lib/server/api-utils";
import { getPrisma } from "@/lib/server/db";
import { deleteModuleForUser } from "@/lib/server/repositories/courses-repo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string; moduleId: string }>;
}

export async function DELETE(req: Request, context: RouteContext) {
  const auth = await guardWriteRequest(req);
  if (!auth.ok) return auth.response;

  try {
    const { id, moduleId } = await context.params;
    const course = await deleteModuleForUser(
      getPrisma(),
      auth.user.id,
      id,
      moduleId,
    );
    return apiJson({ ok: true, course });
  } catch (error) {
    return errorToResponse(error);
  }
}
