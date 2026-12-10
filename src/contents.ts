import type { SectionNode } from "./outline";
import { isSkippedTitle } from "./skip";

function pageLabel(startPage: number, endPage: number): string {
  return startPage === endPage ? `p. ${startPage}` : `pp. ${startPage}-${endPage}`;
}

export function renderContents(tree: SectionNode[]): string {
  const lines: string[] = ["# Contents", ""];

  const walk = (nodes: SectionNode[], depth: number) => {
    for (const node of nodes) {
      if (depth === 0 && isSkippedTitle(node.title)) continue;
      lines.push(
        `${"  ".repeat(depth)}- ${node.title} — ${pageLabel(node.startPage, node.endPage)}`,
      );
      walk(node.children, depth + 1);
    }
  };

  walk(tree, 0);

  return `${lines.join("\n")}\n`;
}
