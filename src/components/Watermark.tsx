import { resolveWatermark } from "../lib/watermark";
import type { WatermarkSource } from "../lib/watermark";

/** Watermark drawn inside one printable sheet. */
export default function Watermark({ source, className }: { source: WatermarkSource; className?: string }) {
  const wm = resolveWatermark(source);
  if (!wm.enabled) return null;
  const useLogo = wm.kind === "logo" && Boolean(wm.logo);
  return (
    <div
      className={`print-watermark${className ? ` ${className}` : ""}`}
      style={{ opacity: wm.opacity / 100 }}
      aria-hidden="true"
    >
      {useLogo ? <img src={wm.logo} alt="" /> : <span>{wm.text}</span>}
    </div>
  );
}

/**
 * Watermark for printed pages that do not have their own sheet.
 * It shows only on paper, so screen pages stay clean.
 */
export function PageWatermark({ source }: { source: WatermarkSource }) {
  const wm = resolveWatermark(source);
  if (!wm.enabled) return null;
  const useLogo = wm.kind === "logo" && Boolean(wm.logo);
  return (
    <div className="page-print-watermark" style={{ opacity: wm.opacity / 100 }} aria-hidden="true">
      {useLogo ? <img src={wm.logo} alt="" /> : <span>{wm.text}</span>}
    </div>
  );
}
