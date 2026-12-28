import { findDiagramRegions } from "./pageDiagrams";
import type { DiagramBox, DiagramPiece } from "./pageDiagrams";

export interface PdfSource {
  pages: number;
  /** All the text of the file, page after page. */
  text: string;
  /** The text of each page, in page order. */
  pageTexts: string[];
  /** A JPEG picture of each page, in page order. Empty when the page was not drawn. */
  pageImages: string[];
  /** The drawings found on each page, cropped, in page order. */
  pageDiagrams: DiagramPiece[][];
}

export interface ExtractPdfOptions {
  /** Draw each page as a picture. Needed when the AI reads the pages and diagrams. */
  renderPages?: boolean;
  maxRenderPages?: number;
}

interface TextPart {
  str: string;
  width: number;
  height: number;
  transform: number[];
}

/**
 * Read the text of a PDF and, when asked, draw each page as a picture.
 * The PDF reader is loaded only when it is needed, so it does not make the
 * main app file bigger.
 */
export async function extractPdfSource(data: ArrayBuffer, options: ExtractPdfOptions = {}): Promise<PdfSource> {
  const renderPages = options.renderPages ?? true;
  const maxRenderPages = options.maxRenderPages ?? 25;
  const pdfjs = await import("pdfjs-dist");
  const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;

  const loading = pdfjs.getDocument({ data: new Uint8Array(data) });
  const doc = await loading.promise;
  try {
    const pageTexts: string[] = [];
    const pageImages: string[] = [];
    const pageDiagrams: DiagramPiece[][] = [];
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
      pageTexts.push(lines.join("\n"));

      if (renderPages && pageNumber <= maxRenderPages) {
        try {
          const base = page.getViewport({ scale: 1 });
          const scale = Math.min(1.45, 1300 / Math.max(base.width, base.height, 1));
          const viewport = page.getViewport({ scale });
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.floor(viewport.width));
          canvas.height = Math.max(1, Math.floor(viewport.height));
          const task = page.render({ canvas, viewport, background: "#ffffff", intent: "print" });
          await task.promise;
          pageImages.push(canvas.toDataURL("image/jpeg", 0.72));
          pageDiagrams.push(cropPageDiagrams(canvas));
        } catch (err: any) {
          console.error("PDF page render failed:", err?.name, err?.message, err);
          pageImages.push("");
          pageDiagrams.push([]);
        }
      } else {
        pageImages.push("");
        pageDiagrams.push([]);
      }
    }
    return { pages: doc.numPages, text: pageTexts.join("\n"), pageTexts, pageImages, pageDiagrams };
  } finally {
    await loading.destroy();
  }
}

/** Cut one drawing out of the rendered page, with a small edge of white paper. */
function cropRegion(canvas: HTMLCanvasElement, box: DiagramBox): string {
  const pad = Math.max(6, Math.round(canvas.width * 0.012));
  const sx = Math.max(0, Math.round((box.left / 100) * canvas.width) - pad);
  const sy = Math.max(0, Math.round((box.top / 100) * canvas.height) - pad);
  const ex = Math.min(canvas.width, Math.round(((box.left + box.width) / 100) * canvas.width) + pad);
  const ey = Math.min(canvas.height, Math.round(((box.top + box.height) / 100) * canvas.height) + pad);
  const sw = ex - sx;
  const sh = ey - sy;
  if (sw < 2 || sh < 2) return "";
  const scale = Math.min(1, 1000 / sw);
  const out = document.createElement("canvas");
  out.width = Math.max(1, Math.round(sw * scale));
  out.height = Math.max(1, Math.round(sh * scale));
  const ctx = out.getContext("2d");
  if (!ctx) return "";
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(canvas, sx, sy, sw, sh, 0, 0, out.width, out.height);
  return out.toDataURL("image/jpeg", 0.86);
}

/** Find the drawings on the page that was just drawn and crop each one. */
function cropPageDiagrams(canvas: HTMLCanvasElement): DiagramPiece[] {
  try {
    const ctx = canvas.getContext("2d");
    const pixels = ctx?.getImageData(0, 0, canvas.width, canvas.height);
    if (!pixels) return [];
    const pieces: DiagramPiece[] = [];
    for (const box of findDiagramRegions(pixels)) {
      const image = cropRegion(canvas, box);
      if (image) pieces.push({ box, image });
    }
    return pieces;
  } catch (err) {
    console.error("Diagram crop failed:", err);
    return [];
  }
}

/** Read only the text of a PDF. */
export async function extractPdfText(data: ArrayBuffer): Promise<{ pages: number; text: string }> {
  const source = await extractPdfSource(data, { renderPages: false });
  return { pages: source.pages, text: source.text };
}
