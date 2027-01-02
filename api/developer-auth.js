// Developer account for the Developer Console and the desktop developer sign-in.
// The email and a salted password hash are saved in the server store only.
// Registration is required first; later sign-ins must match the saved email and password.
import crypto from "node:crypto";
import { get, put } from "@vercel/blob";
import { sameSecret } from "./_license.js";

const PATHNAME = "skulflow/dev/developer-auth.json";
const ITERATIONS = 100000;

function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
}

function cleanEmail(value) {
  return String(value || "").trim().toLowerCase();
}

function validEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function hashPassword(password, salt) {
  return crypto.pbkdf2Sync(String(password), salt, ITERATIONS, 32, "sha256").toString("hex");
}

async function readRecord() {
  if (!process.env.BLOB_WRITE_TOKEN && !process.env.BLOB_READ_WRITE_TOKEN) return null;
  try {
    const result = await get(PATHNAME, { access: "private", useCache: false });
    if (!result || result.statusCode !== 200 || !result.stream) return null;
    const data = await new Response(result.stream).json();
    if (!data || typeof data !== "object" || typeof data.email !== "string" || typeof data.hash !== "string" || typeof data.salt !== "string") {
      return null;
    }
    return data;
  } catch {
    return null;
  }
}

async function writeRecord(record) {
  await put(PATHNAME, JSON.stringify(record), {
    access: "private",
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "application/json",
  });
}

async function matches(record, email, password) {
  if (!record) return false;
  if (cleanEmail(email) !== cleanEmail(record.email)) return false;
  const computed = hashPassword(password, record.salt);
  return sameSecret(computed, record.hash);
}

export default async function handler(req, res) {
  setCors(res);
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();

  const stored = await readRecord();

  if (req.method === "GET") {
    return res.status(200).json({ ok: true, registered: Boolean(stored) });
  }
  if (req.method !== "POST") return res.status(405).json({ ok: false, error: "Use GET or POST." });

  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ ok: false, error: "Send JSON." });
    }
  }
  body = body || {};
  const action = String(body.action || "login").trim().toLowerCase();
  const email = cleanEmail(body.email);
  const password = String(body.password || "");

  if (!validEmail(email)) return res.status(400).json({ ok: false, error: "Enter a valid developer email address." });

  try {
    if (action === "register") {
      if (password.length < 8) {
        return res.status(400).json({ ok: false, error: "The developer password must have at least 8 characters." });
      }
      if (stored) {
        // A developer account already exists. Only the saved credentials or the server admin key may replace it.
        const auth = String(req.headers?.authorization || "");
        const providedKey = (auth.startsWith("Bearer ") ? auth.slice(7) : String(body.adminKey || "")).trim();
        const adminKey = String(process.env.DEVELOPER_ADMIN_KEY || "").trim();
        const canReplace = (providedKey && adminKey && (await sameSecret(providedKey, adminKey))) || (await matches(stored, email, password));
        if (!canReplace) {
          return res.status(403).json({
            ok: false,
            error: "A developer account is already registered. Sign in with that email and password first.",
          });
        }
      }
      const salt = crypto.randomBytes(16).toString("hex");
      await writeRecord({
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
      if (!(await matches(stored, email, password))) {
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
