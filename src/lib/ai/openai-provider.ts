import { buildAssistantSystemPrompt } from "@/lib/ai/prompt";
import { createUnavailableProviderError } from "@/lib/ai/provider";
import type {
  AIProvider,
  AIProviderRequest,
  AIProviderResponse,
} from "@/types/assistant";

const DEFAULT_OPENAI_MODEL = "gpt-4o-mini";

export function isOpenAIConfigured(): boolean {
  return Boolean(process.env.OPENAI_API_KEY?.trim());
}

/**
 * Server-only OpenAI provider adapter using native fetch.
 * Never exposes OPENAI_API_KEY to the client or logs secrets.
 */
export const openAIProvider: AIProvider = {
  id: "openai",
  async generateReply(
    request: AIProviderRequest,
    signal?: AbortSignal,
  ): Promise<AIProviderResponse> {
    const apiKey = process.env.OPENAI_API_KEY?.trim();
    if (!apiKey) {
      throw createUnavailableProviderError();
    }

    const model = process.env.OPENAI_MODEL?.trim() || DEFAULT_OPENAI_MODEL;
    const systemPrompt = buildAssistantSystemPrompt(
      request.context,
      request.includeContext,
    );

    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.3,
        max_tokens: 700,
        messages: [
          { role: "system", content: systemPrompt },
          ...request.messages.map((msg) => ({
            role: msg.role,
            content: msg.content,
          })),
        ],
      }),
      signal,
    });

    if (!response.ok) {
      throw new Error(`OpenAI request failed with status ${response.status}.`);
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content?.trim();

    if (!content) {
      throw new Error("OpenAI returned an empty response.");
    }

    return {
      content,
      sourceMode: "openai",
    };
  },
};
