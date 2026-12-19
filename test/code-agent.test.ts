import { describe, expect, test } from "bun:test";
import { AgentOutputError } from "../src/agents/agent";
import { codeAgent } from "../src/agents/code.agent";
import type { ChatMessage } from "../src/llm";
import { runAgent } from "../src/runtime/execute";
import type { ChapterInput } from "../src/schemas/common";

const chapter: ChapterInput = {
	bookTitle: "book.pdf",
	chapterTitle: "Chapter One",
	text: "A cache stores results.",
	concepts: ["Cache"],
	truncated: false,
};

const valid = JSON.stringify({
	examples: [
		{
			title: "Memoize a call",
			language: "ts",
			code: "const memo = new Map<string, number>();",
			explanation: "Look the value up before recomputing.",
			expectedOutput: "same value on the second call",
		},
	],
});

describe("codeAgent", () => {
	test("asks for a language, an explanation, and expected output", async () => {
		const calls: ChatMessage[][] = [];
		await runAgent(codeAgent, chapter, async (messages) => {
			calls.push(messages);
			return { content: valid };
		});

		expect(calls[0][0].content).toContain("language");
		expect(calls[0][0].content).toContain("explanation");
		expect(calls[0][0].content).toContain("expected output");
		expect(calls[0][0].content).toContain("empty");
		expect(calls[0][1].content).toContain("A cache stores results.");
	});

	test("accepts an empty list when the chapter has no code", async () => {
		const result = await runAgent(codeAgent, chapter, async () => ({
			content: '{"examples":[]}',
		}));

		expect(result.examples).toEqual([]);
	});

	test("returns structured examples", async () => {
		const result = await runAgent(codeAgent, chapter, async () => ({
			content: valid,
		}));

		expect(result.examples[0]).toMatchObject({
			language: "ts",
			expectedOutput: "same value on the second call",
		});
	});

	test("retries blank code with the example path", async () => {
		const calls: ChatMessage[][] = [];
		const result = await runAgent(codeAgent, chapter, async (messages) => {
			calls.push(messages);

			if (calls.length === 1) {
				return {
					content: JSON.stringify({
						examples: [
							{
								title: "Empty",
								language: "ts",
								code: "   ",
								explanation: "Nothing.",
							},
						],
					}),
				};
			}

			return { content: valid };
		});

		expect(calls).toHaveLength(2);
		expect(calls[1].at(-1)?.content).toContain("examples.0.code");
		expect(result.examples[0].title).toBe("Memoize a call");
	});

	test("fails after two invalid replies", async () => {
		const invalid = JSON.stringify({
			examples: [
				{
					title: "Bad",
					language: "c plus plus",
					code: "int x;",
					explanation: "x",
				},
			],
		});

		const error = await runAgent(codeAgent, chapter, async () => ({
			content: invalid,
		})).catch((caught) => caught);

		expect(error).toBeInstanceOf(AgentOutputError);
		expect((error as AgentOutputError).problems.join(" ")).toContain(
			"examples.0.language",
		);
	});
});
