import type { Metadata } from "next";
import { LoginForm } from "@/components/auth/login-form";
import { sanitizeNextPath } from "@/lib/auth/session";
import {
  isGoogleAuthConfigured,
  isGoogleSignupEnabled,
  isPublicSignupEnabled,
} from "@/lib/env";

export const metadata: Metadata = {
  title: "Sign in",
};

export const dynamic = "force-dynamic";

interface LoginPageProps {
  searchParams: Promise<{ next?: string; error?: string; account?: string }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  const nextPath = sanitizeNextPath(params.next);
  const publicSignupEnabled = isPublicSignupEnabled();
  const googleAuthEnabled = isGoogleAuthConfigured();
  const googleSignupEnabled = isGoogleSignupEnabled();

  return (
    <LoginForm
      nextPath={nextPath}
      publicSignupEnabled={publicSignupEnabled}
      googleAuthEnabled={googleAuthEnabled}
      googleSignupEnabled={googleSignupEnabled}
      oauthErrorCode={params.error ?? null}
      accountDeleted={params.account === "deleted"}
    />
  );
}
