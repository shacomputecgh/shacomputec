// Online load endpoint for the website and desktop app.
// The server returns only the locked (encrypted) text saved by /api/cloud-save.
import { get } from "@vercel/blob";

const SPACE_RE = /^[a-f0-9]{32}$/;

function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
}

function pathnameFor(space) {
  return `skulflow/sync/${space}.json`;
}

export default async function handler(req, res) {
  setCors(res);
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET") return res.status(405).json({ ok: false, error: "Use GET." });

  const space = String(req.query?.space || "").toLowerCase();
  if (!SPACE_RE.test(space)) return res.status(400).json({ ok: false, error: "Enter a valid sync code." });
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return res.status(503).json({ ok: false, error: "Cloud save is not set up on the server yet." });
  }

  try {
    const result = await get(pathnameFor(space), { access: "private", useCache: false });
    if (!result || result.statusCode !== 200 || !result.stream) {
      return res.status(404).json({
        ok: false,
        error: "There is no online save for this sync code yet. Upload from the first computer first.",
      });
    }
    let row;
    try {
      row = JSON.parse(await new Response(result.stream).text());
    } catch {
      row = null;
    }
    if (!row || typeof row.blob !== "string") {
      return res.status(404).json({ ok: false, error: "The online save is empty. Upload again from the school computer." });
    }
    return res.status(200).json({
      ok: true,
      blob: row.blob,
      version: Number.isInteger(row.version) ? row.version : 0,
      updatedAt: typeof row.updatedAt === "string" ? row.updatedAt : "",
    });
  } catch (error) {
    return res.status(500).json({
      ok: false,
      error: `Could not read the online save: ${error instanceof Error ? error.message : "server error"}`,
    });
  }
}
