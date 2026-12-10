import { describe, expect, test } from "bun:test";
import { renderContents } from "../src/contents";
import { buildSectionTree } from "../src/outline";
import { parsePdf } from "../src/pdf";
import { isSkippedTitle } from "../src/skip";
import { makePdf } from "./helpers/pdf-fixture";

const nested = makePdf({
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

describe("isSkippedTitle", () => {
  test("skips front matter, contents, index, and bibliography", () => {
    expect(isSkippedTitle("Front Matter")).toBe(true);
    expect(isSkippedTitle("frontmatter")).toBe(true);
    expect(isSkippedTitle("Table of Contents")).toBe(true);
    expect(isSkippedTitle("Index")).toBe(true);
    expect(isSkippedTitle("Bibliography")).toBe(true);
    expect(isSkippedTitle("References")).toBe(true);
    expect(isSkippedTitle(" Further Reading ")).toBe(true);
  });

  test("keeps real content chapters", () => {
    expect(isSkippedTitle("Chapter One")).toBe(false);
    expect(isSkippedTitle("1. Introduction")).toBe(false);
    expect(isSkippedTitle("Indexing Strategies")).toBe(false);
    expect(isSkippedTitle("Reference Counting")).toBe(false);
  });
});

describe("renderContents", () => {
  test("lists summarized sections with page ranges", async () => {
    const tree = buildSectionTree(await parsePdf(nested));

    expect(renderContents(tree)).toBe(
      [
        "# Contents",
        "",
        "- Chapter One — pp. 2-4",
        "  - Section A — p. 3",
        "  - Section B — p. 4",
        "",
      ].join("\n"),
    );
  });
});
