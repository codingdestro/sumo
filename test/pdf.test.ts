import { describe, expect, test } from "bun:test";
import { parsePdf } from "../src/pdf";
import { makePdf } from "./helpers/pdf-fixture";

const bytes = makePdf({
  pages: [
    { heading: "Front Matter", body: "Copyright and dedication." },
    { heading: "Chapter One", body: "The first chapter explains the basics." },
    { heading: "Section A", body: "A deep dive into alpha." },
    { heading: "Section B", body: "A deep dive into beta." },
    { heading: "Bibliography", body: "References and sources." },
  ],
  outline: [
    { title: "Front Matter", level: 1, page: 0 },
    { title: "Chapter One", level: 1, page: 1 },
    { title: "Section A", level: 2, page: 2 },
    { title: "Section B", level: 2, page: 3 },
    { title: "Bibliography", level: 1, page: 4 },
  ],
});

describe("parsePdf", () => {
  test("reads every page with text and markdown", async () => {
    const doc = await parsePdf(bytes);

    expect(doc.totalPages).toBe(5);
    expect(doc.pages.map((page) => page.pageNum)).toEqual([1, 2, 3, 4, 5]);

    for (const page of doc.pages) {
      expect(page.text.length).toBeGreaterThan(0);
      expect(page.markdown.length).toBeGreaterThan(0);
    }

    expect(doc.pages[1].text).toContain("first chapter");
  });

  test("preserves the nested bookmark outline", async () => {
    const doc = await parsePdf(bytes);

    expect(doc.outline.map(({ title, level, pageIndex }) => ({ title, level, pageIndex }))).toEqual(
      [
        { title: "Front Matter", level: 1, pageIndex: 0 },
        { title: "Chapter One", level: 1, pageIndex: 1 },
        { title: "Section A", level: 2, pageIndex: 2 },
        { title: "Section B", level: 2, pageIndex: 3 },
        { title: "Bibliography", level: 1, pageIndex: 4 },
      ],
    );
  });
});
