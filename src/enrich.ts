import type { AgentDefinition } from "./agents";
import { readCachedJson, sectionKey, writeCachedJson } from "./cache";
import type { Chat } from "./llm";
import type { SectionNode } from "./outline";
import type { ParsedDocument } from "./pdf";
import { createChapterContext } from "./runtime/context";
import { runChapterAgents } from "./runtime/graph";
import type { AgentRunError } from "./runtime/state";
import type { PageText } from "./section";

export interface ChapterAids {
	artifacts: Record<string, unknown>;
	errors: AgentRunError[];
}

export interface StudyAidsInput {
	bookTitle: string;
	chapterTitle: string;
	path: string[];
	pages: PageText[];
	chat: Chat;
	model: string;
	cacheDir: string;
	maxChars: number;
	agents: readonly AgentDefinition<unknown>[];
}

export interface StudyAidsResult {
	aids: ChapterAids;
	cached: boolean;
}

export function aidsCacheKey(input: {
	path: string[];
	text: string;
	model: string;
	maxChars: number;
	agents: readonly string[];
}): string {
	const payload = [
		String(input.maxChars),
		input.agents.join(","),
		input.text,
	].join("\n");

	return sectionKey(input.path, payload, input.model);
}

export function chapterPages(
	doc: ParsedDocument,
	node: SectionNode,
): PageText[] {
	return doc.pages
		.filter(
			(page) => page.pageNum >= node.startPage && page.pageNum <= node.endPage,
		)
		.map((page) => ({ pageNum: page.pageNum, markdown: page.markdown }));
}

function isAgentRunError(value: unknown): value is AgentRunError {
	if (typeof value !== "object" || value === null) return false;

	const entry = value as Record<string, unknown>;
	return typeof entry.agent === "string" && typeof entry.message === "string";
}

function parseAids(value: unknown): ChapterAids | null {
	if (typeof value !== "object" || value === null) return null;

	const entry = value as Record<string, unknown>;
	const artifacts = entry.artifacts;

	if (
		typeof artifacts !== "object" ||
		artifacts === null ||
		Array.isArray(artifacts) ||
		!Array.isArray(entry.errors)
	) {
		return null;
	}

	return {
		artifacts: artifacts as Record<string, unknown>,
		errors: entry.errors.filter(isAgentRunError),
	};
}

export async function studyAids(
	input: StudyAidsInput,
): Promise<StudyAidsResult> {
	const context = createChapterContext({
		bookTitle: input.bookTitle,
		chapterTitle: input.chapterTitle,
		pages: input.pages,
	});
	const key = aidsCacheKey({
		path: input.path,
		text: context.text,
		model: input.model,
		maxChars: input.maxChars,
		agents: input.agents.map((agent) => agent.name),
	});
	const cached = parseAids(await readCachedJson(input.cacheDir, key));

	if (cached) return { aids: cached, cached: true };

	const result = await runChapterAgents(context, {
		chat: input.chat,
		agents: input.agents,
		maxChars: input.maxChars,
	});
	const aids: ChapterAids = {
		artifacts: result.artifacts,
		errors: result.errors,
	};

	if (aids.errors.length === 0) {
		await writeCachedJson(input.cacheDir, key, aids);
	}

	return { aids, cached: false };
}
