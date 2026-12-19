import { type ChapterInput, ChapterInputSchema } from "../schemas/common";
import type { PageText } from "../section";
import { DEFAULT_MAX_CHARS } from "../section";

export const TRUNCATION_MARKER = "\n\n[... truncated ...]";

const CONCEPT_PATTERN = /^#{1,6}\s+(.+)$|\*\*([^*\n]{2,40})\*\*/gm;
const CONCEPT_LIMIT = 12;

export interface ChapterContext {
	bookTitle: string;
	chapterTitle: string;
	pages: PageText[];
	text: string;
	concepts: string[];
}

export interface ChapterContextInput {
	bookTitle: string;
	chapterTitle: string;
	pages: PageText[];
	concepts?: string[];
}

function cleanConcept(value: string): string {
	return value
		.trim()
		.replace(/[.,;:!?]+$/, "")
		.trim();
}

export function extractConcepts(
	markdown: string,
	limit = CONCEPT_LIMIT,
): string[] {
	const seen = new Set<string>();
	const concepts: string[] = [];

	for (const match of markdown.matchAll(CONCEPT_PATTERN)) {
		const concept = cleanConcept(match[1] ?? match[2] ?? "");
		const key = concept.toLowerCase();

		if (concept.length === 0 || seen.has(key)) continue;

		seen.add(key);
		concepts.push(concept);

		if (concepts.length >= limit) break;
	}

	return concepts;
}

export function createChapterContext(
	input: ChapterContextInput,
): ChapterContext {
	const bookTitle = input.bookTitle.trim();
	const chapterTitle = input.chapterTitle.trim();

	if (input.pages.length === 0) {
		throw new Error(`Chapter "${chapterTitle}" has no pages to summarize`);
	}

	if (bookTitle.length === 0 || chapterTitle.length === 0) {
		throw new Error("A chapter context needs a book title and a chapter title");
	}

	const text = input.pages.map((page) => page.markdown).join("\n\n");
	const concepts = input.concepts
		?.map((concept) => concept.trim())
		.filter((concept) => concept.length > 0);

	return {
		bookTitle,
		chapterTitle,
		pages: input.pages,
		text,
		concepts: concepts ?? extractConcepts(text),
	};
}

export function contextForAgent(
	context: ChapterContext,
	maxChars = DEFAULT_MAX_CHARS,
): ChapterInput {
	const budget = Math.max(1, maxChars - TRUNCATION_MARKER.length);
	const parts: string[] = [];
	let size = 0;
	let truncated = false;

	for (const page of context.pages) {
		const addition =
			parts.length === 0 ? page.markdown : `\n\n${page.markdown}`;

		if (size + addition.length > budget) {
			if (parts.length === 0) parts.push(page.markdown.slice(0, budget));
			truncated = true;
			break;
		}

		parts.push(page.markdown);
		size += addition.length;
	}

	return ChapterInputSchema.parse({
		bookTitle: context.bookTitle,
		chapterTitle: context.chapterTitle,
		text: truncated
			? `${parts.join("\n\n")}${TRUNCATION_MARKER}`
			: context.text,
		concepts: context.concepts,
		truncated,
	});
}
