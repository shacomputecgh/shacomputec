import type { PrintWatermark } from "./types";

export interface WatermarkSource {
  name?: string;
  logo?: string;
  watermark?: Partial<PrintWatermark> | null;
}

export type WatermarkKind = "logo" | "picture" | "text";

export interface ResolvedWatermark {
  enabled: boolean;
  kind: WatermarkKind;
  text: string;
  /** Ink strength in percent, 2 to 25. */
  opacity: number;
  /** The school logo, kept for old records. */
  logo: string;
  /** The selected picture for a logo or picture watermark. Empty for words. */
  image: string;
}

export const WATERMARK_MIN_OPACITY = 2;
export const WATERMARK_MAX_OPACITY = 25;
export const WATERMARK_DEFAULT_OPACITY = 7;

function clampOpacity(value: unknown): number {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n) || n <= 0) return WATERMARK_DEFAULT_OPACITY;
  return Math.min(WATERMARK_MAX_OPACITY, Math.max(WATERMARK_MIN_OPACITY, n));
}

function cleanImage(value: unknown): string {
  if (typeof value !== "string") return "";
  const image = value.trim();
  if (!/^data:image\/(png|jpeg|jpg|webp);base64,/i.test(image)) return "";
  // Keep saved school records small. A watermark picture is shrunk before saving.
  return image.length <= 2_000_000 ? image : "";
}

/** The watermark the admin set, with safe defaults for old records. */
export function resolveWatermark(source: WatermarkSource): ResolvedWatermark {
  const w = source.watermark ?? {};
  const logo = (source.logo || "").trim();
  const picture = cleanImage(w.image);
  const enabled = w.enabled !== false;
  const requested: WatermarkKind =
    w.kind === "text" ? "text" : w.kind === "picture" ? "picture" : w.kind === "logo" ? "logo" : logo ? "logo" : picture ? "picture" : "text";
  let kind: WatermarkKind = requested;
  // A logo that was removed falls back to the picture or the words.
  if (kind === "logo" && !logo) kind = picture ? "picture" : "text";
  // "picture" stays chosen before a picture is uploaded, so the editor can show the upload button.
  // Printing shows the words until a picture is saved.
  const image = kind === "logo" ? logo : kind === "picture" ? picture : "";
  const text = (typeof w.text === "string" ? w.text.trim() : "") || (source.name || "").trim() || "School";
  return { enabled, kind, text, opacity: clampOpacity(w.opacity), logo, image };
}

/** Keep a watermark loaded from the server clean and small. */
export function cleanWatermark(raw: unknown): PrintWatermark | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  const kind: WatermarkKind = r.kind === "text" ? "text" : r.kind === "picture" ? "picture" : "logo";
  const image = cleanImage(r.image);
  return {
    enabled: r.enabled !== false,
    kind,
    text: typeof r.text === "string" ? r.text.slice(0, 80) : "",
    ...(image ? { image } : {}),
    opacity: clampOpacity(r.opacity),
  };
}

/** The watermark saved in this browser's school records. Useful outside React. */
export function storedWatermark(): ResolvedWatermark {
  try {
    const raw = JSON.parse(localStorage.getItem("sunrise.sms.v12") || "null") as { school?: WatermarkSource } | null;
    if (raw && raw.school) return resolveWatermark(raw.school);
  } catch {
    // Fall through to the off state.
  }
  return { enabled: false, kind: "text", text: "", opacity: WATERMARK_DEFAULT_OPACITY, logo: "", image: "" };
}
