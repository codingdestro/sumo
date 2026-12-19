import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { isAbortError } from "./abort";
import { defaultAgents } from "./agents";
import { hasCachedSummary, hashBytes, summarizeSectionCached } from "./cache";
import { renderContents } from "./contents";
import { type ChapterAids, chapterPages, studyAids } from "./enrich";
import type { Chat } from "./llm";
import { buildSectionTree, type SectionNode } from "./outline";
import { parsePdf } from "./pdf";
import { mapWithConcurrency } from "./pool";
import type { RunFailure, RunInfo, SectionEvent } from "./progress";
import {
	chapterFileName,
	renderChapter,
	type SummarizedSection,
} from "./render";
import { DEFAULT_MAX_CHARS, sectionPages } from "./section";
import { isSkippedTitle } from "./skip";
import { createRunStats, type RunStats, trackUsage } from "./stats";
import type { SectionSummary } from "./summarize";

export interface PipelineOptions {
	bytes: Uint8Array;
	source: string;
	outDir: string;
	cacheDir: string;
	model: string;
	chat: Chat;
	maxChars?: number;
	workers?: number;
	enrich?: boolean;
	signal?: AbortSignal;
	onStart?: (info: RunInfo) => void;
	onProgress?: (event: SectionEvent) => void;
}

export interface PipelineResult {
	files: string[];
	sections: number;
	stats: RunStats;
	failures: RunFailure[];
	warnings: RunFailure[];
	aborted: boolean;
}

interface Task {
	node: SectionNode;
	path: string[];
}

interface TaskOutcome {
	task: Task;
	error?: string;
	aborted?: boolean;
}

