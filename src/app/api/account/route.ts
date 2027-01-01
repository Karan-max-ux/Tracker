import { z } from "zod";
import {
  apiJson,
  errorToResponse,
  guardWriteRequest,
  readAndValidateJson,
} from "@/lib/server/api-utils";
import { getPrisma } from "@/lib/server/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const deleteAccountSchema = z
  .object({
    confirm: z.literal("DELETE", {
      message: 'Type "DELETE" to permanently confirm account deletion.',
    }),
  })
  .strict();

const SESSION_COOKIE_NAMES = [
  "better-auth.session_token",
  "__Secure-better-auth.session_token",
];

function clearAuthCookies(response: Response): void {
  for (const name of SESSION_COOKIE_NAMES) {
    const secureFlag = name.startsWith("__Secure-") ? "; Secure" : "";
    response.headers.append(
      "Set-Cookie",
      `${name}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureFlag}`,
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await guardWriteRequest(req);
  if (!auth.ok) return auth.response;

  const body = await readAndValidateJson(req, deleteAccountSchema);
  if (!body.ok) return body.response;

  try {
    const prisma = getPrisma();
    const userId = auth.user.id;
    const rawEmail = auth.user.email.trim();
    const lowerEmail = rawEmail.toLowerCase();

    await prisma.$transaction(async (tx) => {
      await tx.verification.deleteMany({
        where: {
          identifier: {
            in: rawEmail === lowerEmail ? [lowerEmail] : [rawEmail, lowerEmail],
          },
        },
      });
      // Cascades across sessions, accounts, courses, modules, lessons, tasks,
      // study sessions, availability, commitments, preferences, assistant
      // conversations/messages, integration preferences, and import runs.
      await tx.user.delete({ where: { id: userId } });
    });

    const response = apiJson({ ok: true, deleted: true });
    clearAuthCookies(response);
    return response;
  } catch (error) {
    return errorToResponse(error);
  }
}
