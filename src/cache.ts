import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Chat } from "./llm";
import {
  summarizeSection,
  type SectionSummary,
  type SummarizeSectionInput,
} from "./summarize";

export function hashBytes(bytes: Uint8Array): string {
  return new Bun.CryptoHasher("sha256").update(bytes).digest("hex");
}

export function sectionKey(path: string[], content: string): string {
  return hashBytes(new TextEncoder().encode(`${path.join("/")}\n${content}`));
}

export async function readCachedSummary(
  dir: string,
  key: string,
): Promise<SectionSummary | null> {
  try {
    const raw = await readFile(join(dir, `${key}.json`), "utf8");
    const parsed = JSON.parse(raw) as Partial<SectionSummary>;

    if (typeof parsed.name !== "string" || typeof parsed.summary !== "string") {
      return null;
    }

    return parsed as SectionSummary;
  } catch {
    return null;
  }
}

export async function writeCachedSummary(
  dir: string,
  key: string,
  summary: SectionSummary,
): Promise<void> {
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, `${key}.json`), JSON.stringify(summary, null, 2), "utf8");
}

export interface CachedSectionSummary {
  summary: SectionSummary;
  cached: boolean;
}

export async function summarizeSectionCached(
  input: SummarizeSectionInput,
  chat: Chat,
  dir: string,
  path: string[],
  maxChars?: number,
): Promise<CachedSectionSummary> {
  const content = input.pages.map((page) => page.markdown).join("\n\n");
  const key = sectionKey(path, content);
  const cached = await readCachedSummary(dir, key);

  if (cached) return { summary: cached, cached: true };

  const summary = await summarizeSection(input, chat, maxChars);
  await writeCachedSummary(dir, key, summary);
  return { summary, cached: false };
}
