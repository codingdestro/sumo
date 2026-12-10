import { describe, expect, test } from "bun:test";
import { mkdir, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  readCachedSummary,
  sectionKey,
  summarizeSectionCached,
  writeCachedSummary,
} from "../src/cache";
import type { Chat } from "../src/llm";
import type { SectionNode } from "../src/outline";
import type { PageText } from "../src/section";
import type { SectionSummary } from "../src/summarize";

const summary: SectionSummary = {
  name: "Chapter One",
  description: "Basics.",
  keyDetails: ["K"],
  summary: "Prose.",
  bullets: ["B"],
  takeaways: ["T"],
};

const response = JSON.stringify({
  name: "Chapter One",
  description: "Basics.",
  key_details: ["K"],
  summary: "Prose.",
  bullets: ["B"],
  takeaways: ["T"],
});

const section: SectionNode = {
  title: "Chapter One",
  level: 1,
  startPage: 1,
  endPage: 1,
  bodyPages: [1],
  children: [],
};

const pages: PageText[] = [{ pageNum: 1, markdown: "The first chapter." }];

async function tempDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), "note-summarizer-cache-"));
}

describe("cache entries", () => {
  test("round-trips a summary", async () => {
    const dir = await tempDir();
    const key = sectionKey(["Chapter One"], "text", "cheap");

    expect(await readCachedSummary(dir, key)).toBeNull();

    await writeCachedSummary(dir, key, summary);

    expect(await readCachedSummary(dir, key)).toEqual(summary);
  });

  test("keys change with the content, the section path, and the model", () => {
    expect(sectionKey(["Chapter One"], "a", "m")).toBe(sectionKey(["Chapter One"], "a", "m"));
    expect(sectionKey(["Chapter One"], "a", "m")).not.toBe(sectionKey(["Chapter One"], "b", "m"));
    expect(sectionKey(["Chapter One"], "a", "m")).not.toBe(sectionKey(["Chapter Two"], "a", "m"));
    expect(sectionKey(["Chapter One"], "a", "m")).not.toBe(
      sectionKey(["Chapter One"], "a", "other"),
    );
  });

  test("returns null for a corrupted entry", async () => {
    const dir = await tempDir();
    await Bun.write(join(dir, "broken.json"), "{not json");

    expect(await readCachedSummary(dir, "broken")).toBeNull();
  });

  test("rejects an entry that does not match the summary shape", async () => {
    const dir = await tempDir();
    await Bun.write(join(dir, "partial.json"), JSON.stringify({ name: "N", summary: "S" }));
    await Bun.write(
      join(dir, "wrong-types.json"),
      JSON.stringify({
        name: "N",
        description: "D",
        summary: "S",
        keyDetails: [],
        bullets: "not an array",
        takeaways: [],
      }),
    );

    expect(await readCachedSummary(dir, "partial")).toBeNull();
    expect(await readCachedSummary(dir, "wrong-types")).toBeNull();
  });

  test("does not hide cache read failures", async () => {
    const dir = await tempDir();
    await mkdir(join(dir, "blocked.json"));

    await expect(readCachedSummary(dir, "blocked")).rejects.toThrow(/cache entry/i);
  });
});

describe("summarizeSectionCached", () => {
  test("skips the LLM on a repeat run", async () => {
    const dir = await tempDir();
    let calls = 0;
    const chat: Chat = async () => {
      calls++;
      return { content: response };
    };

    const first = await summarizeSectionCached(
      { bookTitle: "book.pdf", section, pages },
      chat,
      dir,
      ["Chapter One"],
      "cheap",
    );
    const second = await summarizeSectionCached(
      { bookTitle: "book.pdf", section, pages },
      chat,
      dir,
      ["Chapter One"],
      "cheap",
    );

    expect(calls).toBe(1);
    expect(first).toEqual({ summary, cached: false });
    expect(second).toEqual({ summary, cached: true });
  });

  test("re-requests when the section text changes", async () => {
    const dir = await tempDir();
    let calls = 0;
    const chat: Chat = async () => {
      calls++;
      return { content: response };
    };

    await summarizeSectionCached(
      { bookTitle: "book.pdf", section, pages },
      chat,
      dir,
      ["Chapter One"],
      "cheap",
    );
    await summarizeSectionCached(
      { bookTitle: "book.pdf", section, pages: [{ pageNum: 1, markdown: "Rewritten." }] },
      chat,
      dir,
      ["Chapter One"],
      "cheap",
    );

    expect(calls).toBe(2);
  });
});
