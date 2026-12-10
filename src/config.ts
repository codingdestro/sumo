export interface LlmConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
}

export function loadConfig(env: Record<string, string | undefined> = process.env): LlmConfig {
  const baseUrl = env.LLM_BASE_URL?.trim();
  const apiKey = env.LLM_API_KEY?.trim();
  const model = env.LLM_MODEL?.trim();

  if (!baseUrl || !apiKey || !model) {
    const missing = [
      !baseUrl && "LLM_BASE_URL",
      !apiKey && "LLM_API_KEY",
      !model && "LLM_MODEL",
    ].filter(Boolean);

    throw new Error(`Missing environment variables: ${missing.join(", ")}`);
  }

  return {
    baseUrl: baseUrl.replace(/\/+$/, ""),
    apiKey,
    model,
  };
}
