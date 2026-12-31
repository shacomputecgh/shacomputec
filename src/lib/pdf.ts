import { storedWatermark } from "./watermark";

// 1 mm is about 3.78 CSS pixels. A4 width less the 8 mm margin on each side.
const MM = 3.7795;
const PORTRAIT = (210 - 16) * MM;
const LANDSCAPE = (297 - 16) * MM;

/** The narrowest width that still shows every column of every table on the page. */
function narrowestTable(): number {
  let widest = 0;
  for (const table of Array.from(document.querySelectorAll<HTMLTableElement>(".content table"))) {
    const kept = table.style.width;
    table.style.width = "min-content";
    widest = Math.max(widest, table.scrollWidth);
    table.style.width = kept;
  }
  return widest;
}

/**
 * Print the page. A page with a wide table gets landscape paper, so no column
 * falls off the edge. A table that is still too wide is shrunk to the paper.
 */
/**
 * Print a dense table page on one A4 landscape width (the class master sheet).
 * The table is measured with the same dense style it prints with, so it fits
 * the paper without the printer shrinking the text twice.
 */
export function printLandscape(): void {
  const probe = document.createElement("style");
  probe.textContent =
    ".master-table, .master-table th, .master-table td { font-size: 8.5px !important; }" +
    ".master-table th, .master-table td { padding: 1px 2px !important; }";
  document.head.appendChild(probe);
  const fitted = narrowestTable();
  probe.remove();
  const fitZoom = fitted > LANDSCAPE ? LANDSCAPE / fitted : 1;
  const rule = document.createElement("style");
  rule.textContent =
    "@page { size: A4 landscape; margin: 0; }" +
    (fitZoom < 1 ? `@media print { .content { zoom: ${fitZoom.toFixed(3)}; } }` : "");
  document.head.appendChild(rule);
  window.addEventListener("afterprint", () => rule.remove(), { once: true });
  window.setTimeout(() => rule.remove(), 60000);
  window.print();
}

/**
 * Print the page. A page with a wide table gets landscape paper, so no column
 * falls off the edge. A table that is still too wide is shrunk to the paper.
 */
export function printPage(): void {
  const widest = narrowestTable();
  if (widest <= PORTRAIT) {
    window.print();
    return;
  }
  const zoom = widest > LANDSCAPE ? LANDSCAPE / widest : 1;
  const rule = document.createElement("style");
  // The page already keeps the text away from the paper edge. Margin 0 here
  // stops the printer from adding a second edge and a blank back page.
  rule.textContent =
    "@page { size: A4 landscape; margin: 0; }" +
    (zoom < 1 ? `@media print { .content { zoom: ${zoom.toFixed(3)}; } }` : "");
  document.head.appendChild(rule);
  window.addEventListener("afterprint", () => rule.remove(), { once: true });
  // Some browsers do not send the event. Do not keep the rule for long.
  window.setTimeout(() => rule.remove(), 60000);
  window.print();
}

/**
 * Save the whole page. A wide table gets A4 landscape, the same as the print.
 * The page is measured first, so the PDF and the paper match.
 */
export async function savePagePdf(elementId: string, filename: string): Promise<void> {
  const orientation = narrowestTable() > PORTRAIT ? "landscape" : "portrait";
  await saveFitPdf(elementId, filename, orientation);
}

/** A4 width less the 6 mm margin on each side, in CSS pixels. */
const LESSON_WIDTH_PX = Math.round((210 - 12) * MM);

/** Print only the lesson plan sheet, on A4 portrait, with no app header or buttons. */
export function printLessonPlan(): void {
  document.body.classList.add("lesson-printing");
  const rule = document.createElement("style");
  rule.textContent = "@page { size: A4 portrait; margin: 0; }";
  document.head.appendChild(rule);
  const clean = () => {
    document.body.classList.remove("lesson-printing");
    rule.remove();
  };
  window.addEventListener("afterprint", clean, { once: true });
  window.setTimeout(clean, 60000);
  window.print();
}

