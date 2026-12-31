import type { Metadata } from "next";
import { PreferencesView } from "@/components/settings/preferences-view";
import { isGoogleAuthConfigured } from "@/lib/env";

export const metadata: Metadata = {
  title: "Preferences",
};

export const dynamic = "force-dynamic";

interface PreferencesSettingsPageProps {
  searchParams: Promise<{ google?: string; error?: string }>;
}

export default async function PreferencesSettingsPage({
  searchParams,
}: PreferencesSettingsPageProps) {
  const params = await searchParams;
  return (
    <PreferencesView
      googleAuthEnabled={isGoogleAuthConfigured()}
      googleConnectedParam={params.google === "connected"}
      oauthErrorCode={params.error ?? null}
    />
  );
}
