export interface ExtractedPdf {
  pages: number;
  text: string;
}

interface TextPart {
  str: string;
  width: number;
  height: number;
  transform: number[];
}

/**
 * Read the text of a PDF in the browser. The PDF reader is loaded only when it
 * is needed, so it does not make the main app file bigger.
 */
export async function extractPdfText(data: ArrayBuffer): Promise<ExtractedPdf> {
  const pdfjs = await import("pdfjs-dist");
  const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;

  const loading = pdfjs.getDocument({ data: new Uint8Array(data) });
  const doc = await loading.promise;
  try {
    const pages: string[] = [];
    for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber += 1) {
      const page = await doc.getPage(pageNumber);
      const content = await page.getTextContent();
      const parts: TextPart[] = [];
      for (const item of content.items) {
        if (!("str" in item) || !item.str) continue;
        parts.push({ str: item.str, width: item.width, height: item.height, transform: item.transform });
      }

      // Put the text pieces back into lines: group pieces at the same height,
      // then read each line from left to right.
      const rows: { y: number; parts: TextPart[] }[] = [];
      for (const part of parts) {
        const y = part.transform[5] ?? 0;
        const size = part.height || 10;
        let row = rows.find((r) => Math.abs(r.y - y) <= Math.max(2, size * 0.35));
        if (!row) {
          row = { y, parts: [] };
          rows.push(row);
        }
        row.parts.push(part);
      }
      rows.sort((a, b) => b.y - a.y);

      const lines: string[] = [];
      for (const row of rows) {
        row.parts.sort((a, b) => (a.transform[4] ?? 0) - (b.transform[4] ?? 0));
        let line = "";
        let previousEnd: number | null = null;
        for (const part of row.parts) {
          const x = part.transform[4] ?? 0;
          const size = part.height || 10;
          if (
            line &&
            previousEnd !== null &&
            x - previousEnd > size * 0.2 &&
            !line.endsWith(" ") &&
            !part.str.startsWith(" ")
          ) {
            line += " ";
          }
          line += part.str;
          previousEnd = x + part.width;
        }
        const clean = line.trim();
        if (clean) lines.push(clean);
      }
      pages.push(lines.join("\n"));
    }
    return { pages: doc.numPages, text: pages.join("\n") };
  } finally {
    await loading.destroy();
  }
}
