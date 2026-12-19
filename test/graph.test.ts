import { describe, expect, test } from "bun:test";
import { z } from "zod";
import { defineAgent } from "../src/agents/agent";
import type { Chat, ChatMessage } from "../src/llm";
import { createChapterContext } from "../src/runtime/context";
import { runChapterAgents } from "../src/runtime/graph";

const context = createChapterContext({
	bookTitle: "book.pdf",
	chapterTitle: "Chapter One",
	pages: [{ pageNum: 1, markdown: "# Queue\nA request waits in the queue." }],
});

const replies = {
	summary: JSON.stringify({
		overview: "A queue holds work.",
		concepts: [{ term: "Queue", definition: "Ordered waiting line." }],
		takeaways: ["Work waits in order."],
	}),
	diagram: JSON.stringify({
		type: "flowchart",
		title: "Flow",
		concept: "Queue",
		code: "flowchart TD\n  A --> B",
		explanation: "A to B.",
	}),
	code: JSON.stringify({
		examples: [
			{
				title: "Queue",
				language: "ts",
				code: "const queue: string[] = [];",
				explanation: "An array as a queue.",
				expectedOutput: "[]",
			},
		],
	}),
};

type Kind = keyof typeof replies | "other";

function kindOf(messages: ChatMessage[]): Kind {
	const system = messages[0]?.content ?? "";

	if (system.includes("Simple English")) return "summary";
	if (system.includes("Mermaid")) return "diagram";
	if (system.includes("code examples")) return "code";

	return "other";
}

function fakeChat(): Chat {
	return async (messages) => ({
		content: replies[kindOf(messages) as keyof typeof replies],
	});
}

describe("runChapterAgents", () => {
	test("runs every built-in agent and merges their artifacts", async () => {
		const result = await runChapterAgents(context, { chat: fakeChat() });

		expect(result.errors).toEqual([]);
		expect(Object.keys(result.artifacts).sort()).toEqual([
			"code",
			"diagram",
			"summary",
		]);
		expect((result.artifacts.summary as { overview: string }).overview).toBe(
			"A queue holds work.",
		);
		expect((result.artifacts.diagram as { type: string }).type).toBe(
			"flowchart",
		);
	});

	test("gives every agent the same chapter context", async () => {
		const seen: string[] = [];
		const chat: Chat = async (messages) => {
			seen.push(messages[1]?.content ?? "");
			return { content: replies[kindOf(messages) as keyof typeof replies] };
		};

		await runChapterAgents(context, { chat });

		expect(seen).toHaveLength(3);
		for (const content of seen) {
			expect(content).toContain("A request waits in the queue.");
			expect(content).toContain("Chapter One");
		}
	});

	test("isolates a failing agent and keeps the other artifacts", async () => {
		const chat: Chat = async (messages) =>
			kindOf(messages) === "diagram"
				? { content: "not json" }
				: { content: replies[kindOf(messages) as keyof typeof replies] };

		const result = await runChapterAgents(context, { chat });

		expect(result.errors).toHaveLength(1);
		expect(result.errors[0].agent).toBe("diagram");
		expect(result.errors[0].message).toContain("diagram");
		expect(result.artifacts.summary).toBeDefined();
		expect(result.artifacts.code).toBeDefined();
	});

	test("accepts a new agent without changing the runtime", async () => {
		const quizAgent = defineAgent<{ questions: string[] }>({
			name: "quiz",
			output: z.object({ questions: z.array(z.string().min(1)).min(1) }),
			buildMessages: () => [
				{ role: "system", content: "Quiz" },
				{ role: "user", content: "chapter" },
			],
		});

		const result = await runChapterAgents(context, {
			agents: [quizAgent],
			chat: async () => ({ content: '{"questions":["What is a queue?"]}' }),
		});

		expect(result.artifacts.quiz).toEqual({
			questions: ["What is a queue?"],
		});
		expect(result.errors).toEqual([]);
	});

	test("applies the chapter budget before every agent", async () => {
		const longContext = createChapterContext({
			bookTitle: "book.pdf",
			chapterTitle: "Long",
			pages: [{ pageNum: 1, markdown: "x".repeat(3_000) }],
		});
		const seen: string[] = [];

		await runChapterAgents(longContext, {
			maxChars: 300,
			chat: async (messages) => {
				seen.push(messages[1]?.content ?? "");
				return { content: replies[kindOf(messages) as keyof typeof replies] };
			},
		});

		expect(seen).toHaveLength(3);
		for (const content of seen) {
			expect(content).toContain("[... truncated ...]");
		}
	});

	test("stops the graph when the run is aborted", async () => {
		const aborted = new Error("aborted");
		aborted.name = "AbortError";

		await expect(
			runChapterAgents(context, {
				chat: async () => {
					throw aborted;
				},
			}),
		).rejects.toThrow("aborted");
	});
});
