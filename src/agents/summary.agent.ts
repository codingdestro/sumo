import type { ChapterInput } from "../schemas/common";
import { type Summary, SummarySchema } from "../schemas/summary";
import { defineAgent } from "./agent";

const SYSTEM_PROMPT = `You explain a book chapter in Simple English for a reader who wants to understand it well enough to explain it to someone else.

Rules:
- Explain hard ideas with plain words and a concrete example.
- Keep technical terms, numbers, and trade-offs accurate. Do not invent facts.
- Cover the chapter itself, not your background knowledge.

Return only a JSON object, with no markdown fence:
{"overview":"four to eight sentences","concepts":[{"term":"...","definition":"one or two sentences"}],"takeaways":["..."]}`;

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

export const summaryAgent = defineAgent<Summary>({
	name: "summary",
	output: SummarySchema,
	buildMessages: (input) => [
		{ role: "system", content: SYSTEM_PROMPT },
		{ role: "user", content: chapterContent(input) },
	],
});
