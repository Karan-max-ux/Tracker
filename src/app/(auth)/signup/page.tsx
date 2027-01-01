import type { Metadata } from "next";
import { SignupForm } from "@/components/auth/signup-form";
import {
  isGoogleAuthConfigured,
  isGoogleSignupEnabled,
  isPublicSignupEnabled,
} from "@/lib/env";

export const metadata: Metadata = {
  title: "Create account",
};

export const dynamic = "force-dynamic";

export default function SignupPage() {
  const publicSignupEnabled = isPublicSignupEnabled();
  const googleSignupEnabled = isGoogleSignupEnabled();
  const googleAuthEnabled = isGoogleAuthConfigured();
  return (
    <SignupForm
      publicSignupEnabled={publicSignupEnabled}
      googleSignupEnabled={googleSignupEnabled}
      googleAuthEnabled={googleAuthEnabled}
    />
  );
}
