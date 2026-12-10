import { describe, expect, test } from "bun:test";
import type { ChatReply } from "../src/llm";
import { createRunStats, trackUsage } from "../src/stats";

const messages = [{ role: "user" as const, content: "hi" }];

describe("trackUsage", () => {
  test("accumulates calls and tokens per section and globally", async () => {
    const stats = createRunStats();
    const replies: ChatReply[] = [
      { content: "a", usage: { prompt: 10, completion: 5, total: 15 } },
      { content: "b", usage: { prompt: 20, completion: 5, total: 25 } },
    ];
    let next = 0;
    const tracked = trackUsage(async () => replies[next++], stats);

    await tracked.chat(messages);
    await tracked.chat(messages);

    expect(stats.calls).toBe(2);
    expect(stats.promptTokens).toBe(30);
    expect(stats.completionTokens).toBe(10);
    expect(stats.totalTokens).toBe(40);
    expect(stats.unknownUsageCalls).toBe(0);
    expect(tracked.usage).toEqual({ calls: 2, tokens: 40 });
  });

  test("marks tokens unknown when the endpoint omits usage", async () => {
    const stats = createRunStats();
    const tracked = trackUsage(async () => ({ content: "a" }), stats);

    await tracked.chat(messages);

    expect(tracked.usage).toEqual({ calls: 1, tokens: null });
    expect(stats.unknownUsageCalls).toBe(1);
  });

  test("marks tokens unknown when the request fails", async () => {
    const stats = createRunStats();
    const tracked = trackUsage(async () => {
      throw new Error("boom");
    }, stats);

    await expect(tracked.chat(messages)).rejects.toThrow("boom");

    expect(stats.calls).toBe(1);
    expect(tracked.usage).toEqual({ calls: 1, tokens: null });
    expect(stats.unknownUsageCalls).toBe(1);
  });
});
