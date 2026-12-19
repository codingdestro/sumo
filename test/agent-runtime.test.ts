import { describe, expect, test } from "bun:test";
import { z } from "zod";
import {
	type AgentDefinition,
	AgentOutputError,
	createAgentRegistry,
	defineAgent,
} from "../src/agents/agent";
import { LlmRequestError } from "../src/llm";
import { extractJsonObject, runAgent } from "../src/runtime/execute";
import type { ChapterInput } from "../src/schemas/common";

const chapter: ChapterInput = {
	bookTitle: "book.pdf",
	chapterTitle: "Chapter One",
	text: "The chapter body.",
	concepts: ["Caching"],
	truncated: false,
};

const answer = JSON.stringify({ value: "done" });

function echoAgent(): AgentDefinition<{ value: string }> {
	return defineAgent({
		name: "echo",
		output: z.object({ value: z.string().min(1) }),
		buildMessages: (input) => [
			{ role: "system", content: "Return JSON." },
			{ role: "user", content: `${input.chapterTitle}: ${input.text}` },
		],
	});
}

describe("extractJsonObject", () => {
	test("parses a bare object", () => {
		expect(extractJsonObject(answer)).toEqual({ value: "done" });
	});

	test("parses an object inside a code fence", () => {
		expect(extractJsonObject(`\`\`\`json\n${answer}\n\`\`\``)).toEqual({
			value: "done",
		});
	});

	test("rejects content without an object", () => {
		expect(() => extractJsonObject("no json here")).toThrow(/JSON object/);
	});
});

describe("runAgent", () => {
	test("returns the typed output and sends the chapter", async () => {
		const seen: string[] = [];
		const output = await runAgent(echoAgent(), chapter, async (messages) => {
			seen.push(...messages.map((message) => message.content));
			return { content: answer };
		});

		expect(output).toEqual({ value: "done" });
		expect(seen.join(" ")).toContain("The chapter body.");
	});

	test("retries invalid JSON once with feedback", async () => {
		const calls: string[][] = [];
		const output = await runAgent(echoAgent(), chapter, async (messages) => {
			calls.push(messages.map((message) => message.content));
			return { content: calls.length === 1 ? "not json" : answer };
		});

		expect(calls).toHaveLength(2);
		expect(calls[1].at(-1)).toContain("invalid");
		expect(output).toEqual({ value: "done" });
	});

	test("retries a schema failure with the field path", async () => {
		const calls: string[][] = [];
		const output = await runAgent(echoAgent(), chapter, async (messages) => {
			calls.push(messages.map((message) => message.content));
			return { content: calls.length === 1 ? '{"value":""}' : answer };
		});

		expect(calls).toHaveLength(2);
		expect(calls[1].at(-1)).toContain("value");
		expect(output).toEqual({ value: "done" });
	});

	test("throws AgentOutputError after two invalid replies", async () => {
		let calls = 0;
		const error = await runAgent(echoAgent(), chapter, async () => {
			calls++;
			return { content: '{"value":""}' };
		}).catch((caught) => caught);

		expect(calls).toBe(2);
		expect(error).toBeInstanceOf(AgentOutputError);
		expect((error as AgentOutputError).agent).toBe("echo");
		expect((error as AgentOutputError).problems.join(" ")).toContain("value");
	});

	test("does not retry a non-retryable LLM error", async () => {
		let calls = 0;
		await expect(
			runAgent(echoAgent(), chapter, async () => {
				calls++;
				throw new LlmRequestError(401, "unauthorized");
			}),
		).rejects.toThrow("unauthorized");

		expect(calls).toBe(1);
	});

	test("retries a retryable LLM error", async () => {
		let calls = 0;
		const output = await runAgent(echoAgent(), chapter, async () => {
			calls++;
			if (calls === 1) throw new LlmRequestError(503, "unavailable");
			return { content: answer };
		});

		expect(calls).toBe(2);
		expect(output).toEqual({ value: "done" });
	});

	test("does not retry once the run is aborted", async () => {
		let calls = 0;
		const aborted = new Error("aborted");
		aborted.name = "AbortError";

		await expect(
			runAgent(echoAgent(), chapter, async () => {
				calls++;
				throw aborted;
			}),
		).rejects.toThrow("aborted");

		expect(calls).toBe(1);
	});

	test("validates the input before calling the model", async () => {
		let calls = 0;

		await expect(
			runAgent(echoAgent(), { ...chapter, chapterTitle: " " }, async () => {
				calls++;
				return { content: answer };
			}),
		).rejects.toThrow();

		expect(calls).toBe(0);
	});
});

describe("createAgentRegistry", () => {
	test("returns a registered agent by name", () => {
		const registry = createAgentRegistry([echoAgent()]);

		expect(registry.get("echo").name).toBe("echo");
	});

	test("reports an unknown agent with the registered names", () => {
		const registry = createAgentRegistry([echoAgent()]);

		expect(() => registry.get("missing")).toThrow(/missing.*echo/s);
	});
});
