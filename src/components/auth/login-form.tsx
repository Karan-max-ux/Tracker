"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth/client";
import { getGoogleAuthErrorMessage } from "@/lib/auth/oauth-errors";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface LoginFormProps {
  nextPath: string;
  publicSignupEnabled: boolean;
  googleAuthEnabled?: boolean;
  googleSignupEnabled?: boolean;
  oauthErrorCode?: string | null;
  accountDeleted?: boolean;
}

export function LoginForm({
  nextPath,
  publicSignupEnabled,
  googleAuthEnabled = false,
  googleSignupEnabled = false,
  oauthErrorCode = null,
  accountDeleted = false,
}: LoginFormProps) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(() =>
    getGoogleAuthErrorMessage(oauthErrorCode),
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError("Enter both your email address and password.");
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await authClient.signIn.email({
        email: trimmedEmail,
        password,
      });

      if (result.error) {
        if (result.error.status === 503) {
          setError(
            "Database is currently unavailable. Please check PostgreSQL and try again.",
          );
        } else if (result.error.status === 429) {
          setError(
            result.error.message ||
              "Too many sign-in attempts. Please wait a moment and try again.",
          );
        } else {
          setError(result.error.message || "Invalid email or password.");
        }
        return;
      }

      router.push(nextPath);
      router.refresh();
    } catch {
      setError("Unable to reach the authentication service. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleGoogleSignIn() {
    setError(null);
    setIsGoogleLoading(true);
    try {
      const result = await authClient.signIn.social({
        provider: "google",
        callbackURL: nextPath,
        errorCallbackURL: "/login",
      });
      if (result?.error) {
        setError(
          getGoogleAuthErrorMessage(result.error.code) ||
            result.error.message ||
            "Google sign-in failed. Please try again.",
        );
        setIsGoogleLoading(false);
      }
    } catch {
      setError("Unable to start Google sign-in. Please try again.");
      setIsGoogleLoading(false);
    }
  }

  const busy = isSubmitting || isGoogleLoading;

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
        <h1 className="text-title-lg text-on-surface">Sign in</h1>
        <p className="text-body-sm text-text-secondary">
          {googleAuthEnabled
            ? "Sign in with your email and password or Google account."
            : "Sign in with your CourseTrack email and password."}
        </p>
      </div>

      {accountDeleted && (
        <div
          role="status"
          className="rounded border border-border bg-surface-subtle px-3 py-2.5 text-body-sm text-on-surface"
        >
          Your account and all associated data have been permanently deleted.
        </div>
      )}

      <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="login-email"
            className="text-label-md text-on-surface"
          >
            Email
          </label>
          <Input
            id="login-email"
            name="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            disabled={busy}
            required
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="login-password"
            className="text-label-md text-on-surface"
          >
            Password
          </label>
          <Input
            id="login-password"
            name="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter your password"
            disabled={busy}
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
          disabled={busy}
          className="w-full justify-center"
        >
          {isSubmitting ? "Signing in..." : "Sign in"}
        </Button>
      </form>

      {googleAuthEnabled && (
        <div className="flex flex-col gap-3">
          <div className="relative flex items-center justify-center">
            <div className="absolute inset-0 flex items-center">
              <span className="w-full border-t border-border" />
            </div>
            <span className="relative bg-surface px-2 text-label-sm text-text-secondary">
              or
            </span>
          </div>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => void handleGoogleSignIn()}
            className="w-full justify-center gap-2"
          >
            <svg
              aria-hidden="true"
              className="w-4 h-4 shrink-0"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
            >
              <path d="M21 12.2c0-.7-.1-1.4-.2-2H12v3.9h5.1c-.2 1.2-.9 2.2-1.9 2.9v2.4h3.1c1.8-1.7 2.7-4.1 2.7-7.2Z" />
              <path d="M12 21c2.5 0 4.6-.8 6.2-2.2l-3.1-2.4c-.8.6-1.9.9-3.1.9-2.4 0-4.4-1.6-5.1-3.8H3.7V16C5.3 19.1 8.4 21 12 21Z" />
              <path d="M6.9 13.5c-.2-.5-.3-1-.3-1.5s.1-1 .3-1.5V8H3.7C3.2 9.2 3 10.6 3 12s.2 2.8.7 4l3.2-2.5Z" />
              <path d="M12 6.7c1.4 0 2.6.5 3.6 1.4l2.7-2.7C16.6 3.9 14.5 3 12 3 8.4 3 5.3 4.9 3.7 8l3.2 2.5C7.6 8.3 9.6 6.7 12 6.7Z" />
            </svg>
            <span>
              {isGoogleLoading ? "Redirecting to Google..." : "Continue with Google"}
            </span>
          </Button>
        </div>
      )}

      <div className="border-t border-border pt-4 flex flex-col gap-3 text-body-sm text-text-secondary">
        {publicSignupEnabled ? (
          <span>
            Need an account?{" "}
            <Link
              href="/signup"
              className="text-on-surface underline underline-offset-4 hover:text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm"
            >
              Create account
            </Link>
          </span>
        ) : googleSignupEnabled && googleAuthEnabled ? (
          <span>
            New to CourseTrack? Use{" "}
            <strong className="font-medium text-on-surface">
              Continue with Google
            </strong>{" "}
            above to create an account. Email and password signup is disabled.
          </span>
        ) : (
          <span>
            Public signup is currently disabled. Contact the workspace
            administrator if you need access.
          </span>
        )}
        <div className="flex items-center gap-3 text-label-sm text-text-secondary">
          <Link
            href="/privacy"
            className="hover:text-on-surface underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm"
          >
            Privacy
          </Link>
          <span aria-hidden="true">·</span>
          <Link
            href="/terms"
            className="hover:text-on-surface underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm"
          >
            Terms
          </Link>
        </div>
      </div>
    </div>
  );
}
