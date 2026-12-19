import { describe, expect, test } from "bun:test";
import { mkdtemp, readdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { hashBytes } from "../src/cache";
import type { Chat } from "../src/llm";
import { summarizePdf } from "../src/pipeline";
import type { RunInfo, SectionEvent } from "../src/progress";
import { makePdf } from "./helpers/pdf-fixture";

const book = makePdf({
	pages: [
		{ heading: "Front Matter", body: "Copyright and dedication." },
		{ heading: "Chapter One", body: "The first chapter explains the basics." },
		{ heading: "Section A", body: "A deep dive into alpha." },
		{ heading: "Section B", body: "A deep dive into beta." },
		{ heading: "Bibliography", body: "References and sources." },
	],
	outline: [
		{ title: "Front Matter", level: 1, page: 0 },
		{ title: "Chapter One", level: 1, page: 1 },
		{ title: "Section A", level: 2, page: 2 },
		{ title: "Section B", level: 2, page: 3 },
		{ title: "Bibliography", level: 1, page: 4 },
	],
});

const response = JSON.stringify({
	name: "Chapter One",
	description: "Basics.",
	key_details: ["K"],
	summary: "Prose.",
	bullets: ["B"],
	takeaways: ["T"],
});

async function dirs(): Promise<{ outDir: string; cacheDir: string }> {
	return {
		outDir: await mkdtemp(join(tmpdir(), "note-summarizer-out-")),
		cacheDir: await mkdtemp(join(tmpdir(), "note-summarizer-cache-")),
	};
}

describe("summarizePdf", () => {
	test("writes a contents map and one file per real chapter", async () => {
		const { outDir, cacheDir } = await dirs();
		let calls = 0;
		const chat: Chat = async () => {
			calls++;
			return { content: response };
		};
		const events: SectionEvent[] = [];

		const result = await summarizePdf({
			bytes: book,
			source: "book.pdf",
			outDir,
			cacheDir,
			model: "cheap",
			chat,
			workers: 1,
			onProgress: (event) => events.push(event),
		});

		expect(result.files.map((file) => file.split("/").pop())).toEqual([
			"00-contents.md",
			"01-chapter-one.md",
		]);
		expect(result.sections).toBe(3);
		expect(calls).toBe(3);
		expect(result.stats).toEqual({
			sections: { summarized: 3, cached: 0, skipped: 2, failed: 0 },
			calls: 3,
			promptTokens: 0,
			completionTokens: 0,
			totalTokens: 0,
			unknownUsageCalls: 3,
		});
		expect(events).toHaveLength(5);
		expect(
			events
				.filter((event) => event.status === "skipped")
				.map((event) => event.path),
		).toEqual([["Front Matter"], ["Bibliography"]]);
		expect(events.every((event) => event.total === 3)).toBe(true);
		expect(
			events.find(
				(event) => event.status === "summarized" && event.path.length === 1,
			),
		).toMatchObject({
			index: 1,
			status: "summarized",
			calls: 1,
			tokens: null,
			path: ["Chapter One"],
		});

		const contents = await readFile(join(outDir, "00-contents.md"), "utf8");
		expect(contents).toContain("- Chapter One — pp. 2-4");
		expect(contents).not.toContain("Front Matter");
		expect(contents).not.toContain("Bibliography");

		const chapter = await readFile(join(outDir, "01-chapter-one.md"), "utf8");
		expect(chapter).toContain('source: "book.pdf"');
		expect(chapter).toContain('model: "cheap"');
		expect(chapter).toContain("pages: 2-4");
		expect(chapter).toContain("## Section A (p. 3)");
		expect(chapter).toContain("## Section B (p. 4)");
	});

	test("reuses the cache on a second run", async () => {
		const { outDir, cacheDir } = await dirs();
		let calls = 0;
		const chat: Chat = async () => {
			calls++;
			return { content: response };
		};
		const options = {
			bytes: book,
			source: "book.pdf",
			outDir,
			cacheDir,
			model: "cheap",
			chat,
		};

		const first = await summarizePdf(options);
		const second = await summarizePdf(options);

		expect(first.stats.sections.summarized).toBe(3);
		expect(second.stats.sections.cached).toBe(3);
		expect(second.stats.calls).toBe(0);
		expect(calls).toBe(3);
	});

	test("sums token usage and reports it per section", async () => {
		const { outDir, cacheDir } = await dirs();
		const events: SectionEvent[] = [];
		const chat: Chat = async () => ({
			content: response,
			usage: { prompt: 100, completion: 20, total: 120 },
		});

		const result = await summarizePdf({
			bytes: book,
			source: "book.pdf",
			outDir,
			cacheDir,
			model: "cheap",
			chat,
			workers: 1,
			onProgress: (event) => events.push(event),
		});

		expect(result.stats.totalTokens).toBe(360);
		expect(result.stats.promptTokens).toBe(300);
		expect(result.stats.completionTokens).toBe(60);
		expect(result.stats.unknownUsageCalls).toBe(0);
		expect(events.find((event) => event.status === "summarized")?.tokens).toBe(
			120,
		);
	});

	test("renders in outline order when sections finish out of order", async () => {
		const { outDir, cacheDir } = await dirs();
		let active = 0;
		let peak = 0;

		const chat: Chat = async (messages) => {
			const user =
				messages.find((message) => message.role === "user")?.content ?? "";
			const section = /Section: (.+)/.exec(user)?.[1] ?? "";
			const delay =
				section === "Section A" ? 30 : section === "Section B" ? 5 : 1;

			active++;
			peak = Math.max(peak, active);
			await Bun.sleep(delay);
			active--;

			return { content: response };
		};

		const result = await summarizePdf({
			bytes: book,
			source: "book.pdf",
			outDir,
			cacheDir,
			model: "cheap",
			chat,
			workers: 2,
		});

		expect(peak).toBeLessThanOrEqual(2);
		expect(result.failures).toEqual([]);

		const chapter = await readFile(join(outDir, "01-chapter-one.md"), "utf8");
		expect(chapter.indexOf("## Section A")).toBeLessThan(
			chapter.indexOf("## Section B"),
		);
	});

	test("isolates a failing section and reports it", async () => {
		const { outDir, cacheDir } = await dirs();
		const chat: Chat = async (messages) => {
			const user =
				messages.find((message) => message.role === "user")?.content ?? "";

			if (/Section: Section B/.test(user)) throw new Error("boom");

			return { content: response };
		};

		const result = await summarizePdf({
			bytes: book,
			source: "book.pdf",
			outDir,
			cacheDir,
			model: "cheap",
			chat,
			workers: 2,
		});

		expect(result.stats.sections.failed).toBe(1);
		expect(result.stats.sections.summarized).toBe(2);
		expect(result.failures).toEqual([
			{ path: ["Chapter One", "Section B"], error: "boom" },
		]);

		const chapter = await readFile(join(outDir, "01-chapter-one.md"), "utf8");
		expect(chapter).toContain("## Section A (p. 3)");
		expect(chapter).toContain("## Section B (p. 4)");
	});

	test("aborts without writing files and keeps finished sections cached", async () => {
		const { outDir, cacheDir } = await dirs();
		const controller = new AbortController();
		let calls = 0;
		const chat: Chat = async () => {
			calls++;
			if (calls === 1) controller.abort();
			return { content: response };
		};

		const result = await summarizePdf({
			bytes: book,
			source: "book.pdf",
			outDir,
			cacheDir,
			model: "cheap",
			chat,
			workers: 1,
			signal: controller.signal,
		});

		expect(result.aborted).toBe(true);
		expect(result.files).toEqual([]);
		expect(result.failures).toEqual([]);
		expect(result.stats.sections.summarized).toBe(1);

		const fresh: Chat = async () => ({ content: response });
		const rerun = await summarizePdf({
			bytes: book,
			source: "book.pdf",
			outDir,
			cacheDir,
			model: "cheap",
			chat: fresh,
			workers: 1,
		});

		expect(rerun.aborted).toBe(false);
		expect(rerun.stats.sections.cached).toBe(1);
		expect(rerun.stats.sections.summarized).toBe(2);
	});

	test("reports the cache count actually found at start", async () => {
		const { outDir, cacheDir } = await dirs();
		const chat: Chat = async () => ({ content: response });
		const infos: RunInfo[] = [];
		const options = {
			bytes: book,
			source: "book.pdf",
			outDir,
			cacheDir,
			model: "cheap",
			chat,
			workers: 2,
			maxChars: 5000,
			onStart: (info: RunInfo) => infos.push(info),
		};

		await summarizePdf(options);
		await summarizePdf(options);

		expect(infos[0]).toEqual({
			source: "book.pdf",
			model: "cheap",
			workers: 2,
			maxChars: 5000,
			outDir,
			cacheDir,
			sections: 3,
			cached: 0,
		});
		expect(infos[1]).toMatchObject({ sections: 3, cached: 3 });
	});

	test("re-summarizes when the model changes", async () => {
		const { outDir, cacheDir } = await dirs();
		let calls = 0;
		const chat: Chat = async () => {
			calls++;
			return { content: response };
		};

		await summarizePdf({
			bytes: book,
			source: "book.pdf",
			outDir,
			cacheDir,
			model: "model-a",
			chat,
			workers: 1,
		});
		expect(calls).toBe(3);

		const rerun = await summarizePdf({
			bytes: book,
			source: "book.pdf",
			outDir,
			cacheDir,
			model: "model-b",
			chat,
			workers: 1,
		});

		expect(calls).toBe(6);
		expect(rerun.stats.sections.cached).toBe(0);
		expect(rerun.stats.sections.summarized).toBe(3);
	});

	test("re-summarizes a corrupt cache entry instead of crashing", async () => {
		const { outDir, cacheDir } = await dirs();
		const chat: Chat = async () => ({ content: response });

		await summarizePdf({
			bytes: book,
			source: "book.pdf",
			outDir,
			cacheDir,
			model: "cheap",
			chat,
			workers: 1,
		});

		const cacheRoot = join(cacheDir, hashBytes(book));
		const entries = await readdir(cacheRoot);
		expect(entries).toHaveLength(3);
		await Bun.write(
			join(cacheRoot, entries[0]),
			JSON.stringify({ name: "Broken", summary: "x" }),
		);

		const rerun = await summarizePdf({
			bytes: book,
			source: "book.pdf",
			outDir,
			cacheDir,
			model: "cheap",
			chat,
			workers: 1,
		});

		expect(rerun.stats.sections.cached).toBe(2);
		expect(rerun.stats.sections.summarized).toBe(1);
		expect(rerun.files).toHaveLength(2);
	});
});

const recap = JSON.stringify({
	overview: "A plain recap.",
	concepts: [{ term: "Basics", definition: "First ideas." }],
	takeaways: ["Remember the basics."],
});

const diagram = JSON.stringify({
	type: "flowchart",
	title: "Basics flow",
	concept: "Basics",
	code: "flowchart TD\n  A --> B",
	explanation: "A goes to B.",
});

const examples = JSON.stringify({
	examples: [
		{
			title: "Alpha",
			language: "ts",
			code: "const alpha = 1;",
			explanation: "Set alpha.",
			expectedOutput: "1",
		},
	],
});

function routedChat(overrides: {
	onCode?: () => never;
	onDiagram?: () => never;
	calls?: { count: number };
}): Chat {
	return async (messages) => {
		if (overrides.calls) overrides.calls.count++;

		const system = messages[0]?.content ?? "";

		if (system.startsWith("You write study notes"))
			return { content: response };
		if (system.includes("Mermaid")) {
			if (overrides.onDiagram) overrides.onDiagram();
			return { content: diagram };
		}
		if (system.includes("code examples")) {
			if (overrides.onCode) overrides.onCode();
			return { content: examples };
		}
		if (system.includes("Simple English")) return { content: recap };

		return { content: response };
	};
}

describe("summarizePdf study aids", () => {
	test("appends study aids and counts their calls", async () => {
		const { outDir, cacheDir } = await dirs();
		const calls = { count: 0 };
		const events: SectionEvent[] = [];

		const result = await summarizePdf({
			bytes: book,
			source: "book.pdf",
			outDir,
			cacheDir,
			model: "cheap",
			chat: routedChat({ calls }),
			workers: 1,
			enrich: true,
			onProgress: (event) => events.push(event),
		});

		expect(result.failures).toEqual([]);
		expect(result.warnings).toEqual([]);
		expect(calls.count).toBe(6);
		expect(result.stats.calls).toBe(6);

		const chapter = await readFile(join(outDir, "01-chapter-one.md"), "utf8");
		expect(chapter).toContain("## Study aids");
		expect(chapter).toContain("### Recap");
		expect(chapter).toContain("A plain recap.");
		expect(chapter).toContain("```mermaid\nflowchart TD\n  A --> B\n```");
		expect(chapter).toContain("### Code examples");
		expect(chapter).toContain("```ts\nconst alpha = 1;\n```");

		expect(events.find((event) => event.status === "enriched")).toMatchObject({
			path: ["Chapter One"],
			calls: 3,
			tokens: null,
		});
	});

	test("reuses cached study aids on the next run", async () => {
		const { outDir, cacheDir } = await dirs();
		const calls = { count: 0 };
		const options = {
			bytes: book,
			source: "book.pdf",
			outDir,
			cacheDir,
			model: "cheap",
			chat: routedChat({ calls }),
			workers: 1,
			enrich: true,
		};

		await summarizePdf(options);
		const second = await summarizePdf(options);

		expect(calls.count).toBe(6);
		expect(second.stats.calls).toBe(0);
		expect(second.stats.sections.cached).toBe(3);
	});

	test("regenerates study aids when the character budget changes", async () => {
		const { outDir, cacheDir } = await dirs();
		const calls = { count: 0 };
		const base = {
			bytes: book,
			source: "book.pdf",
			outDir,
			cacheDir,
			model: "cheap",
			chat: routedChat({ calls }),
			workers: 1,
			enrich: true,
		};

		await summarizePdf(base);
		await summarizePdf({ ...base, maxChars: 500 });

		expect(calls.count).toBe(9);
	});

	test("warns about a failing agent without failing the run", async () => {
		const { outDir, cacheDir } = await dirs();
		const result = await summarizePdf({
			bytes: book,
			source: "book.pdf",
			outDir,
			cacheDir,
			model: "cheap",
			chat: routedChat({
				onCode: () => {
					throw new Error("code broke");
				},
			}),
			workers: 1,
			enrich: true,
		});

		expect(result.failures).toEqual([]);
		expect(result.warnings).toEqual([
			{ path: ["Chapter One", "study aids", "code"], error: "code broke" },
		]);

		const chapter = await readFile(join(outDir, "01-chapter-one.md"), "utf8");
		expect(chapter).toContain("### Recap");
		expect(chapter).toContain("### Diagram: Basics flow");
		expect(chapter).not.toContain("### Code examples");
	});

	test("aborts during enrichment without writing files", async () => {
		const { outDir, cacheDir } = await dirs();
		const controller = new AbortController();
		const aborted = new Error("aborted");
		aborted.name = "AbortError";

		const result = await summarizePdf({
			bytes: book,
			source: "book.pdf",
			outDir,
			cacheDir,
			model: "cheap",
			chat: routedChat({
				onDiagram: () => {
					controller.abort();
					throw aborted;
				},
			}),
			workers: 1,
			enrich: true,
			signal: controller.signal,
		});

		expect(result.aborted).toBe(true);
		expect(result.files).toEqual([]);
	});
});
