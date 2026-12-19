import type { RunStats } from "./stats";

export type SectionStatus =
	| "summarized"
	| "cached"
	| "skipped"
	| "failed"
	| "enriched";

export interface SectionEvent {
	index: number;
	total: number;
	path: string[];
	status: SectionStatus;
	calls: number;
	tokens: number | null;
	error?: string;
}

export interface RunFailure {
	path: string[];
	error: string;
}

export interface RunInfo {
	source: string;
	model: string;
	workers: number;
	maxChars: number;
	outDir: string;
	cacheDir: string;
	sections: number;
	cached: number;
	studyAids?: boolean;
}

export function formatRunHeader(info: RunInfo): string {
	const lines = [
		`summarizing ${info.source}`,
		`  model: ${info.model} · workers: ${info.workers} · max chars: ${info.maxChars}`,
		`  sections: ${info.sections} · cached: ${info.cached}`,
		`  out: ${info.outDir} · cache: ${info.cacheDir}`,
	];

	if (info.studyAids) lines.push("  study aids: on");

	return lines.join("\n");
}

export type Style = (text: string) => string;

export interface StatusStyles {
	summarized: Style;
	cached: Style;
	skipped: Style;
	failed: Style;
	enriched?: Style;
}

const plainStyles: StatusStyles = {
	summarized: (text) => text,
	cached: (text) => text,
	skipped: (text) => text,
	failed: (text) => text,
};

export function formatSectionLine(
	event: SectionEvent,
	styles: StatusStyles = plainStyles,
): string {
	const where = event.path.join(" › ");
	const prefix =
		event.status === "skipped" ||
		event.status === "enriched" ||
		event.index === 0
			? ""
			: `[${event.index}/${event.total}] `;

	let detail: string;

	if (event.status === "cached") {
		detail = styles.cached("cached");
	} else if (event.status === "skipped") {
		detail = styles.skipped("skipped");
	} else if (event.status === "failed") {
		detail = styles.failed(`failed: ${event.error ?? "unknown error"}`);
	} else if (event.status === "enriched") {
		const style = styles.enriched ?? plainStyles.summarized;

		if (event.calls === 0) {
			detail = `${style("study aids")}, cached`;
		} else {
			const callLabel = event.calls === 1 ? "1 call" : `${event.calls} calls`;
			const tokenLabel =
				event.tokens === null ? "n/a tokens" : `${event.tokens} tokens`;
			detail = `${style("study aids")}, ${callLabel}, ${tokenLabel}`;
		}
	} else {
		const callLabel = event.calls === 1 ? "1 call" : `${event.calls} calls`;
		const tokenLabel =
			event.tokens === null ? "n/a tokens" : `${event.tokens} tokens`;
		detail = `${styles.summarized("summarized")}, ${callLabel}, ${tokenLabel}`;
	}

	return `${prefix}${where} — ${detail}`;
}

export function formatRunReport(
	stats: RunStats,
	failures: RunFailure[],
	warnings: RunFailure[] = [],
): string {
	const { sections } = stats;
	const total =
		sections.summarized + sections.cached + sections.skipped + sections.failed;

	const tokenLine =
		stats.unknownUsageCalls > 0
			? `tokens: n/a (${stats.unknownUsageCalls} calls without usage)`
			: `tokens: ${stats.promptTokens} prompt + ${stats.completionTokens} completion = ${stats.totalTokens} total`;

	const lines = [
		`sections: ${total} (${sections.summarized} summarized, ${sections.cached} cached, ${sections.skipped} skipped, ${sections.failed} failed)`,
		`LLM calls: ${stats.calls}`,
		tokenLine,
	];

	if (failures.length > 0) {
		lines.push("failed sections:");
		for (const failure of failures) {
			lines.push(`  - ${failure.path.join(" › ")} — ${failure.error}`);
		}
	}

	if (warnings.length > 0) {
		lines.push("study aid warnings:");
		for (const warning of warnings) {
			lines.push(`  - ${warning.path.join(" › ")} — ${warning.error}`);
		}
	}

	return lines.join("\n");
}
