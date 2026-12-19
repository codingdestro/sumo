import { describe, expect, test } from "bun:test";
import { CodeOutputSchema } from "../src/schemas/code";
import { ChapterInputSchema } from "../src/schemas/common";
import { DiagramSchema } from "../src/schemas/diagram";
import { SummarySchema } from "../src/schemas/summary";

function issuePaths(
	schema: { safeParse: (value: unknown) => unknown },
	value: unknown,
): string[] {
	const result = schema.safeParse(value) as {
		success: boolean;
		error?: { issues: Array<{ path: PropertyKey[] }> };
	};

	return result.success
		? []
		: (result.error?.issues ?? []).map((issue) => issue.path.join("."));
}

describe("ChapterInputSchema", () => {
	test("fills the optional fields", () => {
		const parsed = ChapterInputSchema.parse({
			bookTitle: "book.pdf",
			chapterTitle: "Chapter One",
			text: "Body",
		});

		expect(parsed).toEqual({
			bookTitle: "book.pdf",
			chapterTitle: "Chapter One",
			text: "Body",
			concepts: [],
			truncated: false,
		});
	});

	test("rejects blank fields with their paths", () => {
		const paths = issuePaths(ChapterInputSchema, {
			bookTitle: " ",
			chapterTitle: "Chapter One",
			text: "",
		});

		expect(paths).toContain("bookTitle");
		expect(paths).toContain("text");
	});
});

describe("SummarySchema", () => {
	const valid = {
		overview: "Plain English.",
		concepts: [{ term: "Cache", definition: "Stored work." }],
		takeaways: ["Reuse beats recompute."],
	};

	test("parses a complete summary", () => {
		expect(SummarySchema.parse(valid)).toEqual(valid);
	});

	test("rejects a missing takeaways list", () => {
		const { takeaways: _takeaways, ...withoutTakeaways } = valid;

		expect(issuePaths(SummarySchema, withoutTakeaways)).toContain("takeaways");
	});

	test("rejects a concept without a definition", () => {
		const paths = issuePaths(SummarySchema, {
			...valid,
			concepts: [{ term: "Cache", definition: "" }],
		});

		expect(paths).toContain("concepts.0.definition");
	});
});

describe("DiagramSchema", () => {
	test("parses a flowchart, strips a Mermaid fence, and keeps the concept", () => {
		const parsed = DiagramSchema.parse({
			type: "flowchart",
			title: "Flow",
			concept: "Request routing",
			code: "```mermaid\nflowchart LR\n  A --> B\n```",
			explanation: "A goes to B.",
		});

		expect(parsed.code).toBe("flowchart LR\n  A --> B");
		expect(parsed.concept).toBe("Request routing");
	});

	test("rejects a diagram with no source concept", () => {
		const paths = issuePaths(DiagramSchema, {
			type: "flowchart",
			title: "Flow",
			code: "flowchart TD\n  A --> B",
			explanation: "No concept.",
		});

		expect(paths).toContain("concept");
	});

	test("rejects a header that does not match the declared type", () => {
		const result = DiagramSchema.safeParse({
			type: "flowchart",
			title: "Flow",
			concept: "Routing",
			code: "sequenceDiagram\n  A->>B: hi",
			explanation: "Wrong shape.",
		});

		expect(result.success).toBe(false);
		if (!result.success) {
			expect(
				result.error.issues.map((issue) => issue.message).join(" "),
			).toContain("first line");
		}
	});

	test("rejects a flowchart with no edges", () => {
		const result = DiagramSchema.safeParse({
			type: "flowchart",
			title: "Flow",
			concept: "Routing",
			code: "flowchart TD\n  A[Start]",
			explanation: "No edges.",
		});

		expect(result.success).toBe(false);
		if (!result.success) {
			expect(
				result.error.issues.map((issue) => issue.message).join(" "),
			).toContain("edge");
		}
	});

	test("accepts each supported diagram type", () => {
		const cases: Array<[string, string]> = [
			["sequence", "sequenceDiagram\n  Alice->>Bob: Hello"],
			["class", "classDiagram\n  Animal <|-- Duck"],
			["state", "stateDiagram-v2\n  [*] --> Idle"],
			["mindmap", "mindmap\n  root\n    child"],
		];

		for (const [type, code] of cases) {
			const result = DiagramSchema.safeParse({
				type,
				title: type,
				concept: type,
				code,
				explanation: "ok",
			});

			expect(result.success).toBe(true);
		}
	});

	test("rejects a mindmap without children", () => {
		const result = DiagramSchema.safeParse({
			type: "mindmap",
			title: "Map",
			concept: "Parts",
			code: "mindmap",
			explanation: "Empty.",
		});

		expect(result.success).toBe(false);
	});
});

describe("CodeOutputSchema", () => {
	const example = {
		title: "Add two numbers",
		language: "ts",
		code: "const sum = (a: number) => a + 2;",
		explanation: "Adds two.",
		expectedOutput: "2",
	};

	test("keeps the expected output when present", () => {
		const parsed = CodeOutputSchema.parse({ examples: [example] });

		expect(parsed.examples[0].expectedOutput).toBe("2");
	});

	test("accepts an empty list for a chapter with no code", () => {
		expect(CodeOutputSchema.parse({ examples: [] })).toEqual({ examples: [] });
	});

	test("rejects blank code with the example path", () => {
		const paths = issuePaths(CodeOutputSchema, {
			examples: [{ ...example, code: "   " }],
		});

		expect(paths).toContain("examples.0.code");
	});

	test("rejects a language that is not an identifier", () => {
		const paths = issuePaths(CodeOutputSchema, {
			examples: [{ ...example, language: "c plus plus" }],
		});

		expect(paths).toContain("examples.0.language");
	});
});
