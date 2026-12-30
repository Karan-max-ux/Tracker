import type { Metadata } from "next";
import { AssistantView } from "@/components/assistant/assistant-view";
import {
  MOCK_CONVERSATIONS,
  SUGGESTED_PROMPTS,
} from "@/data/mock/assistant";

export const metadata: Metadata = {
  title: "AI Assistant",
};

export default function AssistantPage() {
  return (
    <AssistantView
      conversations={MOCK_CONVERSATIONS}
      suggestedPrompts={SUGGESTED_PROMPTS}
    />
  );
}
