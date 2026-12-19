import { describe, expect, test } from "bun:test";
import {
	contextForAgent,
	createChapterContext,
	extractConcepts,
	TRUNCATION_MARKER,
} from "../src/runtime/context";
import type { PageText } from "../src/section";

function page(pageNum: number, markdown: string): PageText {
	return { pageNum, markdown };
}

describe("extractConcepts", () => {
	test("collects headings and bold terms in document order", () => {
		const markdown = [
			"# Caching",
			"Caching avoids **repeated work**.",
			"## Cache keys",
			"Use **repeated work** only once.",
		].join("\n");

		expect(extractConcepts(markdown)).toEqual([
			"Caching",
			"repeated work",
			"Cache keys",
		]);
	});

	test("caps the list and ignores stray punctuation", () => {
		const markdown = Array.from(
			{ length: 20 },
			(_, index) => `## Topic ${index}:`,
		).join("\n");

		const concepts = extractConcepts(markdown);

		expect(concepts).toHaveLength(12);
		expect(concepts[0]).toBe("Topic 0");
	});
});

describe("createChapterContext", () => {
	test("joins page markdown and extracts concepts once", () => {
		const context = createChapterContext({
			bookTitle: "book.pdf",
			chapterTitle: "Chapter One",
			pages: [page(1, "# Intro\nFirst."), page(2, "**Second** page.")],
		});

		expect(context.text).toBe("# Intro\nFirst.\n\n**Second** page.");
		expect(context.concepts).toEqual(["Intro", "Second"]);
		expect(context.pages).toHaveLength(2);
	});

	test("keeps caller-provided concepts", () => {
		const context = createChapterContext({
			bookTitle: "book.pdf",
			chapterTitle: "Chapter One",
			pages: [page(1, "# Heading")],
			concepts: ["Caller concept"],
		});

		expect(context.concepts).toEqual(["Caller concept"]);
	});

	test("refuses a chapter with no pages", () => {
		expect(() =>
			createChapterContext({
				bookTitle: "book.pdf",
				chapterTitle: "Empty",
				pages: [],
			}),
		).toThrow(/no pages/);
	});
});

describe("contextForAgent", () => {
	const context = createChapterContext({
		bookTitle: "book.pdf",
		chapterTitle: "Chapter One",
		pages: [page(1, `# Intro\n${"a".repeat(600)}`), page(2, "b".repeat(600))],
	});

	test("returns the whole chapter when it fits", () => {
		const input = contextForAgent(context, 2_000);

		expect(input.text).toBe(context.text);
		expect(input.truncated).toBe(false);
		expect(input.concepts).toEqual(context.concepts);
		expect(input.bookTitle).toBe("book.pdf");
	});

	test("stops on a page boundary within the budget", () => {
		const input = contextForAgent(context, 700);

		expect(input.truncated).toBe(true);
		expect(input.text.endsWith(TRUNCATION_MARKER)).toBe(true);
		expect(input.text.length).toBeLessThanOrEqual(700);
		expect(input.text).not.toContain("bbbb");
		expect(input.concepts).toEqual(context.concepts);
	});

	test("slices a single oversized page", () => {
		const single = createChapterContext({
			bookTitle: "book.pdf",
			chapterTitle: "Long",
			pages: [page(1, "x".repeat(5_000))],
		});

		const input = contextForAgent(single, 200);

		expect(input.truncated).toBe(true);
		expect(input.text.length).toBeLessThanOrEqual(200);
		expect(input.text.endsWith(TRUNCATION_MARKER)).toBe(true);
	});

	test("validates the agent input it returns", () => {
		const input = contextForAgent(context, 2_000);

		expect(input).toMatchObject({
			bookTitle: "book.pdf",
			chapterTitle: "Chapter One",
			truncated: false,
		});
	});
});
