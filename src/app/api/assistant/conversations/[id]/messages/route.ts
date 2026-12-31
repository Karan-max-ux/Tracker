import {
  apiJson,
  errorToResponse,
  guardWriteRequest,
  readAndValidateJson,
} from "@/lib/server/api-utils";
import { getPrisma } from "@/lib/server/db";
import { appendMessageForUser } from "@/lib/server/repositories/assistant-repo";
import { appendAssistantMessageSchema } from "@/lib/server/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MESSAGE_MAX_BYTES = 32 * 1024;

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(req: Request, context: RouteContext) {
  const auth = await guardWriteRequest(req);
  if (!auth.ok) return auth.response;

  const body = await readAndValidateJson(
    req,
    appendAssistantMessageSchema,
    MESSAGE_MAX_BYTES,
  );
  if (!body.ok) return body.response;

  try {
    const { id } = await context.params;
    const conversation = await appendMessageForUser(
      getPrisma(),
      auth.user.id,
      id,
      body.data,
    );
    return apiJson({ ok: true, conversation }, 201);
  } catch (error) {
    return errorToResponse(error);
  }
}