export async function summarizePdf(
	options: PipelineOptions,
): Promise<PipelineResult> {
	const doc = await parsePdf(options.bytes);
	const tree = buildSectionTree(doc);
	const cacheDir = join(options.cacheDir, hashBytes(options.bytes));

	const chapters = tree.filter((node) => !isSkippedTitle(node.title));
	const stats = createRunStats();
	stats.sections.skipped = tree.length - chapters.length;

	const tasks: Task[] = [];

	const buildStructure = (
		node: SectionNode,
		path: string[],
	): SummarizedSection => {
		const currentPath = [...path, node.title];
		if (node.bodyPages.length > 0) tasks.push({ node, path: currentPath });

		return {
			node,
			summary: null,
			children: node.children.map((child) =>
				buildStructure(child, currentPath),
			),
		};
	};

	const structures = chapters.map((chapter) => buildStructure(chapter, []));
	const summaries = new Map<SectionNode, SectionSummary>();
	const total = tasks.length;

	const cachePeek = await Promise.all(
		tasks.map((task) =>
			hasCachedSummary(
				{
					bookTitle: options.source,
					section: task.node,
					pages: sectionPages(doc, task.node),
				},
				cacheDir,
				task.path,
				options.model,
			),
		),
	);

	options.onStart?.({
		source: options.source,
		model: options.model,
		workers: options.workers ?? 4,
		maxChars: options.maxChars ?? DEFAULT_MAX_CHARS,
		outDir: options.outDir,
		cacheDir: options.cacheDir,
		sections: total,
		cached: cachePeek.filter(Boolean).length,
		...(options.enrich ? { studyAids: true } : {}),
	});

	for (const node of tree.filter((entry) => isSkippedTitle(entry.title))) {
		options.onProgress?.({
			index: 0,
			total,
			path: [node.title],
			status: "skipped",
			calls: 0,
			tokens: 0,
		});
	}

	const outcomes = await mapWithConcurrency(
		tasks,
		options.workers ?? 4,
		async (task, index): Promise<TaskOutcome> => {
			const pages = sectionPages(doc, task.node);
			const tracked = trackUsage(options.chat, stats);

			try {
				const result = await summarizeSectionCached(
					{
						bookTitle: options.source,
						section: task.node,
						pages,
						signal: options.signal,
					},
					tracked.chat,
					cacheDir,
					task.path,
					options.model,
					options.maxChars,
				);

				summaries.set(task.node, result.summary);
				if (result.cached) stats.sections.cached++;
				else stats.sections.summarized++;

				options.onProgress?.({
					index: index + 1,
					total,
					path: task.path,
					status: result.cached ? "cached" : "summarized",
					calls: tracked.usage.calls,
					tokens: tracked.usage.tokens,
				});

				return { task };
			} catch (error) {
				if (options.signal?.aborted || isAbortError(error)) {
					return { task, aborted: true };
				}

				const message = error instanceof Error ? error.message : String(error);
				stats.sections.failed++;

				options.onProgress?.({
					index: index + 1,
					total,
					path: task.path,
					status: "failed",
					calls: tracked.usage.calls,
					tokens: tracked.usage.tokens,
					error: message,
				});

				return { task, error: message };
			}
		},
		options.signal,
	);

	const failures: RunFailure[] = [];

	for (const outcome of outcomes) {
		if (outcome?.error !== undefined) {
			failures.push({ path: outcome.task.path, error: outcome.error });
		}
	}

	const sections =
		stats.sections.summarized + stats.sections.cached + stats.sections.failed;
	const warnings: RunFailure[] = [];
	const aids = new Map<SectionNode, ChapterAids>();

	if (options.signal?.aborted) {
		return { files: [], sections, stats, failures, warnings, aborted: true };
	}

	if (options.enrich && structures.length > 0) {
		const maxChars = options.maxChars ?? DEFAULT_MAX_CHARS;

		const aidOutcomes = await mapWithConcurrency(
			structures,
			options.workers ?? 4,
			async (structure) => {
				if (options.signal?.aborted) return { aborted: true };

				const tracked = trackUsage(options.chat, stats);

				try {
					const result = await studyAids({
						bookTitle: options.source,
						chapterTitle: structure.node.title,
						path: [structure.node.title],
						pages: chapterPages(doc, structure.node),
						chat: tracked.chat,
						model: options.model,
						cacheDir,
						maxChars,
						agents: defaultAgents,
					});

					aids.set(structure.node, result.aids);

					for (const error of result.aids.errors) {
						warnings.push({
							path: [structure.node.title, "study aids", error.agent],
							error: error.message,
						});
					}

					options.onProgress?.({
						index: 0,
						total: 0,
						path: [structure.node.title],
						status: "enriched",
						calls: tracked.usage.calls,
						tokens: tracked.usage.tokens,
					});

					return { aborted: false };
				} catch (error) {
					if (options.signal?.aborted || isAbortError(error)) {
						return { aborted: true };
					}

					warnings.push({
						path: [structure.node.title, "study aids"],
						error: error instanceof Error ? error.message : String(error),
					});

					return { aborted: false };
				}
			},
			options.signal,
		);

		if (
			options.signal?.aborted ||
			aidOutcomes.some((outcome) => outcome?.aborted)
		) {
			return { files: [], sections, stats, failures, warnings, aborted: true };
		}
	}

	await mkdir(options.outDir, { recursive: true });

	const contentsFile = join(options.outDir, "00-contents.md");
	await writeFile(contentsFile, renderContents(tree), "utf8");

	const materialize = (section: SummarizedSection): SummarizedSection => ({
		node: section.node,
		summary: summaries.get(section.node) ?? null,
		children: section.children.map(materialize),
	});

	const files = [contentsFile];

	for (const [index, structure] of structures.entries()) {
		const file = join(
			options.outDir,
			chapterFileName(index + 1, structure.node.title),
		);
		await writeFile(
			file,
			renderChapter(
				materialize(structure),
				{
					source: options.source,
					model: options.model,
				},
				aids.get(structure.node),
			),
			"utf8",
		);
		files.push(file);
	}

	return {
		files,
		sections,
		stats,
		failures,
		warnings,
		aborted: false,
	};
}
