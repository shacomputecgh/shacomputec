export type DocxBlock =
  | { type: "p"; text: string }
  | { type: "table"; rows: string[][] };

export interface DocxSource {
  text: string;
  /** Pictures inside the Word file, as image data URLs, in reading order. */
  images: string[];
  /** Tables as rows of cell text, in document order. */
  tables: string[][][];
  /** Paragraphs and tables in the same order as in the Word file. */
  blocks: DocxBlock[];
}

const REL_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

function mimeFor(path: string): { mime: string; type: "png" | "jpg" | "gif" | "bmp" } | null {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "png") return { mime: "image/png", type: "png" };
  if (ext === "jpg" || ext === "jpeg") return { mime: "image/jpeg", type: "jpg" };
  if (ext === "gif") return { mime: "image/gif", type: "gif" };
  if (ext === "bmp") return { mime: "image/bmp", type: "bmp" };
  return null;
}

/**
 * Read the text and pictures of a Word .docx file in the browser. Word files
 * are zip packages, so the file is opened with JSZip, which is loaded only
 * when a Word file is read.
 */
export async function extractDocxSource(data: ArrayBuffer): Promise<DocxSource> {
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(data).catch(() => null);
  const documentFile = zip?.file("word/document.xml");
  if (!zip || !documentFile) {
    throw new Error(
      "This Word file could not be read. Only .docx files work. Open the file in Microsoft Word and use Save As to save it as .docx."
    );
  }
  const archive = zip;
  const xml = await documentFile.async("string");
  const relsFile = archive.file("word/_rels/document.xml.rels");
  const relsXml = relsFile ? await relsFile.async("string") : "";
  const parser = new DOMParser();
  const doc = parser.parseFromString(xml, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) {
    throw new Error("The Word document text could not be read.");
  }

  const rels = new Map<string, string>();
  if (relsXml) {
    const relDoc = parser.parseFromString(relsXml, "application/xml");
    for (const rel of Array.from(relDoc.getElementsByTagName("Relationship"))) {
      const id = rel.getAttribute("Id");
      const target = rel.getAttribute("Target");
      if (id && target) rels.set(id, target);
    }
  }

  const images: string[] = [];
  const seenPaths = new Set<string>();

  async function loadImage(relId: string) {
    const target = rels.get(relId);
    if (!target) return;
    const cleanTarget = target.replace(/\\/g, "/");
    const path = cleanTarget.startsWith("/")
      ? cleanTarget.slice(1)
      : `word/${cleanTarget.replace(/^\.\//, "")}`;
    if (seenPaths.has(path)) return;
    const info = mimeFor(path);
    if (!info) return;
    const file = archive.file(path) ?? archive.file(decodeURIComponent(path));
    if (!file) return;
    seenPaths.add(path);
    const base64 = await file.async("base64");
    if (base64) images.push(`data:${info.mime};base64,${base64}`);
  }

  function paragraphLine(paragraph: Element): string {
    let line = "";
    for (const el of Array.from(paragraph.getElementsByTagName("*"))) {
      const name = el.localName;
      if (name === "t") line += el.textContent ?? "";
      else if (name === "tab") line += " ";
      else if (name === "br" || name === "cr") line += "\n";
    }
    return line;
  }

  function tableRows(table: Element): string[][] {
    return Array.from(table.getElementsByTagName("*") as ArrayLike<Element>)
      .filter((el) => {
        if (el.localName !== "tr") return false;
        let parent = el.parentNode as Element | null;
        while (parent && parent.localName !== "tbl") parent = parent.parentNode as Element | null;
        return parent === table;
      })
      .map((row) =>
        Array.from(row.children as ArrayLike<Element>)
          .filter((cell) => cell.localName === "tc")
          .map((cell) =>
            Array.from(cell.getElementsByTagName("*") as ArrayLike<Element>)
              .filter((el) => el.localName === "t")
              .map((el) => el.textContent ?? "")
              .join(" ")
              .replace(/\s+/g, " ")
              .trim()
          )
      )
      .filter((row) => row.some(Boolean));
  }

  const lines: string[] = [];
  const paragraphs = Array.from(doc.getElementsByTagName("*")).filter((el) => el.localName === "p");
  for (const paragraph of paragraphs) {
    const line = paragraphLine(paragraph);
    const relIds: string[] = [];
    for (const el of Array.from(paragraph.getElementsByTagName("*"))) {
      const name = el.localName;
      if (name === "blip") {
        const id = el.getAttribute("r:embed") ?? el.getAttributeNS(REL_NS, "embed");
        if (id) relIds.push(id);
      } else if (name === "imagedata") {
        const id = el.getAttribute("r:id") ?? el.getAttributeNS(REL_NS, "id");
        if (id) relIds.push(id);
      }
    }
    for (const relId of relIds) await loadImage(relId);
    for (const part of line.split("\n")) {
      const text = part.trim();
      if (text) lines.push(text);
    }
  }

  // Keep each table as rows of cells, so a lesson plan sample can use its table layout.
  const tableElements = Array.from(doc.getElementsByTagName("*")).filter((el) => el.localName === "tbl");
  const tables: string[][][] = tableElements.map((table) => tableRows(table)).filter((table) => table.length > 0);

  // Keep paragraphs and tables in document order, so the AI knows where each table sits.
  const blocks: DocxBlock[] = [];
  const walk = (parent: Element) => {
    for (const child of Array.from(parent.children as ArrayLike<Element>)) {
      const name = child.localName;
      if (name === "p") {
        const text = paragraphLine(child)
          .split("\n")
          .map((part) => part.trim())
          .filter(Boolean)
          .join("\n");
        if (text) blocks.push({ type: "p", text });
      } else if (name === "tbl") {
        const rows = tableRows(child);
        if (rows.length) blocks.push({ type: "table", rows });
      } else if (name !== "sectPr" && name !== "tblPr" && name !== "tblGrid" && name !== "tr" && name !== "tc") {
        walk(child);
      }
    }
  };
  const body = Array.from(doc.getElementsByTagName("*")).find((el) => el.localName === "body");
  if (body) walk(body);

  return { text: lines.join("\n"), images, tables, blocks };
}