/** Save the lesson plan as a PDF of at most two A4 pages, laid out at A4 width so the font size is exact. */
export async function saveLessonPlanPdf(elementId: string, filename: string): Promise<void> {
  await saveFitPdf(elementId, filename, "portrait", 2, LESSON_WIDTH_PX, false);
}

/** The same PDF save for a lesson plan on another page, with its own element id. */
export async function saveLessonPlanElementPdf(elementId: string, filename: string): Promise<void> {
  await saveFitPdf(elementId, filename, "portrait", 2, LESSON_WIDTH_PX, false);
}

/**
 * Save one page element as a PDF file, through the browser.
 * A wide table is scaled to the page width, so no column is lost.
 */
export async function savePdf(
  elementId: string,
  filename: string,
  orientation: "portrait" | "landscape" = "portrait"
): Promise<void> {
  await saveFitPdf(elementId, filename, orientation);
}

/**
 * Put each sheet on its own A4 page. This keeps a report sheet on exactly one
 * page, so no blank page follows it.
 */
async function saveSheets(sheets: HTMLElement[], filename: string, orientation: "portrait" | "landscape"): Promise<void> {
  if (!sheets.length) return;
  document.body.classList.add("pdf-mode");
  try {
    const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas"), import("jspdf")]);
    const wide = orientation === "landscape";
    const width = wide ? 297 : 210;
    const height = wide ? 210 : 297;
    const pdf = new jsPDF({ unit: "mm", format: "a4", orientation });
    let firstPage = true;
    const addPage = () => {
      if (!firstPage) pdf.addPage();
      firstPage = false;
    };
    for (const sheet of sheets) {
      const canvas = await html2canvas(sheet, { scale: 2, useCORS: true, backgroundColor: "#ffffff" });
      const pageHeightPx = (canvas.width * height) / width;
      // A normal sheet fills one A4 page. If long text made the sheet taller, split it
      // over more pages so no line is cut or squeezed.
      if (canvas.height <= pageHeightPx + 2) {
        addPage();
        pdf.addImage(canvas.toDataURL("image/jpeg", 0.98), "JPEG", 0, 0, width, height);
        continue;
      }
      const pages = Math.ceil((canvas.height - 2) / pageHeightPx);
      for (let p = 0; p < pages; p++) {
        const top = Math.round(p * pageHeightPx);
        const sliceHeight = Math.min(canvas.height - top, Math.ceil(pageHeightPx));
        if (sliceHeight <= 0) continue;
        const slice = document.createElement("canvas");
        slice.width = canvas.width;
        slice.height = sliceHeight;
        const ctx = slice.getContext("2d");
        if (!ctx) continue;
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, slice.width, slice.height);
        ctx.drawImage(canvas, 0, top, canvas.width, sliceHeight, 0, 0, canvas.width, sliceHeight);
        addPage();
        pdf.addImage(slice.toDataURL("image/jpeg", 0.98), "JPEG", 0, 0, width, Math.min(height, (sliceHeight / pageHeightPx) * height));
      }
    }
    pdf.save(filename);
  } finally {
    document.body.classList.remove("pdf-mode");
  }
}

/**
 * Make one report sheet (or any page element) into a PDF, as a base64 string,
 * for email and WhatsApp attachments. The PDF is one A4 portrait page.
 */
