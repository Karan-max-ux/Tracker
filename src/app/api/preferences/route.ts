import {
  apiJson,
  errorToResponse,
  guardReadRequest,
  guardWriteRequest,
  readAndValidateJson,
} from "@/lib/server/api-utils";
import { getPrisma } from "@/lib/server/db";
import {
  getPreferencesForUser,
  savePreferencesForUser,
} from "@/lib/server/repositories/preferences-repo";
import { updatePreferencesSchema } from "@/lib/server/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PREFERENCES_MAX_BYTES = 16 * 1024;

export async function GET(req: Request) {
  const auth = await guardReadRequest(req);
  if (!auth.ok) return auth.response;

  try {
    const result = await getPreferencesForUser(getPrisma(), auth.user.id, {
      name: auth.user.name,
      email: auth.user.email,
    });
    return apiJson({
      ok: true,
      preferences: result.preferences,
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
    updatePreferencesSchema,
    PREFERENCES_MAX_BYTES,
  );
  if (!body.ok) return body.response;

  try {
    const preferences = await savePreferencesForUser(
      getPrisma(),
      auth.user.id,
      body.data,
    );
    return apiJson({ ok: true, preferences, isDefault: false });
  } catch (error) {
    return errorToResponse(error);
  }
}
