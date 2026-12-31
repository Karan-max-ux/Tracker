import {
  apiJson,
  errorToResponse,
  guardReadRequest,
  guardWriteRequest,
  readAndValidateJson,
} from "@/lib/server/api-utils";
import { getPrisma } from "@/lib/server/db";
import {
  getAvailabilityForUser,
  replaceWeeklyAvailabilityForUser,
} from "@/lib/server/repositories/availability-repo";
import { updateAvailabilitySchema } from "@/lib/server/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const AVAILABILITY_MAX_BYTES = 16 * 1024;

export async function GET(req: Request) {
  const auth = await guardReadRequest(req);
  if (!auth.ok) return auth.response;

  try {
    const result = await getAvailabilityForUser(getPrisma(), auth.user.id);
    return apiJson({
      ok: true,
      availability: result.config,
      isDefault: result.isDefault,
    });
  } catch (error) {
    return errorToResponse(error);
  }
}

export async function PUT(req: Request) {
  const auth = await guardWriteRequest(req);
  if (!auth.ok) return auth.response;

  const body = await readAndValidateJson(
    req,
    updateAvailabilitySchema,
    AVAILABILITY_MAX_BYTES,
  );
  if (!body.ok) return body.response;

  try {
    const weekly = await replaceWeeklyAvailabilityForUser(
      getPrisma(),
      auth.user.id,
      body.data.weekly,
    );
    return apiJson({ ok: true, weekly });
  } catch (error) {
    return errorToResponse(error);
  }
}
