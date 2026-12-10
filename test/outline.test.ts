import { describe, expect, test } from "bun:test";
import { buildSectionTree } from "../src/outline";
import { parsePdf } from "../src/pdf";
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

describe("buildSectionTree", () => {
  test("nests bookmarks and assigns page ranges", async () => {
    const tree = buildSectionTree(await parsePdf(nested));

    expect(tree.map((node) => node.title)).toEqual([
      "Front Matter",
      "Chapter One",
      "Bibliography",
    ]);

    const [frontMatter, chapter, bibliography] = tree;
    expect(frontMatter).toMatchObject({ level: 1, startPage: 1, endPage: 1, bodyPages: [1] });

    expect(chapter).toMatchObject({
      level: 1,
      startPage: 2,
      endPage: 4,
      bodyPages: [2],
    });
    expect(chapter.children.map((child) => child.title)).toEqual(["Section A", "Section B"]);
    expect(chapter.children[0]).toMatchObject({ level: 2, startPage: 3, endPage: 3, children: [] });
    expect(chapter.children[1]).toMatchObject({ level: 2, startPage: 4, endPage: 4, children: [] });

    expect(bibliography).toMatchObject({ startPage: 5, endPage: 5, bodyPages: [5] });
  });

  test("falls back to one section per page when there are no bookmarks", async () => {
    const noBookmarks = makePdf({
      pages: [
        { heading: "Chapter One", body: "Opening thoughts." },
        { heading: "Chapter Two", body: "Closing thoughts." },
      ],
      outline: [],
    });

    const tree = buildSectionTree(await parsePdf(noBookmarks));

    expect(tree.map((node) => node.title)).toEqual(["Page 1", "Page 2"]);
    expect(tree[0]).toMatchObject({ startPage: 1, endPage: 1, bodyPages: [1] });
    expect(tree[1]).toMatchObject({ startPage: 2, endPage: 2, bodyPages: [2] });
  });

  test("keeps pages before the first bookmark as front matter", async () => {
    const lateOutline = makePdf({
      pages: [
        { heading: "Cover", body: "A cover page." },
        { heading: "Copyright", body: "Copyright notice." },
        { heading: "Chapter One", body: "The first chapter." },
      ],
      outline: [{ title: "Chapter One", level: 1, page: 2 }],
    });

    const tree = buildSectionTree(await parsePdf(lateOutline));

    expect(tree[0]).toMatchObject({ title: "Front matter", startPage: 1, endPage: 2 });
    expect(tree[1]).toMatchObject({ title: "Chapter One", startPage: 3, endPage: 3 });
  });
});
