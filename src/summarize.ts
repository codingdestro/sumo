import { type Chat, LlmRequestError } from "./llm";
import type { SectionNode } from "./outline";
import { DEFAULT_MAX_CHARS, type PageText, splitByBudget } from "./section";

export interface SectionSummary {
  name: string;
  description: string;
  keyDetails: string[];
  summary: string;
  bullets: string[];
  takeaways: string[];
}

export interface SummarizeSectionInput {
  bookTitle: string;
  section: SectionNode;
  pages: PageText[];
  signal?: AbortSignal;
}

const SYSTEM_PROMPT = `You write study notes for a book section. The reader wants to understand the material well enough to explain it in an interview or use it to solve problems.

Write in English even when the source text is in another language.
Be concrete: name mechanisms, trade-offs, definitions, and examples from the text. Do not invent facts.
Return only a JSON object, with no markdown fence, in this shape:
{"name": "section title", "description": "one sentence", "key_details": ["..."], "summary": "two to four sentences", "bullets": ["..."], "takeaways": ["..."]}`;

function rangeLabel(pages: PageText[]): string {
  const first = pages[0].pageNum;
  const last = pages[pages.length - 1].pageNum;
  return `Pages ${first}-${last}`;
}

async function withRetry<T>(operation: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (signal?.aborted) throw error;
    if (error instanceof LlmRequestError && !error.retryable) throw error;
    return await operation();
  }
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function parseSummary(raw: string): SectionSummary {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");

  if (start === -1 || end <= start) {
    throw new Error("Response did not contain a JSON object");
  }

  const parsed = JSON.parse(raw.slice(start, end + 1)) as Record<string, unknown>;

  const name = typeof parsed.name === "string" ? parsed.name.trim() : "";
  const description = typeof parsed.description === "string" ? parsed.description.trim() : "";
  const summary = typeof parsed.summary === "string" ? parsed.summary.trim() : "";

  if (!name || !description || !summary) {
    throw new Error("Response JSON is missing name, description, or summary");
  }

  return {
    name,
    description,
    keyDetails: stringArray(parsed.key_details ?? parsed.keyDetails),
    summary,
    bullets: stringArray(parsed.bullets),
    takeaways: stringArray(parsed.takeaways),
  };
}

async function requestSummary(
  chat: Chat,
  bookTitle: string,
  sectionTitle: string,
  pages: PageText[],
  text: string,
  signal?: AbortSignal,
): Promise<SectionSummary> {
  const userContent = [
    `Book: ${bookTitle}`,
    `Section: ${sectionTitle}`,
    rangeLabel(pages),
    "",
    text,
  ].join("\n");

  return withRetry(
    async () =>
      parseSummary(
        (
          await chat([
            { role: "system", content: SYSTEM_PROMPT },
            { role: "user", content: userContent },
          ])
        ).content,
      ),
    signal,
  );
}

export async function summarizeSection(
  input: SummarizeSectionInput,
  chat: Chat,
  maxChars = DEFAULT_MAX_CHARS,
): Promise<SectionSummary> {
  if (input.pages.length === 0) {
    throw new Error(`Section "${input.section.title}" has no pages to summarize`);
  }

  const segments = splitByBudget(input.pages, maxChars);

  if (segments.length === 1) {
    return requestSummary(
      chat,
      input.bookTitle,
      input.section.title,
      segments[0],
      segments[0].map((page) => page.markdown).join("\n\n"),
      input.signal,
    );
  }

  const partials: SectionSummary[] = [];

  for (const segment of segments) {
    partials.push(
      await requestSummary(
        chat,
        input.bookTitle,
        input.section.title,
        segment,
        segment.map((page) => page.markdown).join("\n\n"),
        input.signal,
      ),
    );
  }

  return withRetry(
    async () =>
      parseSummary(
        (
          await chat([
            { role: "system", content: SYSTEM_PROMPT },
            {
              role: "user",
              content: [
                `Merge the partial notes below into one set of notes for the section "${input.section.title}" of "${input.bookTitle}" (${rangeLabel(input.pages)}).`,
                "Remove duplicates and keep the page-specific facts.",
                JSON.stringify(partials, null, 2),
              ].join("\n\n"),
            },
          ])
        ).content,
      ),
    input.signal,
  );
}
