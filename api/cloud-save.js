// Online save endpoint for the website and desktop app.
// The browser sends only locked (encrypted) text. The server stores it as a private Vercel Blob.
import { get, put } from "@vercel/blob";

const SPACE_RE = /^[a-f0-9]{32}$/;
const MAX_SYNC_BLOB = 2_500_000;

function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
}

function pathnameFor(space) {
  return `skulflow/sync/${space}.json`;
}

async function readRow(space) {
  const result = await get(pathnameFor(space), { access: "private", useCache: false });
  if (!result || result.statusCode !== 200 || !result.stream) return null;
  try {
    const parsed = JSON.parse(await new Response(result.stream).text());
    if (!parsed || typeof parsed.blob !== "string") return null;
    return {
      blob: parsed.blob,
      version: Number.isInteger(parsed.version) ? parsed.version : 0,
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : "",
    };
  } catch {
    return null;
  }
}

export default async function handler(req, res) {
  setCors(res);
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ ok: false, error: "Use POST." });

  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ ok: false, error: "Send JSON." });
    }
  }
  body = body || {};
  const space = String(body.space || "").toLowerCase();
  const blob = typeof body.blob === "string" ? body.blob : "";
  const baseVersion = Number.isInteger(body.baseVersion) ? body.baseVersion : -1;
  const force = body.force === true;
  if (!SPACE_RE.test(space)) return res.status(400).json({ ok: false, error: "Enter a valid sync code." });
  if (!blob) return res.status(400).json({ ok: false, error: "There is nothing to upload." });
  if (blob.length > MAX_SYNC_BLOB) {
    return res.status(413).json({ ok: false, error: "The records are too large to upload. Remove some large images and try again." });
  }
  if (baseVersion < 0) return res.status(400).json({ ok: false, error: "The save version is missing. Reload the page and try again." });
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return res.status(503).json({ ok: false, error: "Online save storage is not set up on the server yet." });
  }

  try {
    const existing = await readRow(space);
    const current = existing ? existing.version : 0;
    if (!force && baseVersion !== current) {
      return res.status(409).json({
        ok: false,
        conflict: true,
        version: current,
        error: existing
          ? "The online save is newer than this computer's save. Download it first, or choose Replace online copy."
          : "The online save was removed. Upload again to start a new one.",
      });
    }
    const next = current + 1;
    const now = new Date().toISOString();
    await put(pathnameFor(space), JSON.stringify({ blob, version: next, updatedAt: now }), {
      access: "private",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: "application/json",
    });
    return res.status(200).json({ ok: true, version: next, updatedAt: now });
  } catch (error) {
    return res.status(500).json({
      ok: false,
      error: `Could not upload the records: ${error instanceof Error ? error.message : "server error"}`,
    });
  }
}
