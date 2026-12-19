import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Chat } from "./llm";
import {
	type SectionSummary,
	type SummarizeSectionInput,
	summarizeSection,
} from "./summarize";

export function hashBytes(bytes: Uint8Array): string {
	return new Bun.CryptoHasher("sha256").update(bytes).digest("hex");
}

export function sectionKey(
	path: string[],
	content: string,
	model: string,
): string {
	return hashBytes(
		new TextEncoder().encode(`${JSON.stringify({ path, model })}\n${content}`),
	);
}

function isNonEmptyString(value: unknown): value is string {
	return typeof value === "string" && value.trim().length > 0;
}

function isStringArray(value: unknown): value is string[] {
	return (
		Array.isArray(value) && value.every((item) => typeof item === "string")
	);
}

function parseCachedSummary(value: unknown): SectionSummary | null {
	if (typeof value !== "object" || value === null) return null;

	const entry = value as Record<string, unknown>;

	if (
		!isNonEmptyString(entry.name) ||
		!isNonEmptyString(entry.description) ||
		!isNonEmptyString(entry.summary) ||
		!isStringArray(entry.keyDetails) ||
		!isStringArray(entry.bullets) ||
		!isStringArray(entry.takeaways)
	) {
		return null;
	}

	return {
		name: entry.name,
		description: entry.description,
		summary: entry.summary,
		keyDetails: entry.keyDetails,
		bullets: entry.bullets,
		takeaways: entry.takeaways,
	};
}

function isNotFound(error: unknown): boolean {
	return (
		typeof error === "object" &&
		error !== null &&
		"code" in error &&
		(error as { code?: unknown }).code === "ENOENT"
	);
}

export async function readCachedJson(
	dir: string,
	key: string,
): Promise<unknown | null> {
	const file = join(dir, `${key}.json`);
	let raw: string;

	try {
		raw = await readFile(file, "utf8");
	} catch (error) {
		if (isNotFound(error)) return null;

		const message = error instanceof Error ? error.message : String(error);
		throw new Error(`Cannot read cache entry ${file}: ${message}`, {
			cause: error,
		});
	}

	try {
		return JSON.parse(raw);
	} catch {
		return null;
	}
}

export async function writeCachedJson(
	dir: string,
	key: string,
	value: unknown,
): Promise<void> {
	await mkdir(dir, { recursive: true });
	await writeFile(
		join(dir, `${key}.json`),
		JSON.stringify(value, null, 2),
		"utf8",
	);
}

export async function readCachedSummary(
	dir: string,
	key: string,
): Promise<SectionSummary | null> {
	return parseCachedSummary(await readCachedJson(dir, key));
}

export async function writeCachedSummary(
	dir: string,
	key: string,
	summary: SectionSummary,
): Promise<void> {
	await writeCachedJson(dir, key, summary);
}

export interface CachedSectionSummary {
	summary: SectionSummary;
	cached: boolean;
}

export function sectionCacheKey(
	input: SummarizeSectionInput,
	path: string[],
	model: string,
): string {
	const content = input.pages.map((page) => page.markdown).join("\n\n");
	return sectionKey(path, content, model);
}

export async function hasCachedSummary(
	input: SummarizeSectionInput,
	dir: string,
	path: string[],
	model: string,
): Promise<boolean> {
	return (
		(await readCachedSummary(dir, sectionCacheKey(input, path, model))) !== null
	);
}

export async function summarizeSectionCached(
	input: SummarizeSectionInput,
	chat: Chat,
	dir: string,
	path: string[],
	model: string,
	maxChars?: number,
): Promise<CachedSectionSummary> {
	const key = sectionCacheKey(input, path, model);
	const cached = await readCachedSummary(dir, key);

	if (cached) return { summary: cached, cached: true };

	const summary = await summarizeSection(input, chat, maxChars);
	await writeCachedSummary(dir, key, summary);
	return { summary, cached: false };
}
