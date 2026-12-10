import type { ParsedDocument } from "./pdf";

export interface SectionNode {
  title: string;
  level: number;
  startPage: number;
  endPage: number;
  bodyPages: number[];
  children: SectionNode[];
}

interface FlatEntry {
  title: string;
  level: number;
  page: number;
}

function clampPage(page: number, totalPages: number): number {
  return Math.min(Math.max(page, 1), totalPages);
}

function fromOutline(doc: ParsedDocument): FlatEntry[] {
  const entries: FlatEntry[] = doc.outline.map((entry) => ({
    title: entry.title.trim(),
    level: entry.level,
    page: clampPage(entry.pageIndex + 1, doc.totalPages),
  }));

  if (entries.length > 0 && entries[0].page > 1) {
    entries.unshift({ title: "Front matter", level: 1, page: 1 });
  }

  return entries;
}

function fromPageNumbers(doc: ParsedDocument): FlatEntry[] {
  return doc.pages.map((page) => ({
    title: `Page ${page.pageNum}`,
    level: 1,
    page: page.pageNum,
  }));
}

function pageRange(start: number, end: number): number[] {
  const pages: number[] = [];
  for (let page = start; page <= end; page++) pages.push(page);
  return pages;
}

export function buildSectionTree(doc: ParsedDocument): SectionNode[] {
  const flat = doc.outline.length > 0 ? fromOutline(doc) : fromPageNumbers(doc);

  const roots: SectionNode[] = [];
  const stack: SectionNode[] = [];
  const nodesInOrder: SectionNode[] = [];

  for (const entry of flat) {
    const node: SectionNode = {
      title: entry.title,
      level: entry.level,
      startPage: entry.page,
      endPage: entry.page,
      bodyPages: [],
      children: [],
    };

    while (stack.length > 0 && stack[stack.length - 1].level >= entry.level) {
      stack.pop();
    }

    if (stack.length === 0) {
      roots.push(node);
    } else {
      stack[stack.length - 1].children.push(node);
    }

    stack.push(node);
    nodesInOrder.push(node);
  }

  nodesInOrder.forEach((node, index) => {
    const next = flat
      .slice(index + 1)
      .find((candidate) => candidate.level <= flat[index].level);

    node.endPage = Math.max(
      node.startPage,
      next ? next.page - 1 : doc.totalPages,
    );
  });

  const markBodyPages = (node: SectionNode) => {
    const covered = new Set<number>();
    for (const child of node.children) {
      for (const page of pageRange(child.startPage, child.endPage)) covered.add(page);
      markBodyPages(child);
    }
    node.bodyPages = pageRange(node.startPage, node.endPage).filter(
      (page) => !covered.has(page),
    );
  };

  for (const root of roots) markBodyPages(root);

  return roots;
}
