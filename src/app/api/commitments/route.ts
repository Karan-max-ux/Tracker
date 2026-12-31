import {
  apiJson,
  errorToResponse,
  guardReadRequest,
  guardWriteRequest,
  readAndValidateJson,
} from "@/lib/server/api-utils";
import { getPrisma } from "@/lib/server/db";
import {
  createCommitmentForUser,
  listCommitmentsForUser,
} from "@/lib/server/repositories/availability-repo";
import { commitmentInputSchema } from "@/lib/server/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await guardReadRequest(req);
  if (!auth.ok) return auth.response;

  try {
    const commitments = await listCommitmentsForUser(getPrisma(), auth.user.id);
    return apiJson({ ok: true, commitments });
  } catch (error) {
    return errorToResponse(error);
  }
}

export async function POST(req: Request) {
  const auth = await guardWriteRequest(req);
  if (!auth.ok) return auth.response;

  const body = await readAndValidateJson(req, commitmentInputSchema);
  if (!body.ok) return body.response;

  try {
    const commitment = await createCommitmentForUser(
      getPrisma(),
      auth.user.id,
      body.data,
    );
    return apiJson({ ok: true, commitment }, 201);
  } catch (error) {
    return errorToResponse(error);
  }
}
