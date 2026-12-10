import { describe, expect, test } from "bun:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readCachedSummary, sectionKey, summarizeSectionCached, writeCachedSummary } from "../src/cache";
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
    const key = sectionKey(["Chapter One"], "text");

    expect(await readCachedSummary(dir, key)).toBeNull();

    await writeCachedSummary(dir, key, summary);

    expect(await readCachedSummary(dir, key)).toEqual(summary);
  });

  test("keys change with the content and the section path", () => {
    expect(sectionKey(["Chapter One"], "a")).toBe(sectionKey(["Chapter One"], "a"));
    expect(sectionKey(["Chapter One"], "a")).not.toBe(sectionKey(["Chapter One"], "b"));
    expect(sectionKey(["Chapter One"], "a")).not.toBe(sectionKey(["Chapter Two"], "a"));
  });

  test("returns null for a corrupted entry", async () => {
    const dir = await tempDir();
    await Bun.write(join(dir, "broken.json"), "{not json");

    expect(await readCachedSummary(dir, "broken")).toBeNull();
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
    );
    const second = await summarizeSectionCached(
      { bookTitle: "book.pdf", section, pages },
      chat,
      dir,
      ["Chapter One"],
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

    await summarizeSectionCached({ bookTitle: "book.pdf", section, pages }, chat, dir, ["Chapter One"]);
    await summarizeSectionCached(
      { bookTitle: "book.pdf", section, pages: [{ pageNum: 1, markdown: "Rewritten." }] },
      chat,
      dir,
      ["Chapter One"],
    );

    expect(calls).toBe(2);
  });
});
