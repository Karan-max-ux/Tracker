import type { Metadata } from "next";
import { DataTransferView } from "@/components/settings/data-transfer-view";

export const metadata: Metadata = {
  title: "Data Transfer",
};

export default function DataTransferSettingsPage() {
  return <DataTransferView />;
}
