import { describe, expect, test } from "bun:test";
import type { Chat, ChatMessage } from "../src/llm";
import { LlmRequestError } from "../src/llm";
import type { SectionNode } from "../src/outline";
import type { PageText } from "../src/section";
import { splitByBudget } from "../src/section";
import { summarizeSection } from "../src/summarize";

const validResponse = JSON.stringify({
  name: "Chapter One",
  description: "Basics.",
  key_details: ["K"],
  summary: "Prose.",
  bullets: ["B"],
  takeaways: ["T"],
});

const expectedSummary = {
  name: "Chapter One",
  description: "Basics.",
  keyDetails: ["K"],
  summary: "Prose.",
  bullets: ["B"],
  takeaways: ["T"],
};

function section(overrides: Partial<SectionNode> = {}): SectionNode {
  return {
    title: "Chapter One",
    level: 1,
    startPage: 1,
    endPage: 1,
    bodyPages: [1],
    children: [],
    ...overrides,
  };
}

function pages(count: number, size = 100): PageText[] {
  return Array.from({ length: count }, (_, i) => ({
    pageNum: i + 1,
    markdown: "x".repeat(size),
  }));
}

describe("splitByBudget", () => {
  test("groups pages until the budget is reached", () => {
    const segments = splitByBudget(pages(3), 250);

    expect(segments.map((segment) => segment.map((page) => page.pageNum))).toEqual([[1, 2], [3]]);
  });

  test("keeps an oversized page as its own segment", () => {
    const segments = splitByBudget(pages(2, 500), 250);

    expect(segments.map((segment) => segment.length)).toEqual([1, 1]);
  });
});

describe("summarizeSection", () => {
  test("summarizes a short section in one request", async () => {
    const calls: ChatMessage[][] = [];
    const chat: Chat = async (messages) => {
      calls.push(messages);
      return { content: validResponse };
    };

    const result = await summarizeSection(
      { bookTitle: "book.pdf", section: section(), pages: pages(1) },
      chat,
    );

    expect(calls).toHaveLength(1);
    expect(result).toEqual(expectedSummary);
    expect(calls[0][0].content).toContain("English");
    expect(calls[0][1].content).toContain("book.pdf");
    expect(calls[0][1].content).toContain("Chapter One");
    expect(calls[0][1].content).toContain("Pages 1-1");
  });

  test("splits long sections and merges the partial notes", async () => {
    const calls: ChatMessage[][] = [];
    const chat: Chat = async (messages) => {
      calls.push(messages);
      return { content: validResponse };
    };

    const result = await summarizeSection(
      { bookTitle: "book.pdf", section: section(), pages: pages(3) },
      chat,
      150,
    );

    expect(calls).toHaveLength(4);
    expect(calls[3][1].content.toLowerCase()).toContain("merg");
    expect(result).toEqual(expectedSummary);
  });

  test("retries once when the request fails", async () => {
    let attempts = 0;
    const chat: Chat = async () => {
      attempts++;
      if (attempts === 1) throw new Error("boom");
      return { content: validResponse };
    };

    const result = await summarizeSection(
      { bookTitle: "book.pdf", section: section(), pages: pages(1) },
      chat,
    );

    expect(attempts).toBe(2);
    expect(result).toEqual(expectedSummary);
  });

  test("retries once when the response is not JSON", async () => {
    let attempts = 0;
    const chat: Chat = async () => {
      attempts++;
      return { content: attempts === 1 ? "not json" : validResponse };
    };

    const result = await summarizeSection(
      { bookTitle: "book.pdf", section: section(), pages: pages(1) },
      chat,
    );

    expect(attempts).toBe(2);
    expect(result.name).toBe("Chapter One");
  });

  test("gives up after a second failure", async () => {
    const chat: Chat = async () => {
      throw new Error("boom");
    };

    await expect(
      summarizeSection({ bookTitle: "book.pdf", section: section(), pages: pages(1) }, chat),
    ).rejects.toThrow("boom");
  });

  test("does not retry a non-retryable LLM error", async () => {
    let attempts = 0;
    const chat: Chat = async () => {
      attempts++;
      throw new LlmRequestError(401, "unauthorized");
    };

    await expect(
      summarizeSection({ bookTitle: "book.pdf", section: section(), pages: pages(1) }, chat),
    ).rejects.toThrow("unauthorized");

    expect(attempts).toBe(1);
  });

  test("retries a retryable LLM error", async () => {
    let attempts = 0;
    const chat: Chat = async () => {
      attempts++;
      if (attempts === 1) throw new LlmRequestError(503, "unavailable");
      return { content: validResponse };
    };

    const result = await summarizeSection(
      { bookTitle: "book.pdf", section: section(), pages: pages(1) },
      chat,
    );

    expect(attempts).toBe(2);
    expect(result).toEqual(expectedSummary);
  });

  test("parses JSON wrapped in a code fence", async () => {
    const chat: Chat = async () => ({ content: "```json\n" + validResponse + "\n```" });

    const result = await summarizeSection(
      { bookTitle: "book.pdf", section: section(), pages: pages(1) },
      chat,
    );

    expect(result).toEqual(expectedSummary);
  });

  test("refuses a section with no pages", async () => {
    const chat: Chat = async () => ({ content: validResponse });

    await expect(
      summarizeSection(
        { bookTitle: "book.pdf", section: section({ bodyPages: [] }), pages: [] },
        chat,
      ),
    ).rejects.toThrow(/no pages/);
  });

  test("does not retry once the run is aborted", async () => {
    const controller = new AbortController();
    let attempts = 0;
    const chat: Chat = async () => {
      attempts++;
      controller.abort();
      const error = new Error("aborted");
      error.name = "AbortError";
      throw error;
    };

    await expect(
      summarizeSection(
        {
          bookTitle: "book.pdf",
          section: section(),
          pages: pages(1),
          signal: controller.signal,
        },
        chat,
      ),
    ).rejects.toThrow("aborted");

    expect(attempts).toBe(1);
  });
});
