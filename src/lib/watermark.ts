import type { PrintWatermark } from "./types";

export interface WatermarkSource {
  name?: string;
  logo?: string;
  watermark?: Partial<PrintWatermark> | null;
}

export interface ResolvedWatermark {
  enabled: boolean;
  kind: "logo" | "text";
  text: string;
  /** Ink strength in percent, 2 to 25. */
  opacity: number;
  logo: string;
}

export const WATERMARK_MIN_OPACITY = 2;
export const WATERMARK_MAX_OPACITY = 25;
export const WATERMARK_DEFAULT_OPACITY = 7;

function clampOpacity(value: unknown): number {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n) || n <= 0) return WATERMARK_DEFAULT_OPACITY;
  return Math.min(WATERMARK_MAX_OPACITY, Math.max(WATERMARK_MIN_OPACITY, n));
}

/** The watermark the admin set, with safe defaults for old records. */
export function resolveWatermark(source: WatermarkSource): ResolvedWatermark {
  const w = source.watermark ?? {};
  const logo = (source.logo || "").trim();
  const enabled = w.enabled !== false;
  const requested: "logo" | "text" = w.kind === "text" ? "text" : w.kind === "logo" ? "logo" : logo ? "logo" : "text";
  const kind: "logo" | "text" = requested === "logo" && !logo ? "text" : requested;
  const text = (typeof w.text === "string" ? w.text.trim() : "") || (source.name || "").trim() || "School";
  return { enabled, kind, text, opacity: clampOpacity(w.opacity), logo };
}

/** Keep a watermark loaded from the server clean and small. */
export function cleanWatermark(raw: unknown): PrintWatermark | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  return {
    enabled: r.enabled !== false,
    kind: r.kind === "text" ? "text" : "logo",
    text: typeof r.text === "string" ? r.text.slice(0, 80) : "",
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
  return { enabled: false, kind: "text", text: "", opacity: WATERMARK_DEFAULT_OPACITY, logo: "" };
}