export async function makeSheetPdfBase64(elementId: string): Promise<{ base64: string; bytes: number } | null> {
  const sheet = document.getElementById(elementId);
  if (!sheet) return null;
  document.body.classList.add("pdf-mode");
  try {
    const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas"), import("jspdf")]);
    const canvas = await html2canvas(sheet, { scale: 1.6, useCORS: true, backgroundColor: "#ffffff" });
    const pdf = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });
    const width = 210;
    const height = 297;
    const pageHeightPx = (canvas.width * height) / width;
    if (canvas.height <= pageHeightPx + 2) {
      pdf.addImage(canvas.toDataURL("image/jpeg", 0.9), "JPEG", 0, 0, width, height);
    } else {
      const pages = Math.ceil((canvas.height - 2) / pageHeightPx);
      for (let p = 0; p < pages; p++) {
        const top = Math.round(p * pageHeightPx);
        const sliceHeight = Math.min(canvas.height - top, Math.ceil(pageHeightPx));
        if (sliceHeight <= 0) continue;
        const slice = document.createElement("canvas");
        slice.width = canvas.width;
        slice.height = sliceHeight;
        const ctx = slice.getContext("2d");
        if (!ctx) continue;
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, slice.width, slice.height);
        ctx.drawImage(canvas, 0, top, canvas.width, sliceHeight, 0, 0, canvas.width, sliceHeight);
        if (p > 0) pdf.addPage();
        pdf.addImage(slice.toDataURL("image/jpeg", 0.9), "JPEG", 0, 0, width, Math.min(height, (sliceHeight / pageHeightPx) * height));
      }
    }
    const out = pdf.output("datauristring");
    const base64 = out.includes(",") ? out.slice(out.indexOf(",") + 1) : out;
    return { base64, bytes: Math.round((base64.length * 3) / 4) };
  } finally {
    document.body.classList.remove("pdf-mode");
  }
}

/** Save one report sheet as one A4 page. */
export async function saveSheetPdf(elementId: string, filename: string): Promise<void> {
  const el = document.getElementById(elementId);
  if (el) await saveSheets([el], filename, "portrait");
}

/** Save every report sheet inside a page as one A4 page each. */
export async function saveSheetsPdf(parentId: string, filename: string): Promise<void> {
  const parent = document.getElementById(parentId);
  if (!parent) return;
  const sheets = Array.from(parent.querySelectorAll<HTMLElement>(".report.sheet"));
  await saveSheets(sheets, filename, "portrait");
}

/** Save every sheet that matches a selector inside a parent as one A4 page each. */
export async function saveSheetsIn(parentId: string, selector: string, filename: string): Promise<void> {
  const parent = document.getElementById(parentId);
  if (!parent) return;
  const sheets = Array.from(parent.querySelectorAll<HTMLElement>(selector));
  await saveSheets(sheets, filename, "portrait");
}

/** Print only the report sheet on one A4 page. */
export function printReportSheet(): void {
  const sheet = document.getElementById("report-sheet");
  if (!sheet) {
    window.print();
    return;
  }
  document.getElementById("adm-print-root")?.remove();
  const root = document.createElement("div");
  root.id = "adm-print-root";
  const copy = sheet.cloneNode(true) as HTMLElement;
  copy.removeAttribute("id");
  for (const node of Array.from(copy.querySelectorAll("[id]"))) node.removeAttribute("id");
  root.appendChild(copy);
  document.body.appendChild(root);
  document.body.classList.add("adm-printing");
  const rule = document.createElement("style");
  rule.textContent = "@page { size: A4 portrait; margin: 0; }";
  document.head.appendChild(rule);
  const clean = () => {
    root.remove();
    document.body.classList.remove("adm-printing");
    rule.remove();
  };
  window.addEventListener("afterprint", clean, { once: true });
  window.setTimeout(clean, 60000);
  window.print();
}

/** Print only the sheets inside a parent, each on its own A4 page. */
export function printSheetsIn(parentId: string, selector: string): void {
  const parent = document.getElementById(parentId);
  if (!parent) return;
  const sheets = Array.from(parent.querySelectorAll<HTMLElement>(selector));
  if (!sheets.length) return;
  document.getElementById("adm-print-root")?.remove();
  const root = document.createElement("div");
  root.id = "adm-print-root";
  for (const sheet of sheets) {
    // A copy must not keep the same id as the sheet on the page, so buttons that
    // work on the visible sheet (for example Save PDF) still find the right one.
    const copy = sheet.cloneNode(true) as HTMLElement;
    copy.removeAttribute("id");
    for (const node of Array.from(copy.querySelectorAll("[id]"))) node.removeAttribute("id");
    root.appendChild(copy);
  }
  document.body.appendChild(root);
  document.body.classList.add("adm-printing");
  const clean = () => {
    root.remove();
    document.body.classList.remove("adm-printing");
  };
  window.addEventListener("afterprint", clean, { once: true });
  window.setTimeout(clean, 60000);
  window.print();
}

