import type { Metadata } from "next";
import { SignupForm } from "@/components/auth/signup-form";
import { isPublicSignupEnabled } from "@/lib/env";

export const metadata: Metadata = {
  title: "Create account",
};

export const dynamic = "force-dynamic";

export default function SignupPage() {
  const publicSignupEnabled = isPublicSignupEnabled();
  return <SignupForm publicSignupEnabled={publicSignupEnabled} />;
}
