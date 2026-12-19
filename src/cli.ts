import { basename } from "node:path";
import { CommanderError } from "commander";
import pc from "picocolors";
import { type CliOptions, parseArgs } from "./args";
import { loadConfig } from "./config";
import { createChat } from "./llm";
import { summarizePdf } from "./pipeline";
import {
	formatRunHeader,
	formatRunReport,
	formatSectionLine,
	type StatusStyles,
} from "./progress";
import { createSpinner } from "./spinner";

const styles: StatusStyles = {
	summarized: pc.green,
	cached: pc.cyan,
	skipped: pc.dim,
	failed: pc.red,
	enriched: pc.magenta,
};

const log = (line: string) => process.stderr.write(`${line}\n`);

let options: CliOptions;

try {
	options = parseArgs(Bun.argv.slice(2));
} catch (error) {
	if (error instanceof CommanderError) {
		process.exit(error.exitCode === 0 ? 0 : 2);
	}
	throw error;
}

const controller = new AbortController();
let interruptedBy: "SIGINT" | "SIGTERM" | null = null;

function onSignal(signal: "SIGINT" | "SIGTERM"): void {
	if (interruptedBy) process.exit(signal === "SIGTERM" ? 143 : 130);

	interruptedBy = signal;
	log(`${signal} received; aborting in-flight requests…`);
	controller.abort();
}

process.on("SIGINT", () => onSignal("SIGINT"));
process.on("SIGTERM", () => onSignal("SIGTERM"));

const spinner = createSpinner(process.stderr.isTTY === true);
let finished = 0;
let total = 0;

try {
	const config = loadConfig();
	const bytes = new Uint8Array(await Bun.file(options.pdfPath).arrayBuffer());

	const result = await summarizePdf({
		bytes,
		source: basename(options.pdfPath),
		outDir: options.outDir,
		cacheDir: options.cacheDir,
		model: config.model,
		chat: createChat(config, fetch, controller.signal),
		workers: options.workers,
		maxChars: options.maxChars,
		enrich: options.enrich,
		signal: controller.signal,
		onStart: (info) => {
			log(formatRunHeader(info));
			spinner.start("summarizing…");
		},
		onProgress: (event) => {
			if (event.status === "enriched") {
				spinner.clear();
				log(formatSectionLine(event, styles));
				spinner.update("enriching study aids…");
				return;
			}

			if (event.total > 0) total = event.total;
			if (event.status !== "skipped") finished++;

			spinner.clear();
			log(formatSectionLine(event, styles));
			spinner.update(`summarizing · ${finished}/${total} done`);
		},
	});

	spinner.stop();
	log(formatRunReport(result.stats, result.failures, result.warnings));

	if (result.aborted) {
		log(`aborted after ${result.sections} sections; completed work is cached`);
		process.exit(interruptedBy === "SIGTERM" ? 143 : 130);
	}

	console.log(
		`wrote ${result.files.length} files (${result.sections} sections) to ${options.outDir}`,
	);

	if (result.failures.length > 0) process.exitCode = 1;
} catch (error) {
	spinner.stop();
	console.error(error instanceof Error ? error.message : error);
	process.exit(1);
}
