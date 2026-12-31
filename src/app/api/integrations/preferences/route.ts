import {
  apiJson,
  errorToResponse,
  guardReadRequest,
  guardWriteRequest,
  readAndValidateJson,
} from "@/lib/server/api-utils";
import { getPrisma } from "@/lib/server/db";
import {
  getIntegrationPreferencesForUser,
  saveIntegrationPreferencesForUser,
} from "@/lib/server/repositories/integration-preferences-repo";
import { updateIntegrationPreferencesSchema } from "@/lib/server/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await guardReadRequest(req);
  if (!auth.ok) return auth.response;

  try {
    const result = await getIntegrationPreferencesForUser(
      getPrisma(),
      auth.user.id,
    );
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
    updateIntegrationPreferencesSchema,
  );
  if (!body.ok) return body.response;

  try {
    const preferences = await saveIntegrationPreferencesForUser(
      getPrisma(),
      auth.user.id,
      body.data,
    );
    return apiJson({ ok: true, preferences, isDefault: false });
  } catch (error) {
    return errorToResponse(error);
  }
}
