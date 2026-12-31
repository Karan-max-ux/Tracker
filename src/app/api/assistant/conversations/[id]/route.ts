import {
  apiJson,
  errorToResponse,
  guardReadRequest,
  guardWriteRequest,
  readAndValidateJson,
} from "@/lib/server/api-utils";
import { getPrisma } from "@/lib/server/db";
import {
  deleteConversationForUser,
  getConversationForUser,
  updateConversationTitleForUser,
} from "@/lib/server/repositories/assistant-repo";
import { updateAssistantConversationSchema } from "@/lib/server/schemas";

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
    const conversation = await getConversationForUser(
      getPrisma(),
      auth.user.id,
      id,
    );
    if (!conversation) {
      return apiJson(
        { ok: false, code: "NOT_FOUND", error: "Conversation not found." },
        404,
      );
    }
    return apiJson({ ok: true, conversation });
  } catch (error) {
    return errorToResponse(error);
  }
}

export async function PATCH(req: Request, context: RouteContext) {
  const auth = await guardWriteRequest(req);
  if (!auth.ok) return auth.response;

  const body = await readAndValidateJson(
    req,
    updateAssistantConversationSchema,
  );
  if (!body.ok) return body.response;

  try {
    const { id } = await context.params;
    const conversation = await updateConversationTitleForUser(
      getPrisma(),
      auth.user.id,
      id,
      body.data.title,
    );
    return apiJson({ ok: true, conversation });
  } catch (error) {
    return errorToResponse(error);
  }
}

export async function DELETE(req: Request, context: RouteContext) {
  const auth = await guardWriteRequest(req);
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;
    await deleteConversationForUser(getPrisma(), auth.user.id, id);
    return apiJson({ ok: true });
  } catch (error) {
    return errorToResponse(error);
  }
}
