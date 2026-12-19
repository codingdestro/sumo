import { describe, expect, test } from "bun:test";
import { summaryAgent } from "../src/agents/summary.agent";
import type { ChatMessage } from "../src/llm";
import { runAgent } from "../src/runtime/execute";
import type { ChapterInput } from "../src/schemas/common";

const chapter: ChapterInput = {
	bookTitle: "book.pdf",
	chapterTitle: "Chapter One",
	text: "The chapter body.",
	concepts: ["Caching"],
	truncated: false,
};

const reply = JSON.stringify({
	overview: "A simple overview.",
	concepts: [{ term: "Cache", definition: "Stored work." }],
	takeaways: ["Reuse work."],
});

describe("summaryAgent", () => {
	test("asks for simple English and carries the chapter", async () => {
		const calls: ChatMessage[][] = [];
		const result = await runAgent(summaryAgent, chapter, async (messages) => {
			calls.push(messages);
			return { content: reply };
		});

		expect(result.overview).toBe("A simple overview.");
		expect(calls[0][0].content).toContain("Simple English");
		expect(calls[0][1].content).toContain("book.pdf");
		expect(calls[0][1].content).toContain("Chapter One");
		expect(calls[0][1].content).toContain("The chapter body.");
		expect(calls[0][1].content).toContain("Caching");
	});

	test("rejects a summary without takeaways", () => {
		const result = summaryAgent.output.safeParse({
			overview: "x",
			concepts: [{ term: "a", definition: "b" }],
		});

		expect(result.success).toBe(false);
	});

	test("surfaces malformed output as a retry", async () => {
		let calls = 0;
		const result = await runAgent(summaryAgent, chapter, async () => {
			calls++;
			return { content: calls === 1 ? '{"overview":"x"}' : reply };
		});

		expect(calls).toBe(2);
		expect(result.concepts[0].term).toBe("Cache");
	});
});
