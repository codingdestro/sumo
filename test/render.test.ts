import { describe, expect, test } from "bun:test";
import type { SectionNode } from "../src/outline";
import {
	chapterFileName,
	renderChapter,
	type SummarizedSection,
} from "../src/render";
import type { SectionSummary } from "../src/summarize";

function node(
	overrides: Partial<SectionNode> & { title: string },
): SectionNode {
	return {
		level: 1,
		startPage: 1,
		endPage: 1,
		bodyPages: [1],
		children: [],
		...overrides,
	};
}

function summary(overrides: Partial<SectionSummary> = {}): SectionSummary {
	return {
		name: "Chapter One",
		description: "Basics.",
		keyDetails: ["K"],
		summary: "Prose.",
		bullets: ["B"],
		takeaways: ["T"],
		...overrides,
	};
}

const child: SummarizedSection = {
	node: node({
		title: "Section A",
		level: 2,
		startPage: 3,
		endPage: 3,
		bodyPages: [3],
	}),
	summary: summary({
		name: "Section A",
		description: "Alpha.",
		keyDetails: ["KA"],
		summary: "Section prose.",
		bullets: ["SB"],
		takeaways: ["ST"],
	}),
	children: [],
};

const chapter: SummarizedSection = {
	node: node({
		title: "Chapter One",
		startPage: 2,
		endPage: 4,
		bodyPages: [2],
	}),
	summary: summary(),
	children: [child],
};

describe("renderChapter", () => {
	test("writes front matter, the chapter summary, and nested sections", () => {
		expect(renderChapter(chapter, { source: "book.pdf", model: "cheap" })).toBe(
			[
				"---",
				'name: "Chapter One"',
				'description: "Basics."',
				"key_details:",
				'  - "K"',
				"pages: 2-4",
				'source: "book.pdf"',
				'model: "cheap"',
				"---",
				"",
				"Prose.",
				"",
				"- B",
				"",
				"**Key takeaways**",
				"",
				"- T",
				"",
				"## Section A (p. 3)",
				"",
				"Section prose.",
				"",
				"- SB",
				"",
				"**Key takeaways**",
				"",
				"- ST",
				"",
			].join("\n"),
		);
	});

	test("renders a parent with no own pages as grouping only", () => {
		const group: SummarizedSection = {
			node: node({
				title: "Part One",
				startPage: 1,
				endPage: 3,
				bodyPages: [],
			}),
			summary: null,
			children: [child],
		};

		const output = renderChapter(group, { source: "book.pdf", model: "cheap" });

		expect(output).toContain('name: "Part One"');
		expect(output).toContain("key_details: []");
		expect(output).toContain("pages: 1-3");
		expect(output).not.toContain("Prose.");
		expect(output).toContain("## Section A (p. 3)");
	});
});

describe("chapterFileName", () => {
	test("prefixes the order and slugifies the title", () => {
		expect(chapterFileName(1, "1. Introduction: Why?")).toBe(
			"01-1-introduction-why.md",
		);
		expect(chapterFileName(12, "  ")).toBe("12-chapter.md");
	});
});

describe("renderChapter study aids", () => {
	const meta = { source: "book.pdf", model: "cheap" };

	const aids = {
		artifacts: {
			summary: {
				overview: "A plain recap.",
				concepts: [{ term: "Cache", definition: "Stored work." }],
				takeaways: ["Reuse work."],
			},
			diagram: {
				type: "flowchart",
				title: "Cache flow",
				concept: "Caching",
				code: "flowchart TD\n  A --> B",
				explanation: "A goes to B.",
			},
			code: {
				examples: [
					{
						title: "Memo",
						language: "ts",
						code: "const memo = new Map();",
						explanation: "Look values up first.",
						expectedOutput: "cached",
					},
				],
			},
		},
		errors: [],
	};

	test("appends a recap, diagram, and code examples", () => {
		const base = renderChapter(chapter, meta);
		const output = renderChapter(chapter, meta, aids);

		expect(output.startsWith(base)).toBe(true);
		expect(output).toContain("## Study aids");
		expect(output).toContain("### Recap");
		expect(output).toContain("A plain recap.");
		expect(output).toContain("**Cache** — Stored work.");
		expect(output).toContain("**Takeaways**");
		expect(output).toContain("- Reuse work.");
		expect(output).toContain("### Diagram: Cache flow");
		expect(output).toContain("Caching");
		expect(output).toContain("```mermaid\nflowchart TD\n  A --> B\n```");
		expect(output).toContain("A goes to B.");
		expect(output).toContain("### Code examples");
		expect(output).toContain("#### Memo");
		expect(output).toContain("```ts\nconst memo = new Map();\n```");
		expect(output).toContain("Look values up first.");
		expect(output).toContain("**Expected output**");
		expect(output).toContain("```text\ncached\n```");
	});

	test("leaves the chapter untouched when no artifact parses", () => {
		const base = renderChapter(chapter, meta);
		const output = renderChapter(chapter, meta, {
			artifacts: { diagram: { type: "flowchart" } },
			errors: [],
		});

		expect(output).toBe(base);
	});

	test("omits the code section when the agent found no examples", () => {
		const output = renderChapter(chapter, meta, {
			artifacts: {
				...aids.artifacts,
				code: { examples: [] },
			},
			errors: [],
		});

		expect(output).toContain("### Recap");
		expect(output).not.toContain("### Code examples");
	});

	test("skips an optional expected output when absent", () => {
		const output = renderChapter(chapter, meta, {
			artifacts: {
				code: {
					examples: [
						{
							title: "Memo",
							language: "ts",
							code: "const memo = new Map();",
							explanation: "Look values up first.",
						},
					],
				},
			},
			errors: [],
		});

		expect(output).toContain("### Code examples");
		expect(output).not.toContain("**Expected output**");
	});
});
