import { createSign, generateKeyPairSync } from "node:crypto";
import { config as loadEnv } from "dotenv";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { PrismaClient } from "@/generated/prisma/client";

vi.mock("server-only", () => ({}));

loadEnv({ path: ".env.local" });
loadEnv({ path: ".env" });

function resolveTestDatabaseUrl(): string {
  const explicit = process.env.TEST_DATABASE_URL?.trim();
  if (explicit) return explicit;
  const base = process.env.DATABASE_URL?.trim();
  if (!base) throw new Error("DATABASE_URL or TEST_DATABASE_URL required.");
  const parsed = new URL(base);
  parsed.pathname = "/coursetrack_test";
  return parsed.toString();
}

const dbUrl = resolveTestDatabaseUrl();
const dbName = new URL(dbUrl).pathname.replace(/^\/+/, "");
if (dbName !== "coursetrack_test") {
  throw new Error(
    `SAFETY ABORT: Google OAuth DB tests refuse DB "${dbName}". Only "coursetrack_test" is permitted.`,
  );
}

const pool = new Pool({ connectionString: dbUrl });
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

import { createCourseTrackAuth } from "@/lib/auth/auth";

const BASE_URL = "http://localhost:3000";
const MOCK_CLIENT_ID = "mock-google-client-id.apps.googleusercontent.com";
const MOCK_CLIENT_SECRET = "mock-google-client-secret";
const MOCK_KID = "mock-google-kid-1";

// Generate a real RS256 keypair so Better Auth's full JWT/JWKS verification executes
const { publicKey, privateKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
});
const publicJwk = {
  ...publicKey.export({ format: "jwk" }),
  kid: MOCK_KID,
  use: "sig",
  alg: "RS256",
};

function base64Url(input: string | Buffer): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function signMockGoogleIdToken(claims: {
  sub: string;
  email: string;
  email_verified: boolean;
  name: string;
}): string {
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(
    JSON.stringify({ alg: "RS256", typ: "JWT", kid: MOCK_KID }),
  );
  const payload = base64Url(
    JSON.stringify({
      iss: "https://accounts.google.com",
      aud: MOCK_CLIENT_ID,
      iat: now,
      exp: now + 3600,
      ...claims,
    }),
  );
  const signingInput = `${header}.${payload}`;
  const signer = createSign("RSA-SHA256");
  signer.update(signingInput);
  signer.end();
  const signature = base64Url(signer.sign(privateKey));
  return `${signingInput}.${signature}`;
}

function extractCookies(res: Response): string {
  const getSetCookie = (
    res.headers as unknown as { getSetCookie?: () => string[] }
  ).getSetCookie;
  const list =
    typeof getSetCookie === "function"
      ? getSetCookie.call(res.headers)
      : res.headers.get("set-cookie")
        ? [res.headers.get("set-cookie")!]
        : [];
  return list.map((c) => c.split(";")[0]).join("; ");
}

