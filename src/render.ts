import type { SectionNode } from "./outline";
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
  return startPage === endPage ? `p. ${startPage}` : `pp. ${startPage}-${endPage}`;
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

function appendSection(lines: string[], section: SummarizedSection, level: number): void {
  const headingLevel = Math.min(level, 6);
  lines.push(
    `${"#".repeat(headingLevel)} ${section.node.title} (${pageLabel(section.node.startPage, section.node.endPage)})`,
    "",
  );

  if (section.summary) appendSummary(lines, section.summary);

  for (const child of section.children) appendSection(lines, child, level + 1);
}

export function renderChapter(
  chapter: SummarizedSection,
  meta: { source: string; model: string },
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
