export interface LlmConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
}

const REQUIRED = ["LLM_BASE_URL", "LLM_API_KEY", "LLM_MODEL"] as const;

export function loadConfig(env: Record<string, string | undefined> = process.env): LlmConfig {
  const missing = REQUIRED.filter((name) => !env[name]?.trim());

  if (missing.length > 0) {
    throw new Error(`Missing environment variables: ${missing.join(", ")}`);
  }

  return {
    baseUrl: env.LLM_BASE_URL!.trim().replace(/\/+$/, ""),
    apiKey: env.LLM_API_KEY!.trim(),
    model: env.LLM_MODEL!.trim(),
  };
}
