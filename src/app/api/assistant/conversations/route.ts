import {
  apiJson,
  errorToResponse,
  guardReadRequest,
  guardWriteRequest,
  readAndValidateJson,
} from "@/lib/server/api-utils";
import { getPrisma } from "@/lib/server/db";
import {
  createConversationForUser,
  listConversationsForUser,
} from "@/lib/server/repositories/assistant-repo";
import { createAssistantConversationSchema } from "@/lib/server/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CONVERSATION_MAX_BYTES = 32 * 1024;

export async function GET(req: Request) {
  const auth = await guardReadRequest(req);
  if (!auth.ok) return auth.response;

  try {
    const conversations = await listConversationsForUser(
      getPrisma(),
      auth.user.id,
    );
    return apiJson({ ok: true, conversations });
  } catch (error) {
    return errorToResponse(error);
  }
}

export async function POST(req: Request) {
  const auth = await guardWriteRequest(req);
  if (!auth.ok) return auth.response;

  const body = await readAndValidateJson(
    req,
    createAssistantConversationSchema,
    CONVERSATION_MAX_BYTES,
  );
  if (!body.ok) return body.response;

  try {
    const conversation = await createConversationForUser(
      getPrisma(),
      auth.user.id,
      body.data,
    );
    return apiJson({ ok: true, conversation }, 201);
  } catch (error) {
    return errorToResponse(error);
  }
}
