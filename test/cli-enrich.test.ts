import { describe, expect, test } from "bun:test";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { makePdf } from "./helpers/pdf-fixture";

const root = resolve(import.meta.dir, "..");

const book = makePdf({
	pages: [
		{ heading: "Chapter One", body: "Caching saves repeated work." },
		{ heading: "Section A", body: "A cache stores results." },
	],
	outline: [
		{ title: "Chapter One", level: 1, page: 0 },
		{ title: "Section A", level: 2, page: 1 },
	],
});

const sectionReply = JSON.stringify({
	name: "Chapter One",
	description: "Caching basics.",
	key_details: ["Cache entries save calls."],
	summary: "Prose about caching.",
	bullets: ["Bullet."],
	takeaways: ["Reuse work."],
});

const recapReply = JSON.stringify({
	overview: "A plain recap of caching.",
	concepts: [{ term: "Cache", definition: "Stored work." }],
	takeaways: ["Reuse work."],
});

const diagramReply = JSON.stringify({
	type: "flowchart",
	title: "Cache flow",
	concept: "Caching",
	code: "flowchart TD\n  Request --> Cache",
	explanation: "A request checks the cache.",
});

const codeReply = JSON.stringify({
	examples: [
		{
			title: "Memoize",
			language: "ts",
			code: "const cache = new Map();",
			explanation: "Stores results by key.",
			expectedOutput: "cached value",
		},
	],
});

function replyFor(system: string): string {
	if (system.startsWith("You write study notes")) return sectionReply;
	if (system.includes("Mermaid")) return diagramReply;
	if (system.includes("code examples")) return codeReply;
	if (system.includes("Simple English")) return recapReply;
	return sectionReply;
}

async function startServer() {
	let requests = 0;

	const server = Bun.serve({
		port: 0,
		async fetch(request) {
			requests++;
			const body = (await request.json()) as {
				messages: Array<{ content: string }>;
			};
			const system = body.messages[0]?.content ?? "";

			return Response.json({
				choices: [{ message: { content: replyFor(system) } }],
				usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
			});
		},
	});

	return {
		server,
		requests: () => requests,
		baseUrl: `http://127.0.0.1:${server.port}/v1`,
	};
}

async function runCli(args: string[], baseUrl: string) {
	const proc = Bun.spawn([process.execPath, "src/cli.ts", ...args], {
		cwd: root,
		env: {
			...process.env,
			LLM_BASE_URL: baseUrl,
			LLM_API_KEY: "test",
			LLM_MODEL: "cheap",
			NO_COLOR: "1",
		},
		stdout: "pipe",
		stderr: "pipe",
	});

	const [stdout, stderr, exitCode] = await Promise.all([
		new Response(proc.stdout).text(),
		new Response(proc.stderr).text(),
		proc.exited,
	]);

	return { stdout, stderr, exitCode };
}

async function workdir() {
	const base = await mkdtemp(join(tmpdir(), "note-summarizer-cli-"));
	const pdfPath = join(base, "book.pdf");
	const outDir = join(base, "out");
	const cacheDir = join(base, "cache");
	await Bun.write(pdfPath, book);

	return { base, pdfPath, outDir, cacheDir };
}

describe("sumo CLI study aids", () => {
	test("writes study aids with --enrich and reuses the cache", async () => {
		const { server, requests, baseUrl } = await startServer();

		try {
			const { pdfPath, outDir, cacheDir } = await workdir();
			const args = [
				pdfPath,
				"--out",
				outDir,
				"--cache-dir",
				cacheDir,
				"--workers",
				"1",
				"--enrich",
			];

			const first = await runCli(args, baseUrl);

			expect(first.exitCode).toBe(0);
			expect(requests()).toBe(5);
			expect(first.stdout).toContain("wrote 2 files (2 sections)");
			expect(first.stderr).toContain("study aids: on");
			expect(first.stderr).toContain(
				"Chapter One — study aids, 3 calls, 45 tokens",
			);
			expect(first.stderr).toContain("LLM calls: 5");

			const chapterFile = join(outDir, "01-chapter-one.md");
			const chapter = await readFile(chapterFile, "utf8");

			expect(chapter).toContain("## Study aids");
			expect(chapter).toContain("### Recap");
			expect(chapter).toContain(
				"```mermaid\nflowchart TD\n  Request --> Cache\n```",
			);
			expect(chapter).toContain("### Code examples");
			expect(chapter).toContain("```ts\nconst cache = new Map();\n```");

			const second = await runCli(args, baseUrl);

			expect(second.exitCode).toBe(0);
			expect(requests()).toBe(5);
			expect(await readFile(chapterFile, "utf8")).toBe(chapter);
			expect(second.stderr).toContain("Chapter One — study aids, cached");
		} finally {
			server.stop(true);
		}
	});

	test("keeps the default run free of study aids", async () => {
		const { server, requests, baseUrl } = await startServer();

		try {
			const { pdfPath, outDir, cacheDir } = await workdir();
			const result = await runCli(
				[pdfPath, "--out", outDir, "--cache-dir", cacheDir, "--workers", "1"],
				baseUrl,
			);

			expect(result.exitCode).toBe(0);
			expect(requests()).toBe(2);
			expect(result.stderr).not.toContain("study aids: on");

			const chapter = await readFile(join(outDir, "01-chapter-one.md"), "utf8");
			expect(chapter).not.toContain("## Study aids");
		} finally {
			server.stop(true);
		}
	});
});
