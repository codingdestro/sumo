import { describe, expect, test } from "bun:test";
import type { SectionNode } from "../src/outline";
import { chapterFileName, renderChapter, type SummarizedSection } from "../src/render";
import type { SectionSummary } from "../src/summarize";

function node(overrides: Partial<SectionNode> & { title: string }): SectionNode {
  return {
    level: 1,
    startPage: 1,
    endPage: 1,
    bodyPages: [1],
    children: [],
    ...overrides,
  };
}

function summary(overrides: Partial<SectionSummary> = {}): SectionSummary {
  return {
    name: "Chapter One",
    description: "Basics.",
    keyDetails: ["K"],
    summary: "Prose.",
    bullets: ["B"],
    takeaways: ["T"],
    ...overrides,
  };
}

const child: SummarizedSection = {
  node: node({ title: "Section A", level: 2, startPage: 3, endPage: 3, bodyPages: [3] }),
  summary: summary({
    name: "Section A",
    description: "Alpha.",
    keyDetails: ["KA"],
    summary: "Section prose.",
    bullets: ["SB"],
    takeaways: ["ST"],
  }),
  children: [],
};

const chapter: SummarizedSection = {
  node: node({ title: "Chapter One", startPage: 2, endPage: 4, bodyPages: [2] }),
  summary: summary(),
  children: [child],
};

describe("renderChapter", () => {
  test("writes front matter, the chapter summary, and nested sections", () => {
    expect(renderChapter(chapter, { source: "book.pdf", model: "cheap" })).toBe(
      [
        "---",
        'name: "Chapter One"',
        'description: "Basics."',
        "key_details:",
        '  - "K"',
        "pages: 2-4",
        'source: "book.pdf"',
        'model: "cheap"',
        "---",
        "",
        "Prose.",
        "",
        "- B",
        "",
        "**Key takeaways**",
        "",
        "- T",
        "",
        "## Section A (p. 3)",
        "",
        "Section prose.",
        "",
        "- SB",
        "",
        "**Key takeaways**",
        "",
        "- ST",
        "",
      ].join("\n"),
    );
  });

  test("renders a parent with no own pages as grouping only", () => {
    const group: SummarizedSection = {
      node: node({ title: "Part One", startPage: 1, endPage: 3, bodyPages: [] }),
      summary: null,
      children: [child],
    };

    const output = renderChapter(group, { source: "book.pdf", model: "cheap" });

    expect(output).toContain('name: "Part One"');
    expect(output).toContain("key_details: []");
    expect(output).toContain("pages: 1-3");
    expect(output).not.toContain("Prose.");
    expect(output).toContain("## Section A (p. 3)");
  });
});

describe("chapterFileName", () => {
  test("prefixes the order and slugifies the title", () => {
    expect(chapterFileName(1, "1. Introduction: Why?")).toBe("01-1-introduction-why.md");
    expect(chapterFileName(12, "  ")).toBe("12-chapter.md");
  });
});
