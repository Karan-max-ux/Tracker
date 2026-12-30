import type { Metadata } from "next";
import { IntegrationsView } from "@/components/settings/integrations-view";
import { PLATFORM_INTEGRATIONS } from "@/data/mock/settings";

export const metadata: Metadata = {
  title: "Integrations",
};

export default function IntegrationsSettingsPage() {
  return <IntegrationsView integrations={PLATFORM_INTEGRATIONS} />;
}
