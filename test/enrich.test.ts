import { describe, expect, test } from "bun:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { type AgentDefinition, defineAgent } from "../src/agents/agent";
import { aidsCacheKey, chapterPages, studyAids } from "../src/enrich";
import type { Chat, ChatMessage } from "../src/llm";
import type { SectionNode } from "../src/outline";
import type { ParsedDocument } from "../src/pdf";
import type { PageText } from "../src/section";

const pages: PageText[] = [
	{ pageNum: 2, markdown: "Alpha page." },
	{ pageNum: 3, markdown: "Beta page." },
];

function probeAgent(name = "probe"): AgentDefinition<{ echo: string }> {
	return defineAgent({
		name,
		output: z.object({ echo: z.string().min(1) }),
		buildMessages: (input) => [
			{ role: "system", content: `PROBE ${name}` },
			{
				role: "user",
				content: `${input.bookTitle}|${input.chapterTitle}|${input.text}`,
			},
		],
	});
}

function brokenAgent(): AgentDefinition<{ ok: true }> {
	return defineAgent({
		name: "broken",
		output: z.object({ ok: z.literal(true) }),
		buildMessages: () => [
			{ role: "system", content: "BROKEN" },
			{ role: "user", content: "hi" },
		],
	});
}

function replyFor(messages: ChatMessage[]): string {
	return messages[0]?.content === "BROKEN" ? '{"ok":false}' : '{"echo":"ok"}';
}

async function cacheDir(): Promise<string> {
	return mkdtemp(join(tmpdir(), "note-summarizer-aids-"));
}

function input(overrides: Partial<Parameters<typeof studyAids>[0]> = {}) {
	return {
		bookTitle: "book.pdf",
		chapterTitle: "Chapter One",
		path: ["Chapter One"],
		pages,
		chat: (async (messages: ChatMessage[]) => ({
			content: replyFor(messages),
		})) as Chat,
		model: "cheap",
		cacheDir: "",
		maxChars: 24_000,
		agents: [probeAgent()],
		...overrides,
	};
}

describe("chapterPages", () => {
	test("takes every page inside the chapter range", () => {
		const doc = {
			pages: [
				{ pageNum: 1, markdown: "Cover." },
				{ pageNum: 2, markdown: "Intro." },
				{ pageNum: 3, markdown: "Section A." },
				{ pageNum: 4, markdown: "Section B." },
				{ pageNum: 5, markdown: "Index." },
			],
		} as ParsedDocument;
		const node: SectionNode = {
			title: "Chapter One",
			level: 1,
			startPage: 2,
			endPage: 4,
			bodyPages: [2],
			children: [],
		};

		expect(chapterPages(doc, node)).toEqual([
			{ pageNum: 2, markdown: "Intro." },
			{ pageNum: 3, markdown: "Section A." },
			{ pageNum: 4, markdown: "Section B." },
		]);
	});
});

describe("aidsCacheKey", () => {
	const base = {
		path: ["Chapter One"],
		text: "Body.",
		model: "cheap",
		maxChars: 24_000,
		agents: ["summary", "diagram", "code"],
	};

	test("changes with text, path, model, budget, and agents", () => {
		const key = aidsCacheKey(base);

		expect(aidsCacheKey(base)).toBe(key);
		expect(aidsCacheKey({ ...base, text: "Other." })).not.toBe(key);
		expect(aidsCacheKey({ ...base, path: ["Chapter Two"] })).not.toBe(key);
		expect(aidsCacheKey({ ...base, model: "other" })).not.toBe(key);
		expect(aidsCacheKey({ ...base, maxChars: 100 })).not.toBe(key);
		expect(aidsCacheKey({ ...base, agents: ["summary"] })).not.toBe(key);
	});
});

describe("studyAids", () => {
	test("runs the agents on the whole chapter and caches the result", async () => {
		const dir = await cacheDir();
		const seen: string[] = [];
		const chat: Chat = async (messages) => {
			seen.push(messages[1]?.content ?? "");
			return { content: replyFor(messages) };
		};

		const first = await studyAids({ ...input(), cacheDir: dir, chat });
		const second = await studyAids({ ...input(), cacheDir: dir, chat });

		expect(first.cached).toBe(false);
		expect(first.aids.artifacts.probe).toEqual({ echo: "ok" });
		expect(first.aids.errors).toEqual([]);
		expect(seen[0]).toContain("Alpha page.\n\nBeta page.");
		expect(second.cached).toBe(true);
		expect(second.aids).toEqual(first.aids);
	});

	test("regenerates when the budget or the agent set changes", async () => {
		const dir = await cacheDir();
		let calls = 0;
		const chat: Chat = async (messages) => {
			calls++;
			return { content: replyFor(messages) };
		};

		await studyAids({ ...input(), cacheDir: dir, chat });
		const budget = await studyAids({
			...input(),
			cacheDir: dir,
			chat,
			maxChars: 1_000,
		});
		const agents = await studyAids({
			...input(),
			cacheDir: dir,
			chat,
			agents: [probeAgent(), probeAgent("probe2")],
		});

		expect(budget.cached).toBe(false);
		expect(agents.cached).toBe(false);
		expect(calls).toBe(4);
	});

	test("ignores a corrupt cache entry", async () => {
		const dir = await cacheDir();
		const key = aidsCacheKey({
			path: ["Chapter One"],
			text: "Alpha page.\n\nBeta page.",
			model: "cheap",
			maxChars: 24_000,
			agents: ["probe"],
		});
		await Bun.write(join(dir, `${key}.json`), "{not json");

		let calls = 0;
		const chat: Chat = async (messages) => {
			calls++;
			return { content: replyFor(messages) };
		};

		const result = await studyAids({ ...input(), cacheDir: dir, chat });

		expect(result.cached).toBe(false);
		expect(calls).toBe(1);
	});

	test("keeps agent errors out of the cache so they retry", async () => {
		const dir = await cacheDir();
		let calls = 0;
		const chat: Chat = async (messages) => {
			calls++;
			return { content: replyFor(messages) };
		};

		const first = await studyAids({
			...input(),
			cacheDir: dir,
			chat,
			agents: [brokenAgent()],
		});
		const second = await studyAids({
			...input(),
			cacheDir: dir,
			chat,
			agents: [brokenAgent()],
		});

		expect(first.aids.errors).toHaveLength(1);
		expect(first.aids.errors[0].agent).toBe("broken");
		expect(first.cached).toBe(false);
		expect(second.cached).toBe(false);
		expect(calls).toBe(4);
	});
});
