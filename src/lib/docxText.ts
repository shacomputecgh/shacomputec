export interface DocxSource {
  text: string;
  /** Pictures inside the Word file, as image data URLs, in reading order. */
  images: string[];
  /** Tables as rows of cell text, in document order. */
  tables: string[][][];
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

  const lines: string[] = [];
  const paragraphs = Array.from(doc.getElementsByTagName("*")).filter((el) => el.localName === "p");
  for (const paragraph of paragraphs) {
    let line = "";
    const relIds: string[] = [];
    for (const el of Array.from(paragraph.getElementsByTagName("*"))) {
      const name = el.localName;
      if (name === "t") line += el.textContent ?? "";
      else if (name === "tab") line += " ";
      else if (name === "br" || name === "cr") line += "\n";
      else if (name === "blip") {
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
  const tables: string[][][] = Array.from(doc.getElementsByTagName("*"))
    .filter((el) => el.localName === "tbl")
    .map((table) =>
      Array.from(table.getElementsByTagName("*") as ArrayLike<Element>)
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
        .filter((row) => row.some(Boolean))
    )
    .filter((table) => table.length > 0);

  return { text: lines.join("\n"), images, tables };
}
