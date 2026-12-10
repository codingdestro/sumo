import { describe, expect, test } from "bun:test";
import { loadConfig } from "../src/config";

describe("loadConfig", () => {
  test("reads and trims the OpenAI-compatible settings", () => {
    expect(
      loadConfig({
        LLM_BASE_URL: " http://localhost:1234/v1/ ",
        LLM_API_KEY: " secret ",
        LLM_MODEL: " deepseek-chat ",
      }),
    ).toEqual({
      baseUrl: "http://localhost:1234/v1",
      apiKey: "secret",
      model: "deepseek-chat",
    });
  });

  test("names every missing variable", () => {
    expect(() => loadConfig({})).toThrow(/LLM_BASE_URL/);
    expect(() => loadConfig({ LLM_BASE_URL: "x" })).toThrow(/LLM_API_KEY, LLM_MODEL/);
  });
});
