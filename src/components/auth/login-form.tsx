"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface LoginFormProps {
  nextPath: string;
  publicSignupEnabled: boolean;
}

export function LoginForm({ nextPath, publicSignupEnabled }: LoginFormProps) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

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
          Sign in with your CourseTrack email and password.
        </p>
      </div>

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
            disabled={isSubmitting}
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
          {isSubmitting ? "Signing in..." : "Sign in"}
        </Button>
      </form>

      <div className="border-t border-border pt-4 text-body-sm text-text-secondary">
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
        ) : (
          <span>
            Public signup is disabled. Create an account locally with{" "}
            <code className="font-mono text-label-sm bg-surface-subtle px-1.5 py-0.5 rounded border border-border text-on-surface">
              npm run user:create
            </code>
            .
          </span>
        )}
      </div>
    </div>
  );
}
