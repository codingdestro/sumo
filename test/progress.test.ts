import { describe, expect, test } from "bun:test";
import {
	formatRunHeader,
	formatRunReport,
	formatSectionLine,
} from "../src/progress";
import { createRunStats } from "../src/stats";

describe("formatRunHeader", () => {
	test("shows the configuration and the real cache count", () => {
		expect(
			formatRunHeader({
				source: "book.pdf",
				model: "cheap",
				workers: 2,
				maxChars: 1000,
				outDir: "out/book",
				cacheDir: ".cache",
				sections: 12,
				cached: 3,
			}),
		).toBe(
			[
				"summarizing book.pdf",
				"  model: cheap · workers: 2 · max chars: 1000",
				"  sections: 12 · cached: 3",
				"  out: out/book · cache: .cache",
			].join("\n"),
		);
	});

	test("announces study aids when enabled", () => {
		const header = formatRunHeader({
			source: "book.pdf",
			model: "cheap",
			workers: 2,
			maxChars: 1000,
			outDir: "out/book",
			cacheDir: ".cache",
			sections: 12,
			cached: 3,
			studyAids: true,
		});

		expect(header).toContain("study aids: on");
	});
});

describe("formatSectionLine", () => {
	test("shows progress, path, calls, and tokens", () => {
		expect(
			formatSectionLine({
				index: 3,
				total: 12,
				path: ["Chapter One", "Section A"],
				status: "summarized",
				calls: 1,
				tokens: 820,
			}),
		).toBe("[3/12] Chapter One › Section A — summarized, 1 call, 820 tokens");
	});

	test("shows cached and failed states", () => {
		expect(
			formatSectionLine({
				index: 1,
				total: 2,
				path: ["Chapter One"],
				status: "cached",
				calls: 0,
				tokens: 0,
			}),
		).toBe("[1/2] Chapter One — cached");

		expect(
			formatSectionLine({
				index: 2,
				total: 2,
				path: ["Chapter One", "Section B"],
				status: "failed",
				calls: 2,
				tokens: null,
				error: "boom",
			}),
		).toBe("[2/2] Chapter One › Section B — failed: boom");
	});

	test("omits the index for skipped sections and applies styles", () => {
		const styles = {
			summarized: (text: string) => `<green>${text}</green>`,
			cached: (text: string) => `<cyan>${text}</cyan>`,
			skipped: (text: string) => `<dim>${text}</dim>`,
			failed: (text: string) => `<red>${text}</red>`,
		};

		expect(
			formatSectionLine(
				{
					index: 0,
					total: 3,
					path: ["Front Matter"],
					status: "skipped",
					calls: 0,
					tokens: 0,
				},
				styles,
			),
		).toBe("Front Matter — <dim>skipped</dim>");

		expect(
			formatSectionLine(
				{
					index: 2,
					total: 3,
					path: ["Chapter One"],
					status: "cached",
					calls: 0,
					tokens: 0,
				},
				styles,
			),
		).toBe("[2/3] Chapter One — <cyan>cached</cyan>");
	});

	test("shows study aid work without a section counter", () => {
		expect(
			formatSectionLine({
				index: 0,
				total: 0,
				path: ["Chapter One"],
				status: "enriched",
				calls: 3,
				tokens: 900,
			}),
		).toBe("Chapter One — study aids, 3 calls, 900 tokens");

		expect(
			formatSectionLine({
				index: 0,
				total: 0,
				path: ["Chapter One"],
				status: "enriched",
				calls: 0,
				tokens: null,
			}),
		).toBe("Chapter One — study aids, cached");
	});
});

describe("formatRunReport", () => {
	test("summarizes sections, calls, and tokens", () => {
		const stats = createRunStats();
		stats.sections = { summarized: 8, cached: 3, skipped: 2, failed: 1 };
		stats.calls = 12;
		stats.promptTokens = 1000;
		stats.completionTokens = 200;
		stats.totalTokens = 1200;

		expect(formatRunReport(stats, [])).toBe(
			[
				"sections: 14 (8 summarized, 3 cached, 2 skipped, 1 failed)",
				"LLM calls: 12",
				"tokens: 1000 prompt + 200 completion = 1200 total",
			].join("\n"),
		);
	});

	test("reports unknown token usage and failed sections", () => {
		const stats = createRunStats();
		stats.sections.failed = 1;
		stats.calls = 2;
		stats.unknownUsageCalls = 2;

		const report = formatRunReport(stats, [
			{ path: ["Chapter One", "Section B"], error: "boom" },
		]);

		expect(report).toContain("tokens: n/a (2 calls without usage)");
		expect(report).toContain("failed sections:");
		expect(report).toContain("  - Chapter One › Section B — boom");
	});

	test("lists study aid warnings separately from failures", () => {
		const stats = createRunStats();
		const report = formatRunReport(
			stats,
			[],
			[
				{
					path: ["Chapter One", "study aids", "code"],
					error: 'Agent "code" returned invalid output',
				},
			],
		);

		expect(report).toContain("study aid warnings:");
		expect(report).toContain(
			'  - Chapter One › study aids › code — Agent "code" returned invalid output',
		);
		expect(report).not.toContain("failed sections:");
	});
});
