import {
  apiJson,
  errorToResponse,
  guardReadRequest,
  guardWriteRequest,
  readAndValidateJson,
} from "@/lib/server/api-utils";
import { getPrisma } from "@/lib/server/db";
import {
  deleteCommitmentForUser,
  getCommitmentForUser,
  updateCommitmentForUser,
} from "@/lib/server/repositories/availability-repo";
import { commitmentInputSchema } from "@/lib/server/schemas";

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
    const commitment = await getCommitmentForUser(
      getPrisma(),
      auth.user.id,
      id,
    );
    if (!commitment) {
      return apiJson(
        { ok: false, code: "NOT_FOUND", error: "Commitment not found." },
        404,
      );
    }
    return apiJson({ ok: true, commitment });
  } catch (error) {
    return errorToResponse(error);
  }
}

export async function PATCH(req: Request, context: RouteContext) {
  const auth = await guardWriteRequest(req);
  if (!auth.ok) return auth.response;

  const body = await readAndValidateJson(req, commitmentInputSchema);
  if (!body.ok) return body.response;

  try {
    const { id } = await context.params;
    const commitment = await updateCommitmentForUser(
      getPrisma(),
      auth.user.id,
      id,
      body.data,
    );
    return apiJson({ ok: true, commitment });
  } catch (error) {
    return errorToResponse(error);
  }
}

export async function DELETE(req: Request, context: RouteContext) {
  const auth = await guardWriteRequest(req);
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;
    await deleteCommitmentForUser(getPrisma(), auth.user.id, id);
    return apiJson({ ok: true });
  } catch (error) {
    return errorToResponse(error);
  }
}