/** Load an image from a data URL or web link. */
function loadStampImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

type Stamp = (ctx: CanvasRenderingContext2D, width: number, height: number) => void;

/**
 * Draw the admin watermark in the middle of one PDF page picture.
 * Returns null when the watermark is off or the page already has its own.
 */
async function makeWatermarkStamp(pageWidth: number): Promise<Stamp | null> {
  const wm = storedWatermark();
  if (!wm.enabled) return null;
  const alpha = wm.opacity / 100;
  if (wm.kind !== "text" && wm.image) {
    const img = await loadStampImage(wm.image);
    if (img && img.naturalWidth > 0) {
      const baseW = pageWidth * 0.52;
      const baseH = (img.naturalHeight / img.naturalWidth) * baseW;
      return (ctx, width, height) => {
        const fit = Math.min(1, (height * 0.7) / baseH);
        const dw = baseW * fit;
        const dh = baseH * fit;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.drawImage(img, (width - dw) / 2, (height - dh) / 2, dw, dh);
        ctx.restore();
      };
    }
  }
  const text = wm.text;
  if (!text) return null;
  return (ctx, width, height) => {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(width / 2, height / 2);
    ctx.rotate((-26 * Math.PI) / 180);
    const maxWidth = width * 0.86;
    let size = Math.round(width * 0.09);
    const font = (px: number) => `800 ${px}px Arial, "Helvetica Neue", Helvetica, sans-serif`;
    ctx.font = font(size);
    const measured = ctx.measureText(text).width;
    if (measured > maxWidth) {
      size = Math.max(18, Math.floor((size * maxWidth) / measured));
      ctx.font = font(size);
    }
    ctx.fillStyle = "#1a2a44";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, 0, 0);
    ctx.restore();
  };
}

/**
 * Save a wide table so no column is cut off. The table is scaled to the page
 * width. A long table runs on to more pages, and a cut falls between two rows.
 */
