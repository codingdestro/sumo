import type { SectionNode } from "./outline";
import type { ParsedDocument } from "./pdf";

export interface PageText {
  pageNum: number;
  markdown: string;
}

export const DEFAULT_MAX_CHARS = 24_000;

export function splitByBudget(pages: PageText[], maxChars = DEFAULT_MAX_CHARS): PageText[][] {
  const segments: PageText[][] = [];
  let current: PageText[] = [];
  let size = 0;

  for (const page of pages) {
    if (current.length > 0 && size + page.markdown.length > maxChars) {
      segments.push(current);
      current = [];
      size = 0;
    }
    current.push(page);
    size += page.markdown.length;
  }

  if (current.length > 0) segments.push(current);

  return segments;
}

export function sectionPages(doc: ParsedDocument, node: SectionNode): PageText[] {
  const byPage = new Map(doc.pages.map((page) => [page.pageNum, page]));

  return node.bodyPages
    .map((pageNum) => byPage.get(pageNum))
    .filter((page): page is NonNullable<typeof page> => page !== undefined)
    .map((page) => ({ pageNum: page.pageNum, markdown: page.markdown }));
}
