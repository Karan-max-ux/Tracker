"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface SignupFormProps {
  publicSignupEnabled: boolean;
  googleSignupEnabled?: boolean;
  googleAuthEnabled?: boolean;
}

export function SignupForm({
  publicSignupEnabled,
  googleSignupEnabled = false,
  googleAuthEnabled = false,
}: SignupFormProps) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!publicSignupEnabled) {
    return (
      <div className="w-full max-w-sm bg-surface border border-border rounded-lg p-6 sm:p-8 flex flex-col gap-5">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-2 pb-1">
            <div className="w-6 h-6 bg-primary rounded-sm flex items-center justify-center shrink-0">
              <div className="w-2.5 h-2.5 bg-on-primary rounded-[2px]" />
            </div>
            <span className="text-title-md text-on-surface tracking-tight">
              CourseTrack
            </span>
          </div>
          <h1 className="text-title-lg text-on-surface">
            {googleSignupEnabled && googleAuthEnabled
              ? "Sign up with Google"
              : "Signup disabled"}
          </h1>
          <p className="text-body-sm text-text-secondary leading-relaxed">
            {googleSignupEnabled && googleAuthEnabled
              ? "Email and password signup is disabled. Go back to the sign-in page and choose Continue with Google to create an account."
              : "Public account registration is currently turned off. Contact the workspace administrator if you need access."}
          </p>
        </div>

        <Link
          href="/login"
          className="inline-flex items-center justify-center h-9 px-4 rounded bg-primary text-on-primary text-label-md hover:bg-secondary transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          Back to sign in
        </Link>

        <div className="border-t border-border pt-3 flex items-center gap-3 text-label-sm text-text-secondary">
          <Link
            href="/privacy"
            className="hover:text-on-surface underline underline-offset-4"
          >
            Privacy
          </Link>
          <span aria-hidden="true">·</span>
          <Link
            href="/terms"
            className="hover:text-on-surface underline underline-offset-4"
          >
            Terms
          </Link>
        </div>
      </div>
    );
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    if (!trimmedName || !trimmedEmail || password.length < 8) {
      setError("Enter your name, a valid email, and a password (min 8 chars).");
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await authClient.signUp.email({
        name: trimmedName,
        email: trimmedEmail,
        password,
      });

      if (result.error) {
        setError(result.error.message || "Unable to create account.");
        return;
      }

      router.push("/dashboard");
      router.refresh();
    } catch {
      setError("Unable to reach the authentication service. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="w-full max-w-sm bg-surface border border-border rounded-lg p-6 sm:p-8 flex flex-col gap-6">
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center gap-2 pb-1">
          <div className="w-6 h-6 bg-primary rounded-sm flex items-center justify-center shrink-0">
            <div className="w-2.5 h-2.5 bg-on-primary rounded-[2px]" />
          </div>
          <span className="text-title-md text-on-surface tracking-tight">
            CourseTrack
          </span>
        </div>
        <h1 className="text-title-lg text-on-surface">Create account</h1>
        <p className="text-body-sm text-text-secondary">
          Set up your personal CourseTrack account.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="signup-name"
            className="text-label-md text-on-surface"
          >
            Name
          </label>
          <Input
            id="signup-name"
            name="name"
            type="text"
            autoComplete="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Your name"
            disabled={isSubmitting}
            required
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="signup-email"
            className="text-label-md text-on-surface"
          >
            Email
          </label>
          <Input
            id="signup-email"
            name="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            disabled={isSubmitting}
            required
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="signup-password"
            className="text-label-md text-on-surface"
          >
            Password
          </label>
          <Input
            id="signup-password"
            name="password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="At least 8 characters"
            disabled={isSubmitting}
            required
          />
        </div>

        {error && (
          <div
            role="alert"
            className="rounded border border-border-strong bg-surface-subtle px-3 py-2.5 text-body-sm text-on-surface"
          >
            {error}
          </div>
        )}

        <Button
          type="submit"
          variant="default"
          disabled={isSubmitting}
          className="w-full justify-center"
        >
          {isSubmitting ? "Creating account..." : "Create account"}
        </Button>
      </form>

      <div className="border-t border-border pt-4 text-body-sm text-text-secondary">
        Already have an account?{" "}
        <Link
          href="/login"
          className="text-on-surface underline underline-offset-4 hover:text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm"
        >
          Sign in
        </Link>
      </div>
    </div>
  );
}
