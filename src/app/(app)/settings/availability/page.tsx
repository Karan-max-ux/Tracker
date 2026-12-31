import type { Metadata } from "next";
import { AvailabilityView } from "@/components/settings/availability-view";

export const metadata: Metadata = {
  title: "Study Availability",
};

export default function AvailabilitySettingsPage() {
  return <AvailabilityView />;
}
