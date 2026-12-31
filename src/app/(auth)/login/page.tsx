import type { Metadata } from "next";
import { LoginForm } from "@/components/auth/login-form";
import { sanitizeNextPath } from "@/lib/auth/session";
import { isPublicSignupEnabled } from "@/lib/env";

export const metadata: Metadata = {
  title: "Sign in",
};

export const dynamic = "force-dynamic";

interface LoginPageProps {
  searchParams: Promise<{ next?: string }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  const nextPath = sanitizeNextPath(params.next);
  const publicSignupEnabled = isPublicSignupEnabled();

  return (
    <LoginForm
      nextPath={nextPath}
      publicSignupEnabled={publicSignupEnabled}
    />
  );
}
