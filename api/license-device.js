// Two-device limit for each license key. The list is kept in the server store.
// The developer account does not use this check.
import crypto from "node:crypto";
import { get, put } from "@vercel/blob";

const PATHNAME = "skulflow/dev/license-devices.json";
const MAX_DEVICES = 2;

function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
}

function keyId(key) {
  return crypto.createHash("sha256").update(String(key || "").trim()).digest("hex").slice(0, 32);
}

async function readStore() {
  if (!process.env.BLOB_READ_WRITE_TOKEN) return {};
  try {
    const result = await get(PATHNAME, { access: "private", useCache: false });
    if (!result || result.statusCode !== 200 || !result.stream) return {};
    const data = await new Response(result.stream).json();
    return data && typeof data === "object" ? data : {};
  } catch {
    return {};
  }
}

async function writeStore(store) {
  await put(PATHNAME, JSON.stringify(store), {
    access: "private",
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "application/json",
  });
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
  const action = String(body.action || "activate").trim().toLowerCase();
  const key = String(body.key || "").trim();
  const deviceId = String(body.deviceId || "").trim();
  const deviceName = String(body.deviceName || "").trim().slice(0, 80);

  if (!key.startsWith("SCC2-")) return res.status(400).json({ ok: false, error: "The license key is not valid." });
  if (!deviceId) return res.status(400).json({ ok: false, error: "The device ID is missing." });
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return res.status(503).json({ ok: false, error: "The license device store is not set up on the server." });
  }

  try {
    const store = await readStore();
    const id = keyId(key);
    const entry = store[id] && Array.isArray(store[id].devices) ? store[id] : { devices: [] };
    const known = entry.devices.some((item) => item && item.id === deviceId);

    if (action === "status") {
      return res.status(200).json({ ok: true, devices: entry.devices.length, limit: MAX_DEVICES, thisDevice: known });
    }
    if (action !== "activate") return res.status(400).json({ ok: false, error: "Use action activate or status." });

    if (!known) {
      if (entry.devices.length >= MAX_DEVICES) {
        return res.status(403).json({
          ok: false,
          code: "DEVICE_LIMIT",
          error: `This license key is already active on ${MAX_DEVICES} devices. A license works on two devices only. The developer account is exempt.`,
        });
      }
      entry.devices.push({ id: deviceId, name: deviceName, at: new Date().toISOString() });
      store[id] = entry;
      await writeStore(store);
    }
    return res.status(200).json({ ok: true, devices: entry.devices.length, limit: MAX_DEVICES, thisDevice: true });
  } catch (error) {
    return res.status(500).json({
      ok: false,
      error: `Could not check the device limit: ${error instanceof Error ? error.message : "server error"}`,
    });
  }
}