function mockGoogleEndpoints(claims: {
  sub: string;
  email: string;
  email_verified: boolean;
  name: string;
}) {
  const idToken = signMockGoogleIdToken(claims);
  const originalFetch = globalThis.fetch;
  return vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url === "https://oauth2.googleapis.com/token") {
        return new Response(
          JSON.stringify({
            access_token: "mock-access-token",
            token_type: "Bearer",
            expires_in: 3600,
            scope: "openid email profile",
            id_token: idToken,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url === "https://www.googleapis.com/oauth2/v3/certs") {
        return new Response(JSON.stringify({ keys: [publicJwk] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return originalFetch(input, init);
    });
}

describe("Google OAuth login & explicit account linking (coursetrack_test)", () => {
  const secret = "test-better-auth-secret-minimum-32-chars-google";
  const password = "ExistingPassword123!";
  let existingEmail = "";
  let existingUserId = "";

  const makeAuth = (disableSignUp = true) =>
    createCourseTrackAuth(prisma, {
      secret,
      baseURL: BASE_URL,
      disableSignUp,
      includeNextCookies: false,
      google: {
        clientId: MOCK_CLIENT_ID,
        clientSecret: MOCK_CLIENT_SECRET,
      },
    });

  beforeAll(async () => {
    await prisma.$connect();
  });

  afterAll(async () => {
    if (existingUserId) {
      await prisma.user.deleteMany({ where: { id: existingUserId } }).catch(() => {});
    }
    await prisma.$disconnect();
    await pool.end();
  });

  beforeEach(async () => {
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    existingEmail = `google-owner-${suffix}@test.local`;

    // Clean any leftovers from prior test
    await prisma.verification.deleteMany({});
    await prisma.session.deleteMany({});
    await prisma.account.deleteMany({});
    await prisma.user.deleteMany({});

    // Provision existing email/password user (same as npm run user:create)
    const provisionAuth = makeAuth(false);
    const created = await provisionAuth.api.signUpEmail({
      body: { name: "Existing Owner", email: existingEmail, password },
    });
    existingUserId = created.user.id;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("requests only basic openid/email/profile scopes without include_granted_scopes", async () => {
    const auth = makeAuth(true);
    const initRes = await auth.handler(
      new Request(`${BASE_URL}/api/auth/sign-in/social`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: BASE_URL,
        },
        body: JSON.stringify({
          provider: "google",
          callbackURL: "/dashboard",
          errorCallbackURL: "/login",
        }),
      }),
    );
    expect(initRes.status).toBe(200);
    const body = (await initRes.json()) as { url: string };
    const authUrl = new URL(body.url);
    expect(authUrl.origin).toBe("https://accounts.google.com");
    const scopes = (authUrl.searchParams.get("scope") ?? "").split(" ").sort();
    expect(scopes).toEqual(["email", "openid", "profile"]);
    expect(authUrl.searchParams.get("include_granted_scopes")).toBeNull();
  });

  it("rejects unknown Google accounts when public signup is off (creates zero users)", async () => {
    mockGoogleEndpoints({
      sub: "google-sub-stranger",
      email: "stranger@test.local",
      email_verified: true,
      name: "Stranger",
    });

    const auth = makeAuth(true);
    const initRes = await auth.handler(
      new Request(`${BASE_URL}/api/auth/sign-in/social`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: BASE_URL },
        body: JSON.stringify({
          provider: "google",
          callbackURL: "/dashboard",
          errorCallbackURL: "/login",
        }),
      }),
    );
    const stateCookie = extractCookies(initRes);
    const { url } = (await initRes.json()) as { url: string };
    const state = new URL(url).searchParams.get("state")!;

    const cbRes = await auth.handler(
      new Request(
        `${BASE_URL}/api/auth/callback/google?code=mock-code&state=${encodeURIComponent(state)}`,
        { headers: { Cookie: stateCookie } },
      ),
    );
    expect(cbRes.status).toBe(302);
    const location = cbRes.headers.get("location") ?? "";
    expect(location).toContain("/login");
    expect(location).toContain("error=signup_disabled");
    expect(await prisma.user.count()).toBe(1);
    expect(await prisma.account.count({ where: { providerId: "google" } })).toBe(0);
  });

  it("does NOT auto-link an existing email/password account on Google sign-in", async () => {
    // Even with a verified Google email matching the existing local user,
    // disableImplicitLinking keeps it unlinked until explicit Connect Google account.
    mockGoogleEndpoints({
      sub: "google-sub-owner",
      email: existingEmail,
      email_verified: true,
      name: "Existing Owner",
    });

    const auth = makeAuth(true);
    const initRes = await auth.handler(
      new Request(`${BASE_URL}/api/auth/sign-in/social`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: BASE_URL },
        body: JSON.stringify({
          provider: "google",
          callbackURL: "/dashboard",
          errorCallbackURL: "/login",
        }),
      }),
    );
    const stateCookie = extractCookies(initRes);
    const { url } = (await initRes.json()) as { url: string };
    const state = new URL(url).searchParams.get("state")!;

    const cbRes = await auth.handler(
      new Request(
        `${BASE_URL}/api/auth/callback/google?code=mock-code&state=${encodeURIComponent(state)}`,
        { headers: { Cookie: stateCookie } },
      ),
    );
    expect(cbRes.status).toBe(302);
    const location = cbRes.headers.get("location") ?? "";
    expect(location).toContain("error=account_not_linked");
    expect(await prisma.account.count({ where: { providerId: "google" } })).toBe(0);
  });

  it("handles cancelled Google login cleanly without modifying the database", async () => {
    const auth = makeAuth(true);
    const initRes = await auth.handler(
      new Request(`${BASE_URL}/api/auth/sign-in/social`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: BASE_URL },
        body: JSON.stringify({
          provider: "google",
          callbackURL: "/dashboard",
          errorCallbackURL: "/login",
        }),
      }),
    );
    const stateCookie = extractCookies(initRes);
    const { url } = (await initRes.json()) as { url: string };
    const state = new URL(url).searchParams.get("state")!;

    const cbRes = await auth.handler(
      new Request(
        `${BASE_URL}/api/auth/callback/google?error=access_denied&state=${encodeURIComponent(state)}`,
        { headers: { Cookie: stateCookie } },
      ),
    );
    expect(cbRes.status).toBe(302);
    const location = cbRes.headers.get("location") ?? "";
    expect(location).toContain("/login");
    expect(location).toContain("error=access_denied");
    expect(await prisma.account.count({ where: { providerId: "google" } })).toBe(0);
  });

  it("links Google explicitly while signed in, allows linked Google login, and preserves password login", async () => {
    mockGoogleEndpoints({
      sub: "google-sub-linked-owner",
      email: existingEmail,
      email_verified: true,
      name: "Existing Owner",
    });

    const auth = makeAuth(true);

    // 1. Sign in with existing email/password
    const pwSignIn = await auth.handler(
      new Request(`${BASE_URL}/api/auth/sign-in/email`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: BASE_URL },
        body: JSON.stringify({ email: existingEmail, password }),
      }),
    );
    expect(pwSignIn.status).toBe(200);
    const sessionCookie = extractCookies(pwSignIn);

    // 2. Explicitly link Google account while signed in
    const linkInit = await auth.handler(
      new Request(`${BASE_URL}/api/auth/link-social`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: BASE_URL,
          Cookie: sessionCookie,
        },
        body: JSON.stringify({
          provider: "google",
          callbackURL: "/settings/preferences?google=connected",
          errorCallbackURL: "/settings/preferences",
        }),
      }),
    );
    expect(linkInit.status).toBe(200);
    const linkStateCookie = extractCookies(linkInit);
    const { url: linkUrl } = (await linkInit.json()) as { url: string };
    const linkState = new URL(linkUrl).searchParams.get("state")!;

    const linkCb = await auth.handler(
      new Request(
        `${BASE_URL}/api/auth/callback/google?code=mock-link&state=${encodeURIComponent(linkState)}`,
        { headers: { Cookie: [sessionCookie, linkStateCookie].filter(Boolean).join("; ") } },
      ),
    );
    expect(linkCb.status).toBe(302);
    expect(linkCb.headers.get("location")).toContain("/settings/preferences?google=connected");
    expect(await prisma.user.count()).toBe(1);
    const linkedAcc = await prisma.account.findFirstOrThrow({
      where: { userId: existingUserId, providerId: "google" },
    });
    expect(linkedAcc.accountId).toBe("google-sub-linked-owner");

    // 3. Subsequent Google login signs directly into existingUserId
    const googleInit = await auth.handler(
      new Request(`${BASE_URL}/api/auth/sign-in/social`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: BASE_URL },
        body: JSON.stringify({
          provider: "google",
          callbackURL: "/dashboard",
          errorCallbackURL: "/login",
        }),
      }),
    );
    const googleStateCookie = extractCookies(googleInit);
    const { url: googleUrl } = (await googleInit.json()) as { url: string };
    const googleState = new URL(googleUrl).searchParams.get("state")!;

    const googleCb = await auth.handler(
      new Request(
        `${BASE_URL}/api/auth/callback/google?code=mock-login&state=${encodeURIComponent(googleState)}`,
        { headers: { Cookie: googleStateCookie } },
      ),
    );
    expect(googleCb.status).toBe(302);
    expect(googleCb.headers.get("location")).toContain("/dashboard");
    const googleSessionCookie = extractCookies(googleCb);
    const sessionCheck = await auth.api.getSession({
      headers: new Headers({ Cookie: googleSessionCookie }),
    });
    expect(sessionCheck?.user.id).toBe(existingUserId);

    // 4. Email/password login remains completely unchanged
    const pwAfter = await auth.handler(
      new Request(`${BASE_URL}/api/auth/sign-in/email`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: BASE_URL },
        body: JSON.stringify({ email: existingEmail, password }),
      }),
    );
    expect(pwAfter.status).toBe(200);
    const pwSessionCookie = extractCookies(pwAfter);
    const pwSession = await auth.api.getSession({
      headers: new Headers({ Cookie: pwSessionCookie }),
    });
    expect(pwSession?.user.id).toBe(existingUserId);
  });
});
