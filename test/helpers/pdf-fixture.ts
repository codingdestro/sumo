export interface FixtureOutlineEntry {
  title: string;
  level: number;
  page: number;
}

export interface FixturePdfOptions {
  pages: Array<{ heading: string; body: string }>;
  outline: FixtureOutlineEntry[];
}

function escapePdfText(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

export function makePdf({ pages, outline }: FixturePdfOptions): Buffer {
  const pageCount = pages.length;
  const pagesObj = 2;
  const firstPageObj = 3;
  const fontObj = firstPageObj + pageCount;
  const contentStart = fontObj + 1;
  const outlinesObj = contentStart + pageCount;
  const itemStart = outlinesObj + 1;
  const objectCount = itemStart + outline.length - 1;

  const objects: string[] = new Array(objectCount + 1);
  const pageObjNum = (pageIndex: number) => firstPageObj + pageIndex;

  objects[1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R /Outlines ${outlinesObj} 0 R /PageMode /UseOutlines >>`;
  objects[pagesObj] =
    `<< /Type /Pages /Kids [${pages.map((_, i) => `${pageObjNum(i)} 0 R`).join(" ")}] /Count ${pageCount} >>`;
  objects[fontObj] = `<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>`;

  pages.forEach((page, i) => {
    const content = [
      `BT /F1 20 Tf 72 720 Td (${escapePdfText(page.heading)}) Tj ET`,
      `BT /F1 12 Tf 72 690 Td (${escapePdfText(page.body)}) Tj ET`,
    ].join("\n");
    objects[contentStart + i] =
      `<< /Length ${Buffer.byteLength(content, "latin1")} >>\nstream\n${content}\nendstream`;
    objects[pageObjNum(i)] =
      `<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 612 792] ` +
      `/Resources << /Font << /F1 ${fontObj} 0 R >> >> /Contents ${contentStart + i} 0 R >>`;
  });

  const parentOf: number[] = [];
  const childrenOf = new Map<number, number[]>();

  outline.forEach((entry, i) => {
    const itemNum = itemStart + i;
    let parent = outlinesObj;
    for (let j = i - 1; j >= 0; j--) {
      if (outline[j].level === entry.level - 1) {
        parent = itemStart + j;
        break;
      }
      if (outline[j].level < entry.level) break;
    }
    parentOf.push(parent);
    const siblings = childrenOf.get(parent) ?? [];
    siblings.push(itemNum);
    childrenOf.set(parent, siblings);
  });

  objects[outlinesObj] =
    outline.length === 0
      ? `<< /Type /Outlines /Count 0 >>`
      : `<< /Type /Outlines /First ${itemStart} 0 R /Last ${itemStart + outline.length - 1} 0 R /Count ${outline.length} >>`;

  outline.forEach((entry, i) => {
    const itemNum = itemStart + i;
    const siblings = childrenOf.get(parentOf[i]) ?? [];
    const position = siblings.indexOf(itemNum);
    const prev = position > 0 ? siblings[position - 1] : undefined;
    const next = position < siblings.length - 1 ? siblings[position + 1] : undefined;
    const kids = childrenOf.get(itemNum);

    const parts = [
      `<< /Title (${escapePdfText(entry.title)})`,
      `/Parent ${parentOf[i]} 0 R`,
      prev ? `/Prev ${prev} 0 R` : "",
      next ? `/Next ${next} 0 R` : "",
      `/Dest [${pageObjNum(entry.page)} 0 R /Fit]`,
      kids ? `/First ${kids[0]} 0 R /Last ${kids[kids.length - 1]} 0 R /Count ${kids.length}` : "",
    ].filter(Boolean);

    objects[itemNum] = `${parts.join(" ")} >>`;
  });

  const chunks: Buffer[] = [];
  let offset = 0;
  const push = (value: string) => {
    const chunk = Buffer.from(value, "latin1");
    chunks.push(chunk);
    offset += chunk.length;
  };

  push("%PDF-1.7\n%\xE2\xE3\xCF\xD3\n");

  const offsets: number[] = [0];
  for (let i = 1; i <= objectCount; i++) {
    offsets[i] = offset;
    push(`${i} 0 obj\n${objects[i]}\nendobj\n`);
  }

  const xrefOffset = offset;
  let xref = `xref\n0 ${objectCount + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objectCount; i++) {
    xref += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  push(xref);
  push(`trailer\n<< /Size ${objectCount + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);

  return Buffer.concat(chunks);
}
