import type { Metadata } from "next";
import { PreferencesView } from "@/components/settings/preferences-view";
import { MOCK_USER } from "@/data/mock/dashboard";
import { NOTIFICATION_SETTINGS } from "@/data/mock/settings";

export const metadata: Metadata = {
  title: "Preferences",
};

export default function PreferencesSettingsPage() {
  return (
    <PreferencesView
      defaultDisplayName={MOCK_USER.name}
      notifications={NOTIFICATION_SETTINGS}
    />
  );
}
