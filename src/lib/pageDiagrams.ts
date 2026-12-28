/**
 * Find the drawings on a rendered page picture, so a question can keep the
 * diagram alone instead of the whole page. Text letters are small, single
 * pieces. A drawing, graph or table is a large joined piece of ink. Each
 * region is given in percent of the page (0 to 100), the same scale the AI uses.
 */
export interface DiagramBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** A drawing cropped from a page picture, with its place on the page. */
export interface DiagramPiece {
  box: DiagramBox;
  /** The drawing alone, as a JPEG data URL. */
  image: string;
}

export interface PixelPage {
  width: number;
  height: number;
  /** RGBA pixels, copied from a canvas. */
  data: Uint8ClampedArray | Uint8Array | number[];
}

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

interface Part extends Box {
  count: number;
}

export function findDiagramRegions(page: PixelPage, maxRegions = 6): DiagramBox[] {
  const { width, height, data } = page;
  if (width < 20 || height < 20) return [];
  const total = width * height;
  // Ink is any pixel that is not close to white: dark lines, text or colour fill.
  const ink = new Uint8Array(total);
  for (let i = 0, p = 0; i < total; i += 1, p += 4) {
    const r = data[p] ?? 255;
    const g = data[p + 1] ?? 255;
    const b = data[p + 2] ?? 255;
    const min = Math.min(r, g, b);
    const max = Math.max(r, g, b);
    if (255 - min > 20 || max - min > 20) ink[i] = 1;
  }

  // Join touching ink pixels into parts. Then read the box of every part.
  const stack = new Int32Array(total);
  const parts: Part[] = [];
  for (let start = 0; start < total; start += 1) {
    if (!ink[start]) continue;
    let top = 0;
    stack[top++] = start;
    ink[start] = 0;
    let x0 = start % width;
    let x1 = x0;
    let y0 = Math.floor(start / width);
    let y1 = y0;
    let count = 0;
    while (top > 0) {
      const at = stack[--top];
      count += 1;
      const x = at % width;
      const y = (at - x) / width;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (x > 0 && ink[at - 1]) {
        ink[at - 1] = 0;
        stack[top++] = at - 1;
      }
      if (x < width - 1 && ink[at + 1]) {
        ink[at + 1] = 0;
        stack[top++] = at + 1;
      }
      if (y > 0 && ink[at - width]) {
        ink[at - width] = 0;
        stack[top++] = at - width;
      }
      if (y < height - 1 && ink[at + width]) {
        ink[at + width] = 0;
        stack[top++] = at + width;
      }
      // Diagonal neighbours too, so a thin sloping line stays one piece.
      if (x > 0 && y > 0 && ink[at - width - 1]) {
        ink[at - width - 1] = 0;
        stack[top++] = at - width - 1;
      }
      if (x < width - 1 && y > 0 && ink[at - width + 1]) {
        ink[at - width + 1] = 0;
        stack[top++] = at - width + 1;
      }
      if (x > 0 && y < height - 1 && ink[at + width - 1]) {
        ink[at + width - 1] = 0;
        stack[top++] = at + width - 1;
      }
      if (x < width - 1 && y < height - 1 && ink[at + width + 1]) {
        ink[at + width + 1] = 0;
        stack[top++] = at + width + 1;
      }
    }
    parts.push({ x0, y0, x1, y1, count });
  }

  // A letter or word is small. A drawing, graph, picture or table is wide and tall.
  const minW = Math.max(26, width * 0.055);
  const minH = Math.max(22, height * 0.028);
  const gap = Math.max(8, width * 0.012);
  const pageFrame = (b: Box) => b.x1 - b.x0 + 1 >= width * 0.92 && b.y1 - b.y0 + 1 >= height * 0.8;
  const cores: Box[] = [];
  const small: Box[] = [];
  for (const part of parts) {
    const w = part.x1 - part.x0 + 1;
    const h = part.y1 - part.y0 + 1;
    if (w >= minW && h >= minH && part.count >= 40 && !pageFrame(part)) {
      cores.push({ x0: part.x0, y0: part.y0, x1: part.x1, y1: part.y1 });
    } else {
      small.push({ x0: part.x0, y0: part.y0, x1: part.x1, y1: part.y1 });
    }
  }
  if (!cores.length) return [];

  // Join parts of the same drawing when they sit close together.
  const joined: Box[] = [];
  for (const core of cores) {
    let merged = { ...core };
    let changed = true;
    while (changed) {
      changed = false;
      for (let i = joined.length - 1; i >= 0; i -= 1) {
        const other = joined[i];
        if (
          merged.x0 - gap <= other.x1 &&
          other.x0 - gap <= merged.x1 &&
          merged.y0 - gap <= other.y1 &&
          other.y0 - gap <= merged.y1
        ) {
          merged = {
            x0: Math.min(merged.x0, other.x0),
            y0: Math.min(merged.y0, other.y0),
            x1: Math.max(merged.x1, other.x1),
            y1: Math.max(merged.y1, other.y1),
          };
          joined.splice(i, 1);
          changed = true;
        }
      }
    }
    joined.push(merged);
  }

  // Labels that sit just outside a drawing (letters, angles, lengths) belong with it.
  // A label is a short run of letters. A line of question text is a long run and stays out.
  const near = (box: Box, part: Box, gap: number) =>
    part.x0 - gap <= box.x1 && part.x1 + gap >= box.x0 && part.y0 - gap <= box.y1 && part.y1 + gap >= box.y0;
  const wordGap = Math.max(5, width * 0.01);
  const runs: { box: Box; parts: Box[] }[] = [];
  const smallSorted = [...small].sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
  for (const part of smallSorted) {
    const run = runs.find((r) => near(r.box, part, wordGap) && Math.min(r.box.y1, part.y1) - Math.max(r.box.y0, part.y0) >= 0);
    if (run) {
      run.parts.push(part);
      run.box.x0 = Math.min(run.box.x0, part.x0);
      run.box.y0 = Math.min(run.box.y0, part.y0);
      run.box.x1 = Math.max(run.box.x1, part.x1);
      run.box.y1 = Math.max(run.box.y1, part.y1);
    } else {
      runs.push({ box: { ...part }, parts: [part] });
    }
  }
  const labelGap = Math.max(12, width * 0.018);
  const labels = runs.filter((run) => run.parts.length <= 10);
  for (const box of joined) {
    // Grow the box until no more label runs sit next to it.
    for (let pass = 0; pass < 3; pass += 1) {
      let moved = false;
      for (const run of labels) {
        if (run.parts.length === 0 || !near(box, run.box, labelGap)) continue;
        box.x0 = Math.min(box.x0, run.box.x0);
        box.y0 = Math.min(box.y0, run.box.y0);
        box.x1 = Math.max(box.x1, run.box.x1);
        box.y1 = Math.max(box.y1, run.box.y1);
        run.parts = [];
        moved = true;
      }
      if (!moved) break;
    }
  }

  const pageArea = width * height;
  const regions: DiagramBox[] = [];
  for (const box of joined) {
    const w = box.x1 - box.x0 + 1;
    const h = box.y1 - box.y0 + 1;
    if (w * h > pageArea * 0.85) continue;
    regions.push({
      left: (box.x0 / width) * 100,
      top: (box.y0 / height) * 100,
      width: (w / width) * 100,
      height: (h / height) * 100,
    });
  }
  regions.sort((a, b) => a.top - b.top || a.left - b.left);
  return regions.slice(0, maxRegions);
}

/** How much of a detected drawing sits inside the box the AI named (0 to 1). */
export function boxOverlap(ai: DiagramBox, piece: DiagramBox): number {
  const left = Math.max(ai.left, piece.left);
  const top = Math.max(ai.top, piece.top);
  const right = Math.min(ai.left + ai.width, piece.left + piece.width);
  const bottom = Math.min(ai.top + ai.height, piece.top + piece.height);
  if (right <= left || bottom <= top) return 0;
  const pieceArea = piece.width * piece.height;
  return pieceArea > 0 ? ((right - left) * (bottom - top)) / pieceArea : 0;
}
