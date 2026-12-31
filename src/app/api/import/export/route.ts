import {
  apiJson,
  errorToResponse,
  guardReadRequest,
} from "@/lib/server/api-utils";
import { getPrisma } from "@/lib/server/db";
import { exportUserWorkspaceFromDb } from "@/lib/server/import-export";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await guardReadRequest(req);
  if (!auth.ok) return auth.response;

  try {
    const backup = await exportUserWorkspaceFromDb(getPrisma(), auth.user.id);
    return apiJson({ ok: true, backup });
  } catch (error) {
    return errorToResponse(error);
  }
}
