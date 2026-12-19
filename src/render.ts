import type { ChapterAids } from "./enrich";
import type { SectionNode } from "./outline";
import { CodeOutputSchema } from "./schemas/code";
import { DiagramSchema } from "./schemas/diagram";
import { SummarySchema } from "./schemas/summary";
import type { SectionSummary } from "./summarize";

export interface SummarizedSection {
	node: SectionNode;
	summary: SectionSummary | null;
	children: SummarizedSection[];
}

function quote(value: string): string {
	return JSON.stringify(value);
}

function pageLabel(startPage: number, endPage: number): string {
	return startPage === endPage
		? `p. ${startPage}`
		: `pp. ${startPage}-${endPage}`;
}

function pageRangeValue(startPage: number, endPage: number): string {
	return startPage === endPage ? `${startPage}` : `${startPage}-${endPage}`;
}

function appendSummary(lines: string[], summary: SectionSummary): void {
	lines.push(summary.summary, "");

	if (summary.bullets.length > 0) {
		for (const bullet of summary.bullets) lines.push(`- ${bullet}`);
		lines.push("");
	}

	if (summary.takeaways.length > 0) {
		lines.push("**Key takeaways**", "");
		for (const takeaway of summary.takeaways) lines.push(`- ${takeaway}`);
		lines.push("");
	}
}

function appendSection(
	lines: string[],
	section: SummarizedSection,
	level: number,
): void {
	const headingLevel = Math.min(level, 6);
	lines.push(
		`${"#".repeat(headingLevel)} ${section.node.title} (${pageLabel(section.node.startPage, section.node.endPage)})`,
		"",
	);

	if (section.summary) appendSummary(lines, section.summary);

	for (const child of section.children) appendSection(lines, child, level + 1);
}

export function renderStudyAids(aids: ChapterAids): string {
	const lines: string[] = [];
	const summary = SummarySchema.safeParse(aids.artifacts.summary);
	const diagram = DiagramSchema.safeParse(aids.artifacts.diagram);
	const code = CodeOutputSchema.safeParse(aids.artifacts.code);

	if (!summary.success && !diagram.success && !code.success) return "";

	lines.push("## Study aids", "");

	if (summary.success) {
		lines.push("### Recap", "", summary.data.overview, "");
		lines.push("**Concepts**", "");

		for (const concept of summary.data.concepts) {
			lines.push(`- **${concept.term}** — ${concept.definition}`);
		}

		lines.push("", "**Takeaways**", "");

		for (const takeaway of summary.data.takeaways) {
			lines.push(`- ${takeaway}`);
		}

		lines.push("");
	}

	if (diagram.success) {
		lines.push(`### Diagram: ${diagram.data.title}`, "");
		lines.push(diagram.data.concept, "");
		lines.push("```mermaid", diagram.data.code, "```", "");
		lines.push(diagram.data.explanation, "");
	}

	if (code.success && code.data.examples.length > 0) {
		lines.push("### Code examples", "");

		for (const example of code.data.examples) {
			lines.push(`#### ${example.title}`, "");
			lines.push(`\`\`\`${example.language}`, example.code, "```", "");
			lines.push(example.explanation, "");

			if (example.expectedOutput) {
				lines.push(
					"**Expected output**",
					"",
					"```text",
					example.expectedOutput,
					"```",
					"",
				);
			}
		}
	}

	while (lines.at(-1) === "") lines.pop();

	return lines.join("\n");
}

export function renderChapter(
	chapter: SummarizedSection,
	meta: { source: string; model: string },
	aids?: ChapterAids,
): string {
	const summary = chapter.summary;

	const lines: string[] = [
		"---",
		`name: ${quote(summary?.name ?? chapter.node.title)}`,
		`description: ${quote(summary?.description ?? "")}`,
	];

	const details = summary?.keyDetails ?? [];

	if (details.length === 0) {
		lines.push("key_details: []");
	} else {
		lines.push("key_details:");
		for (const detail of details) lines.push(`  - ${quote(detail)}`);
	}

	lines.push(
		`pages: ${pageRangeValue(chapter.node.startPage, chapter.node.endPage)}`,
		`source: ${quote(meta.source)}`,
		`model: ${quote(meta.model)}`,
		"---",
		"",
	);

	if (summary) appendSummary(lines, summary);

	for (const child of chapter.children) appendSection(lines, child, 2);

	if (aids) {
		const aidLines = renderStudyAids(aids);

		if (aidLines.length > 0) {
			if (lines.at(-1) !== "") lines.push("");
			lines.push(aidLines, "");
		}
	}

	return lines.join("\n");
}

export function slugify(title: string): string {
	return title
		.toLowerCase()
		.normalize("NFKD")
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 60)
		.replace(/-+$/, "");
}

export function chapterFileName(index: number, title: string): string {
	return `${String(index).padStart(2, "0")}-${slugify(title) || "chapter"}.md`;
}
