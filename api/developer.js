// One server route for two developer tools:
//   kind "auth"   - developer email and password for the Developer Console and desktop developer install.
//   kind "device" - two-device limit for each license key (the developer account is exempt).
// Both stores are private Vercel Blob files. One function keeps the deployment inside the 12-function limit.
import crypto from "node:crypto";
import { get, put } from "@vercel/blob";
import { sameSecret } from "./_license.js";

const AUTH_PATH = "skulflow/dev/developer-auth.json";
const DEVICE_PATH = "skulflow/dev/license-devices.json";
const MAX_DEVICES = 2;
const ITERATIONS = 100000;

function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
}

async function readJson(pathname) {
  if (!process.env.BLOB_READ_WRITE_TOKEN) return null;
  try {
    const result = await get(pathname, { access: "private", useCache: false });
    if (!result || result.statusCode !== 200 || !result.stream) return null;
    return await new Response(result.stream).json();
  } catch {
    return null;
  }
}

async function writeJson(pathname, value) {
  await put(pathname, JSON.stringify(value), {
    access: "private",
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "application/json",
  });
}

/* ---------------------------- Developer account ---------------------------- */

function cleanEmail(value) {
  return String(value || "").trim().toLowerCase();
}

function validEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function hashPassword(password, salt) {
  return crypto.pbkdf2Sync(String(password), salt, ITERATIONS, 32, "sha256").toString("hex");
}

async function readAuth() {
  const data = await readJson(AUTH_PATH);
  if (!data || typeof data !== "object" || typeof data.email !== "string" || typeof data.hash !== "string" || typeof data.salt !== "string") {
    return null;
  }
  return data;
}

async function authMatches(record, email, password) {
  if (!record) return false;
  if (cleanEmail(email) !== cleanEmail(record.email)) return false;
  return sameSecret(hashPassword(password, record.salt), record.hash);
}

async function handleAuth(req, res, body) {
  const stored = await readAuth();
  const serverAdminKey = String(process.env.DEVELOPER_ADMIN_KEY || "").trim();
  if (req.method === "GET") {
    return res.status(200).json({ ok: true, registered: Boolean(stored), adminKeyRequired: Boolean(serverAdminKey) });
  }
  const action = String(body.action || "login").trim().toLowerCase();
  const email = cleanEmail(body.email);
  const password = String(body.password || "");
  if (!validEmail(email)) return res.status(400).json({ ok: false, error: "Enter a valid developer email address." });

  try {
    if (action === "register") {
      if (password.length < 8) {
        return res.status(400).json({ ok: false, error: "The developer password must have at least 8 characters." });
      }
      if (!serverAdminKey) {
        return res.status(503).json({
          ok: false,
          error: "Developer registration is locked because DEVELOPER_ADMIN_KEY is not set on the server.",
        });
      }
      const auth = String(req.headers?.authorization || "");
      const providedKey = (auth.startsWith("Bearer ") ? auth.slice(7) : String(body.adminKey || "")).trim();
      if (!providedKey || !(await sameSecret(providedKey, serverAdminKey))) {
        return res.status(403).json({
          ok: false,
          error: "Registration is protected. Enter the developer admin key to register.",
        });
      }
      // The admin key allows one account to be registered or replaced on purpose.
      const salt = crypto.randomBytes(16).toString("hex");
      await writeJson(AUTH_PATH, {
        email,
        salt,
        hash: hashPassword(password, salt),
        updatedAt: new Date().toISOString(),
      });
      return res.status(200).json({ ok: true, registered: true, email });
    }

    if (action === "login") {
      if (!stored) {
        return res.status(403).json({
          ok: false,
          error: "Registration is first required. Register the developer email and password in the Developer Console.",
        });
      }
      if (!(await authMatches(stored, email, password))) {
        return res.status(401).json({ ok: false, error: "Access denied. The email or password is not correct." });
      }
      return res.status(200).json({ ok: true, email: stored.email });
    }

    return res.status(400).json({ ok: false, error: "Use action register or login." });
  } catch (error) {
    return res.status(500).json({
      ok: false,
      error: `Could not use the developer account store: ${error instanceof Error ? error.message : "server error"}`,
    });
  }
}

/* ------------------------------ Device limit ------------------------------- */

function keyId(key) {
  return crypto.createHash("sha256").update(String(key || "").trim()).digest("hex").slice(0, 32);
}

async function handleDevice(res, body) {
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
    const stored = await readJson(DEVICE_PATH);
    const store = stored && typeof stored === "object" ? stored : {};
    const id = keyId(key);
    const entry = store[id] && Array.isArray(store[id].devices) ? store[id] : { devices: [] };
    const knownDevice = entry.devices.find((item) => item && item.id === deviceId);
    const known = Boolean(knownDevice);
    const now = new Date().toISOString();

    if (action === "status") {
      return res.status(200).json({ ok: true, devices: entry.devices.length, limit: MAX_DEVICES, thisDevice: known });
    }
    if (action !== "activate") return res.status(400).json({ ok: false, error: "Use action activate or status." });

    if (!knownDevice) {
      if (entry.devices.length >= MAX_DEVICES) {
        return res.status(403).json({
          ok: false,
          code: "DEVICE_LIMIT",
          error: `This license key is already active on ${MAX_DEVICES} devices. A license works on two devices only. The developer account is exempt.`,
        });
      }
      entry.devices.push({ id: deviceId, name: deviceName, at: now, lastSeen: now });
      store[id] = entry;
      await writeJson(DEVICE_PATH, store);
    } else {
      if ((deviceName && knownDevice.name !== deviceName) || knownDevice.lastSeen !== now) {
        if (deviceName) knownDevice.name = deviceName;
        knownDevice.lastSeen = now;
        store[id] = entry;
        await writeJson(DEVICE_PATH, store);
      }
    }
    return res.status(200).json({ ok: true, devices: entry.devices.length, limit: MAX_DEVICES, thisDevice: true });
  } catch (error) {
    return res.status(500).json({
      ok: false,
      error: `Could not check the device limit: ${error instanceof Error ? error.message : "server error"}`,
    });
  }
}

export default async function handler(req, res) {
  setCors(res);
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET" && req.method !== "POST") return res.status(405).json({ ok: false, error: "Use GET or POST." });

  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ ok: false, error: "Send JSON." });
    }
  }
  body = body || {};
  const kind = String(body.kind || req.query?.kind || "auth").trim().toLowerCase();
  if (kind === "device") {
    if (req.method !== "POST") return res.status(405).json({ ok: false, error: "Use POST." });
    return handleDevice(res, body);
  }
  return handleAuth(req, res, body);
}
