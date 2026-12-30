import type { Metadata } from "next";
import { AvailabilityView } from "@/components/settings/availability-view";
import {
  AVAILABILITY_WINDOWS,
  PERSONAL_COMMITMENTS,
} from "@/data/mock/settings";

export const metadata: Metadata = {
  title: "Study Availability",
};

export default function AvailabilitySettingsPage() {
  return (
    <AvailabilityView
      initialWindows={AVAILABILITY_WINDOWS}
      commitments={PERSONAL_COMMITMENTS}
    />
  );
}