export async function saveFitPdf(
  elementId: string,
  filename: string,
  orientation: "portrait" | "landscape" = "portrait",
  maxPages: number = Infinity,
  layoutWidth?: number,
  watermark: boolean = true
): Promise<void> {
  const el = document.getElementById(elementId);
  if (!el) return;
  // Measure after the page changes, so the copied size matches the screen size.
  document.body.classList.add("pdf-mode");
  try {
    const before = Math.max(el.scrollWidth, el.clientWidth);
    // A wide table that still runs past the page gets extra room, so every column fits.
    const overflow = before > el.clientWidth + 4;
    const fullWidth = layoutWidth ?? (overflow ? before + 120 : el.clientWidth);
    // Lay the page out at the same width as the picture. Then the rows and the
    // table headings are measured on the layout that is drawn.
    const keptWidth = el.style.width;
    el.style.width = `${fullWidth}px`;
    const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas"), import("jspdf")]);
    const canvas = await html2canvas(el, {
      scale: 2,
      useCORS: true,
      backgroundColor: "#ffffff",
      width: fullWidth,
      windowWidth: Math.max(fullWidth, window.innerWidth),
    });
    // A sheet that carries its own watermark (report card, staff record) is not stamped twice.
    const stamp = !watermark || el.querySelector(".print-watermark") ? null : await makeWatermarkStamp(canvas.width);

    const wide = orientation === "landscape";
    const pageWidth = wide ? 297 : 210;
    const pageHeight = wide ? 210 : 297;
    const margin = 6;
    const maxWidth = pageWidth - margin * 2;
    const maxHeight = pageHeight - margin * 2;
    const mmPerPx = maxWidth / canvas.width;
    const pagePx = Math.floor(maxHeight / mmPerPx);
    // Cap the number of pages when asked. The content is scaled down to fit.
    const totalPages = Math.max(1, Math.ceil(canvas.height / Math.max(1, pagePx)));
    const useCap = Number.isFinite(maxPages) && totalPages > maxPages;
    const effectivePagePx = useCap ? Math.floor(canvas.height / Math.max(1, maxPages)) : pagePx;
    const drawScale = useCap ? (maxPages * pagePx) / canvas.height : 1;

    // A cut may not fall through a table row. The picture can be a little
    // narrower than the page, so measure its real scale instead of assuming 2.
    const box = el.getBoundingClientRect();
    const scale = box.width > 0 ? canvas.width / box.width : 2;
    const rows = Array.from(el.querySelectorAll("tr"))
      .map((tr) => Math.round((tr.getBoundingClientRect().top - box.top) * scale))
      .filter((y) => y > 0)
      .sort((a, b) => a - b);

    // The column heading of each table. A long table gets the heading again at
    // the top of every new page, so the reader knows each column.
    const heads = Array.from(el.querySelectorAll("table"))
      .map((table) => {
        const head = table.querySelector("thead");
        if (!head) return null;
        const t = table.getBoundingClientRect();
        const h = head.getBoundingClientRect();
        const headTop = Math.round((h.top - box.top) * scale);
        const headBottom = Math.round((h.bottom - box.top) * scale);
        if (headBottom - headTop < 2) return null;
        const x = Math.max(0, Math.round((t.left - box.left) * scale));
        return {
          headTop,
          headHeight: headBottom - headTop,
          x,
          w: Math.min(canvas.width - x, Math.round(t.width * scale)),
          tableTop: Math.round((t.top - box.top) * scale),
          tableBottom: Math.round((t.bottom - box.top) * scale),
        };
      })
      .filter((h): h is NonNullable<typeof h> => h !== null && h.w > 0);
    el.style.width = keptWidth;

    const pdf = new jsPDF({ unit: "mm", format: "a4", orientation });
    let top = 0;
    let first = true;
    while (top < canvas.height) {
      // The table that runs on from the page before, if any.
      const repeat = first
        ? null
        : heads.find((h) => top >= h.headTop + h.headHeight && top > h.tableTop && top < h.tableBottom) ?? null;
      const repeatH = repeat ? repeat.headHeight + 2 : 0;
      const capacity = effectivePagePx - repeatH;
      // Too little room left for the heading and some rows: stop here.
      if (capacity < effectivePagePx * 0.3) break;
      let end = Math.min(canvas.height, top + capacity);
      if (end < canvas.height) {
        // Move the cut up to the last row that still fits.
        const good = rows.filter((y) => y > top + capacity * 0.5 && y <= end);
        // Stop one pixel above the row line, so no edge of the next row shows.
        if (good.length) end = Math.max(top + 1, good[good.length - 1] - 1);
      }
      if (end <= top) break;
      const sliceHeight = end - top;
      const part = document.createElement("canvas");
      part.width = canvas.width;
      part.height = sliceHeight + repeatH;
      const ctx = part.getContext("2d");
      if (!ctx) break;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, part.width, part.height);
      if (repeat) {
        ctx.drawImage(canvas, repeat.x, repeat.headTop, repeat.w, repeat.headHeight, repeat.x, 0, repeat.w, repeat.headHeight);
      }
      ctx.drawImage(canvas, 0, top, canvas.width, sliceHeight, 0, repeatH, canvas.width, sliceHeight);
      stamp?.(ctx, part.width, part.height);
      if (!first) pdf.addPage();
      const left = (pageWidth - maxWidth * drawScale) / 2;
      pdf.addImage(part.toDataURL("image/jpeg", 0.98), "JPEG", left, margin, maxWidth * drawScale, part.height * mmPerPx * drawScale);
      first = false;
      top = end;
    }
    pdf.save(filename);
  } finally {
    document.body.classList.remove("pdf-mode");
  }
}
