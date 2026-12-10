const SKIPPED_TITLES = new Set([
  "front matter",
  "frontmatter",
  "cover",
  "title page",
  "copyright",
  "dedication",
  "table of contents",
  "contents",
  "toc",
  "index",
  "bibliography",
  "references",
  "works cited",
  "further reading",
]);

function normalize(title: string): string {
  return title
    .toLowerCase()
    .replace(/[.:;,]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function isSkippedTitle(title: string): boolean {
  return SKIPPED_TITLES.has(normalize(title));
}
