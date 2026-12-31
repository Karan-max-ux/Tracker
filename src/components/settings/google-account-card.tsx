"use client";

import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Link2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { authClient } from "@/lib/auth/client";
import { getGoogleAuthErrorMessage } from "@/lib/auth/oauth-errors";

interface GoogleAccountCardProps {
  googleAuthEnabled: boolean;
  googleConnectedParam?: boolean;
  oauthErrorCode?: string | null;
}

export function GoogleAccountCard({
  googleAuthEnabled,
  googleConnectedParam = false,
  oauthErrorCode = null,
}: GoogleAccountCardProps) {
  const [isConnected, setIsConnected] = useState(false);
  const [isChecking, setIsChecking] = useState(true);
  const [isLinking, setIsLinking] = useState(false);
  const [error, setError] = useState<string | null>(() =>
    getGoogleAuthErrorMessage(oauthErrorCode),
  );
  const [success, setSuccess] = useState<string | null>(
    googleConnectedParam
      ? "Your Google account is now connected to this CourseTrack account."
      : null,
  );

  useEffect(() => {
    let cancelled = false;
    void authClient
      .listAccounts()
      .then((res) => {
        if (cancelled) return;
        const accounts = Array.isArray(res.data) ? res.data : [];
        const hasGoogle = accounts.some(
          (acc) =>
            acc &&
            typeof acc === "object" &&
            (acc as { providerId?: string }).providerId === "google",
        );
        setIsConnected(hasGoogle);
      })
      .catch(() => {
        // Keep UI non-destructive if account status cannot be fetched
      })
      .finally(() => {
        if (!cancelled) setIsChecking(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  async function handleConnectGoogle() {
    setError(null);
    setSuccess(null);
    setIsLinking(true);
    try {
      const result = await authClient.linkSocial({
        provider: "google",
        callbackURL: "/settings/preferences?google=connected",
        errorCallbackURL: "/settings/preferences",
      });
      if (result?.error) {
        setError(
          getGoogleAuthErrorMessage(result.error.code) ||
            result.error.message ||
            "Unable to connect Google account. Please try again.",
        );
        setIsLinking(false);
      }
    } catch {
      setError("Unable to start Google account linking. Please try again.");
      setIsLinking(false);
    }
  }

  return (
    <Card className="p-6 flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <CardTitle>Connected Sign-In Accounts</CardTitle>
            {!isChecking && isConnected && (
              <Badge variant="default">
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Google connected</span>
              </Badge>
            )}
          </div>
          <p className="text-body-sm text-text-secondary">
            Link your Google account (basic profile and email only) to sign in to this existing CourseTrack account and data. Email and password sign-in remains active.
          </p>
        </div>

        {googleAuthEnabled && !isConnected && !isChecking && (
          <Button
            type="button"
            variant="outline"
            onClick={() => void handleConnectGoogle()}
            disabled={isLinking}
          >
            <Link2 className="w-4 h-4 stroke-[1.75]" aria-hidden="true" />
            <span>
              {isLinking ? "Redirecting to Google..." : "Connect Google account"}
            </span>
          </Button>
        )}
      </div>

      {!googleAuthEnabled && !isConnected && (
        <p className="text-body-sm text-text-secondary">
          Google sign-in is not configured on this server. Set both{" "}
          <code className="font-mono text-label-sm bg-surface-subtle px-1 py-0.5 rounded border border-border text-on-surface">
            GOOGLE_CLIENT_ID
          </code>{" "}
          and{" "}
          <code className="font-mono text-label-sm bg-surface-subtle px-1 py-0.5 rounded border border-border text-on-surface">
            GOOGLE_CLIENT_SECRET
          </code>{" "}
          to enable connecting a Google account.
        </p>
      )}

      {isConnected && (
        <p className="text-body-sm text-text-secondary">
          Your Google account is linked. You can sign in using either Google or your email and password.
        </p>
      )}

      {success && (
        <div
          role="status"
          className="flex items-center gap-2 px-3 py-2 rounded-md border border-border bg-surface-subtle text-body-sm text-on-surface"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{success}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 px-3 py-2 rounded-md border border-primary bg-surface-subtle text-body-sm text-on-surface"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}
    </Card>
  );
}
