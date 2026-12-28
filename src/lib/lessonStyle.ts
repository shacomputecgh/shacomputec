/**
 * Read the look of a sample lesson plan page picture, so a new plan made from
 * the sample keeps the same main colour (for example a green header band and
 * green table headings) instead of a plain grey table.
 */
export interface PixelSource {
  width: number;
  height: number;
  /** RGBA pixels, copied from a canvas. */
  data: Uint8ClampedArray | Uint8Array | number[];
}

function toHex(r: number, g: number, b: number): string {
  const part = (value: number) => Math.min(255, Math.max(0, Math.round(value))).toString(16).padStart(2, "0");
  return `#${part(r)}${part(g)}${part(b)}`;
}

function parseHex(hex: string): [number, number, number] | null {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
  if (!match) return null;
  return [parseInt(match[1], 16), parseInt(match[2], 16), parseInt(match[3], 16)];
}

/**
 * The main coloured ink of a sample page: the most common colour that is not
 * near white, black or grey. Returns an empty text when the page has no clear
 * colour, so the app keeps its own default look.
 */
export function pickAccentColor(source: PixelSource): string {
  const { width, height, data } = source;
  if (!width || !height || data.length < 4) return "";
  const buckets = new Map<number, { n: number; r: number; g: number; b: number }>();
  const every = Math.max(1, Math.floor((width * height) / 60000)) * 4;
  let colored = 0;
  for (let p = 0; p + 3 < data.length; p += every) {
    const r = data[p];
    const g = data[p + 1];
    const b = data[p + 2];
    const a = data[p + 3];
    if (a < 128) continue;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    if (max - min < 28) continue; // white, black or grey ink
    if (min > 235) continue; // near white
    if (max < 50) continue; // near black
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const hit = buckets.get(key);
    if (hit) {
      hit.n += 1;
      hit.r += r;
      hit.g += g;
      hit.b += b;
    } else {
      buckets.set(key, { n: 1, r, g, b });
    }
    colored += 1;
  }
  if (!buckets.size) return "";
  let best = { n: 0, r: 0, g: 0, b: 0 };
  for (const bucket of buckets.values()) {
    if (bucket.n > best.n) best = bucket;
  }
  // A few coloured pixels (a small logo or a photo) do not make a page style.
  if (best.n < Math.max(30, colored * 0.08)) return "";
  return toHex(best.r / best.n, best.g / best.n, best.b / best.n);
}

/** Text colour that reads clearly on the accent colour. */
export function inkOn(hex: string): string {
  const rgb = parseHex(hex);
  if (!rgb) return "#16233a";
  const lin = rgb.map((value) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
  return luminance > 0.55 ? "#16233a" : "#ffffff";
}

/** A light wash of the accent colour for label cells. */
export function tintOn(hex: string, amount = 0.12): string {
  const rgb = parseHex(hex);
  if (!rgb) return "#eef3fa";
  const mix = (value: number) => value * amount + 255 * (1 - amount);
  return toHex(mix(rgb[0]), mix(rgb[1]), mix(rgb[2]));
}

/** A soft border line of the accent colour. */
export function lineOn(hex: string, amount = 0.55): string {
  const rgb = parseHex(hex);
  if (!rgb) return "#9fb0c8";
  const mix = (value: number) => value * amount + 255 * (1 - amount);
  return toHex(mix(rgb[0]), mix(rgb[1]), mix(rgb[2]));
}
