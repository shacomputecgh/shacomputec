// Returns the current app script name, so the desktop app and Developer Console can check for updates.
function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
}

export default async function handler(req, res) {
  setCors(res);
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET") return res.status(405).json({ ok: false, error: "Use GET." });
  try {
    const origin = `https://${req.headers["x-forwarded-host"] || req.headers.host || "shacomputec-skulflow.vercel.app"}`;
    const response = await fetch(`${origin}/index.html?check=${Date.now()}`, {
      cache: "no-store",
      headers: { Accept: "text/html" },
    });
    if (!response.ok) return res.status(502).json({ ok: false, error: `The server answered ${response.status}.` });
    const html = await response.text();
    const match = /\/assets\/index-[A-Za-z0-9_-]+\.js/.exec(html);
    if (!match) return res.status(500).json({ ok: false, error: "Could not read the current build." });
    return res.status(200).json({ ok: true, asset: match[0] });
  } catch (error) {
    return res.status(500).json({
      ok: false,
      error: `Could not read the current build: ${error instanceof Error ? error.message : "server error"}`,
    });
  }
}
