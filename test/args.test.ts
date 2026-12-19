import { describe, expect, test } from "bun:test";
import { createProgram, parseArgs } from "../src/args";

describe("parseArgs", () => {
	test("maps flags to options", () => {
		expect(
			parseArgs([
				"book.pdf",
				"--out",
				"dest",
				"--cache-dir",
				"cache",
				"--workers",
				"2",
				"--max-chars",
				"1000",
				"--enrich",
			]),
		).toEqual({
			pdfPath: "book.pdf",
			outDir: "dest",
			cacheDir: "cache",
			workers: 2,
			maxChars: 1000,
			enrich: true,
		});
	});

	test("defaults the output folder and limits", () => {
		expect(parseArgs(["shelf/book.pdf"])).toEqual({
			pdfPath: "shelf/book.pdf",
			outDir: "out/book",
			cacheDir: ".cache",
			workers: 4,
			maxChars: 24_000,
			enrich: false,
		});
	});

	test("help lists every option", () => {
		const help = createProgram().helpInformation();

		for (const flag of [
			"--out",
			"--cache-dir",
			"--workers",
			"--max-chars",
			"--enrich",
		]) {
			expect(help).toContain(flag);
		}
	});

	test("rejects a bad worker count and unknown flags", () => {
		expect(() => parseArgs(["book.pdf", "--workers", "0"])).toThrow(
			/positive integer/,
		);
		expect(() => parseArgs(["book.pdf", "--nope"])).toThrow(/unknown option/);
	});
});
