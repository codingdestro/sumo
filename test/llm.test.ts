import { describe, expect, test } from "bun:test";
import { createChat } from "../src/llm";

const config = { baseUrl: "http://api.test/v1", apiKey: "secret", model: "cheap" };

describe("createChat", () => {
  test("posts an OpenAI-compatible chat request", async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fakeFetch = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ choices: [{ message: { content: "hello" } }] }), {
        status: 200,
      });
    }) as unknown as typeof fetch;

    const chat = createChat(config, fakeFetch);
    const answer = await chat([{ role: "user", content: "hi" }]);

    expect(answer.content).toBe("hello");
    expect(answer.usage).toBeUndefined();
    expect(calls[0].url).toBe("http://api.test/v1/chat/completions");
    expect((calls[0].init.headers as Record<string, string>).authorization).toBe("Bearer secret");

    const body = JSON.parse(String(calls[0].init.body));
    expect(body.model).toBe("cheap");
    expect(body.messages).toEqual([{ role: "user", content: "hi" }]);
  });

  test("maps token usage from the response", async () => {
    const fakeFetch = (async () =>
      new Response(
        JSON.stringify({
          choices: [{ message: { content: "hi" } }],
          usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
        }),
        { status: 200 },
      )) as unknown as typeof fetch;

    const reply = await createChat(config, fakeFetch)([{ role: "user", content: "hi" }]);

    expect(reply.usage).toEqual({ prompt: 10, completion: 5, total: 15 });
  });

  test("throws with the status on a failed request", async () => {
    const fakeFetch = (async () => new Response("nope", { status: 500 })) as unknown as typeof fetch;
    const chat = createChat(config, fakeFetch);

    await expect(chat([{ role: "user", content: "hi" }])).rejects.toThrow(/500/);
  });

  test("throws when the response has no content", async () => {
    const fakeFetch = (async () =>
      new Response(JSON.stringify({ choices: [] }), { status: 200 })) as unknown as typeof fetch;
    const chat = createChat(config, fakeFetch);

    await expect(chat([{ role: "user", content: "hi" }])).rejects.toThrow(/no content/);
  });
});
