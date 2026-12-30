import type { Metadata } from "next";
import { AssistantView } from "@/components/assistant/assistant-view";
import { AssistantProvider } from "@/hooks/use-assistant";

export const metadata: Metadata = {
  title: "AI Assistant",
};

export default function AssistantPage() {
  return (
    <AssistantProvider>
      <AssistantView />
    </AssistantProvider>
  );
}
