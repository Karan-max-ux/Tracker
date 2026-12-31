import {
  apiJson,
  errorToResponse,
  guardWriteRequest,
  readAndValidateJson,
} from "@/lib/server/api-utils";
import { getPrisma } from "@/lib/server/db";
import { updateMessageForUser } from "@/lib/server/repositories/assistant-repo";
import { updateAssistantMessageSchema } from "@/lib/server/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MESSAGE_MAX_BYTES = 32 * 1024;

interface RouteContext {
  params: Promise<{ id: string; messageId: string }>;
}

export async function PATCH(req: Request, context: RouteContext) {
  const auth = await guardWriteRequest(req);
  if (!auth.ok) return auth.response;

  const body = await readAndValidateJson(
    req,
    updateAssistantMessageSchema,
    MESSAGE_MAX_BYTES,
  );
  if (!body.ok) return body.response;

  try {
    const { id, messageId } = await context.params;
    const conversation = await updateMessageForUser(
      getPrisma(),
      auth.user.id,
      id,
      messageId,
      body.data,
    );
    return apiJson({ ok: true, conversation });
  } catch (error) {
    return errorToResponse(error);
  }
}
