import { describe, expect, test } from "bun:test";
import { AgentOutputError } from "../src/agents/agent";
import { diagramAgent } from "../src/agents/diagram.agent";
import type { ChatMessage } from "../src/llm";
import { runAgent } from "../src/runtime/execute";
import type { ChapterInput } from "../src/schemas/common";

const chapter: ChapterInput = {
	bookTitle: "book.pdf",
	chapterTitle: "Chapter One",
	text: "Requests flow through a queue to a worker.",
	concepts: ["Queue"],
	truncated: false,
};

const valid = JSON.stringify({
	type: "flowchart",
	title: "Request flow",
	concept: "Queue",
	code: "flowchart TD\n  Client --> Queue\n  Queue --> Worker",
	explanation: "A request waits in the queue for a worker.",
});

describe("diagramAgent", () => {
	test("lists the supported types and carries the chapter", async () => {
		const calls: ChatMessage[][] = [];
		await runAgent(diagramAgent, chapter, async (messages) => {
			calls.push(messages);
			return { content: valid };
		});

		for (const type of ["flowchart", "sequence", "class", "state", "mindmap"]) {
			expect(calls[0][0].content).toContain(type);
		}
		expect(calls[0][1].content).toContain("Requests flow through a queue");
	});

	test("returns Mermaid source without a fence", async () => {
		const result = await runAgent(diagramAgent, chapter, async () => ({
			content: JSON.stringify({
				type: "flowchart",
				title: "Request flow",
				concept: "Queue",
				code: "```mermaid\nflowchart TD\n  A --> B\n```",
				explanation: "A to B.",
			}),
		}));

		expect(result.code).toBe("flowchart TD\n  A --> B");
		expect(result.concept).toBe("Queue");
	});

	test("retries an invalid diagram with the problem", async () => {
		const calls: ChatMessage[][] = [];
		const result = await runAgent(diagramAgent, chapter, async (messages) => {
			calls.push(messages);

			if (calls.length === 1) {
				return {
					content: JSON.stringify({
						type: "flowchart",
						title: "Wrong",
						concept: "Queue",
						code: "sequenceDiagram\n  A->>B: hello",
						explanation: "Wrong header.",
					}),
				};
			}

			return { content: valid };
		});

		expect(calls).toHaveLength(2);
		expect(calls[1].at(-1)?.content).toContain("first line");
		expect(result.type).toBe("flowchart");
	});

	test("fails after two invalid diagrams", async () => {
		const invalid = JSON.stringify({
			type: "flowchart",
			title: "No edges",
			concept: "Queue",
			code: "flowchart TD\n  A[Start]",
			explanation: "No edges.",
		});

		const error = await runAgent(diagramAgent, chapter, async () => ({
			content: invalid,
		})).catch((caught) => caught);

		expect(error).toBeInstanceOf(AgentOutputError);
		expect((error as AgentOutputError).problems.join(" ")).toContain("edge");
	});
});
