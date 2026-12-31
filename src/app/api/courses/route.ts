import {
  COURSE_MAX_JSON_BYTES,
  apiJson,
  errorToResponse,
  guardReadRequest,
  guardWriteRequest,
  readAndValidateJson,
} from "@/lib/server/api-utils";
import { getPrisma } from "@/lib/server/db";
import {
  createCourseForUser,
  listCoursesForUser,
} from "@/lib/server/repositories/courses-repo";
import { createCourseSchema } from "@/lib/server/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await guardReadRequest(req);
  if (!auth.ok) return auth.response;

  try {
    const courses = await listCoursesForUser(getPrisma(), auth.user.id);
    return apiJson({ ok: true, courses });
  } catch (error) {
    return errorToResponse(error);
  }
}

export async function POST(req: Request) {
  const auth = await guardWriteRequest(req);
  if (!auth.ok) return auth.response;

  const body = await readAndValidateJson(
    req,
    createCourseSchema,
    COURSE_MAX_JSON_BYTES,
  );
  if (!body.ok) return body.response;

  try {
    const course = await createCourseForUser(
      getPrisma(),
      auth.user.id,
      body.data,
    );
    return apiJson({ ok: true, course }, 201);
  } catch (error) {
    return errorToResponse(error);
  }
}
