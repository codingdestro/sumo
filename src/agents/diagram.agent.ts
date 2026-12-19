import type { ChapterInput } from "../schemas/common";
import { type Diagram, DiagramSchema } from "../schemas/diagram";
import { defineAgent } from "./agent";

const SYSTEM_PROMPT = `You draw one Mermaid diagram that makes the chapter's main idea easier to see.

Pick the type that fits the content:
- flowchart: steps, decisions, or data flow
- sequence: messages between actors over time
- class: types and their relationships
- state: states and transitions
- mindmap: a central idea and its parts

Rules:
- The first line must be the Mermaid header for the type: "flowchart TD", "sequenceDiagram", "classDiagram", "stateDiagram-v2", or "mindmap".
- Include at least one edge between nodes.
- Return raw Mermaid source. Do not wrap it in a code fence.
- Keep labels short and use words from the chapter.
- Name the chapter idea the diagram explains in "concept".

Return only a JSON object, with no markdown fence:
{"type":"flowchart","title":"...","concept":"the chapter idea the diagram explains","code":"flowchart TD\\n  A --> B","explanation":"two or three sentences"}`;

function chapterContent(input: ChapterInput): string {
	const lines = [`Book: ${input.bookTitle}`, `Chapter: ${input.chapterTitle}`];

	if (input.concepts.length > 0) {
		lines.push(`Concepts to cover: ${input.concepts.join(", ")}`);
	}

	if (input.truncated) {
		lines.push(
			"Note: only the first part of the chapter fits in this request.",
		);
	}

	lines.push("", input.text);

	return lines.join("\n");
}

export const diagramAgent = defineAgent<Diagram>({
	name: "diagram",
	output: DiagramSchema,
	buildMessages: (input) => [
		{ role: "system", content: SYSTEM_PROMPT },
		{ role: "user", content: chapterContent(input) },
	],
});
