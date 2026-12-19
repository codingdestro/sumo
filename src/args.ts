import { basename, extname, join } from "node:path";
import { Command, InvalidArgumentError } from "commander";
import { VERSION } from "./version";

export interface CliOptions {
	pdfPath: string;
	outDir: string;
	cacheDir: string;
	workers: number;
	maxChars: number;
	enrich: boolean;
}

function positiveInteger(value: string): number {
	const parsed = Number(value);

	if (!Number.isInteger(parsed) || parsed < 1) {
		throw new InvalidArgumentError("must be a positive integer");
	}

	return parsed;
}

export function createProgram(): Command {
	return new Command()
		.name("sumo")
		.description("Summarize a PDF section by section into Markdown")
		.version(VERSION, "-v, --version", "print the version")
		.argument("<pdf>", "path to the PDF")
		.option("--out <dir>", "output directory (default: out/<book>)")
		.option("--cache-dir <dir>", "cache directory", ".cache")
		.option(
			"--workers <n>",
			"sections summarized concurrently",
			positiveInteger,
			4,
		)
		.option(
			"--max-chars <n>",
			"input characters per request",
			positiveInteger,
			24_000,
		)
		.option(
			"--enrich",
			"also write study aids (recap, diagram, code examples) per chapter",
		)
		.exitOverride();
}

export function parseArgs(argv: string[]): CliOptions {
	const program = createProgram();
	program.parse(argv, { from: "user" });

	const pdfPath = program.args[0] as string;
	const options = program.opts<{
		out?: string;
		cacheDir: string;
		workers: number;
		maxChars: number;
		enrich?: boolean;
	}>();

	const book = basename(pdfPath, extname(pdfPath));

	return {
		pdfPath,
		outDir: options.out ?? join("out", book),
		cacheDir: options.cacheDir,
		workers: options.workers,
		maxChars: options.maxChars,
		enrich: options.enrich ?? false,
	};
}
