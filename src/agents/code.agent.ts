import { type CodeOutput, CodeOutputSchema } from "../schemas/code";
import type { ChapterInput } from "../schemas/common";
import { defineAgent } from "./agent";

const SYSTEM_PROMPT = `You write small code examples that make a chapter concrete.

Rules:
- Stay inside the chapter's subject. Use its terms and examples.
- Every example needs a short title, a language identifier (ts, python, java, go, sql, ...), the code, and an explanation of the important lines.
- Add expected output when the result is observable.
- Keep each example short enough to read in one screen.
- Return an empty examples list when the chapter has no code worth showing.

Return only a JSON object, with no markdown fence:
{"examples":[{"title":"...","language":"ts","code":"...","explanation":"...","expectedOutput":"..."}]}`;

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

export const codeAgent = defineAgent<CodeOutput>({
	name: "code",
	output: CodeOutputSchema,
	buildMessages: (input) => [
		{ role: "system", content: SYSTEM_PROMPT },
		{ role: "user", content: chapterContent(input) },
	],
});
