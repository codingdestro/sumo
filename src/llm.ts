import type { LlmConfig } from "./config";

export interface ChatMessage {
  role: "system" | "user";
  content: string;
}

export interface TokenUsage {
  prompt: number;
  completion: number;
  total: number;
}

export interface ChatReply {
  content: string;
  usage?: TokenUsage;
}

export type Chat = (messages: ChatMessage[]) => Promise<ChatReply>;

export class LlmRequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "LlmRequestError";
  }

  get retryable(): boolean {
    return this.status === 429 || this.status >= 500;
  }
}

interface UsagePayload {
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
}

interface ChatCompletionResponse {
  choices?: Array<{ message?: { content?: string } }>;
  usage?: UsagePayload;
}

function toUsage(payload: UsagePayload | undefined): TokenUsage | undefined {
  if (!payload) return undefined;

  const prompt = payload.prompt_tokens ?? 0;
  const completion = payload.completion_tokens ?? 0;

  return {
    prompt,
    completion,
    total: payload.total_tokens ?? prompt + completion,
  };
}

export function createChat(
  config: LlmConfig,
  fetchImpl: typeof fetch = fetch,
  signal?: AbortSignal,
): Chat {
  return async (messages) => {
    const response = await fetchImpl(`${config.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({ model: config.model, messages }),
      signal,
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new LlmRequestError(
        response.status,
        `LLM request failed: ${response.status} ${detail.slice(0, 200)}`,
      );
    }

    const data = (await response.json()) as ChatCompletionResponse;
    const content = data.choices?.[0]?.message?.content;

    if (!content) {
      throw new Error("LLM response had no content");
    }

    return { content, usage: toUsage(data.usage) };
  };
}
